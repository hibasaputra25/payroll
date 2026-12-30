import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction, type RowDataPacket } from '../db.js';
import { badRequest, conflict, forbidden, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import { getSettings } from '../services/settings.js';
import { isValidDateString, nowDateTime, todayString } from '../utils/date.js';
import { getEffectiveWorkdays } from '../services/holidays.js';

interface LeaveRow extends RowDataPacket {
  id: number;
  employee_id: number;
  leave_type: 'cuti' | 'izin' | 'sakit';
  start_date: string;
  end_date: string;
  days: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewed_by: number | null;
  reviewed_at: string | null;
  review_notes: string;
  created_at: string;
  employee_code: string;
  employee_name: string;
  department_name: string;
  position_name: string;
  reviewer_name: string | null;
}

const createSchema = z.object({
  leaveType: z.enum(['cuti', 'izin', 'sakit'], { message: 'Jenis pengajuan harus cuti, izin, atau sakit' }),
  startDate: z.string().refine(isValidDateString, 'Tanggal mulai tidak valid'),
  endDate: z.string().refine(isValidDateString, 'Tanggal selesai tidak valid'),
  reason: z.string().trim().min(3, 'Alasan minimal 3 karakter').max(500),
});

const reviewSchema = z.object({
  action: z.enum(['approve', 'reject'], { message: 'Aksi harus approve atau reject' }),
  reviewNotes: z.string().trim().max(255).optional().default(''),
});

const BASE_SELECT = `
  SELECT l.*, e.employee_code, e.full_name AS employee_name, d.name AS department_name, p.name AS position_name,
         u.name AS reviewer_name
  FROM leave_requests l
  JOIN employees e ON e.id = l.employee_id
  JOIN departments d ON d.id = e.department_id
  JOIN positions p ON p.id = e.position_id
  LEFT JOIN users u ON u.id = l.reviewed_by
`;

function mapLeave(r: LeaveRow) {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeCode: r.employee_code,
    employeeName: r.employee_name,
    departmentName: r.department_name,
    positionName: r.position_name,
    leaveType: r.leave_type,
    startDate: r.start_date,
    endDate: r.end_date,
    days: Number(r.days),
    reason: r.reason ?? '',
    status: r.status,
    reviewedBy: r.reviewed_by,
    reviewerName: r.reviewer_name,
    reviewedAt: r.reviewed_at,
    reviewNotes: r.review_notes,
    createdAt: r.created_at,
  };
}

async function getOrCreateBalance(employeeId: number, year: number, quota: number, conn?: Parameters<typeof execute>[2]) {
  const row = await queryOne<RowDataPacket>(
    'SELECT * FROM leave_balances WHERE employee_id = ? AND year = ?',
    [employeeId, year],
    conn,
  );
  if (row) return { id: row.id as number, quota: Number(row.quota), used: Number(row.used) };
  const res = await execute('INSERT INTO leave_balances (employee_id, year, quota, used) VALUES (?, ?, ?, 0)', [employeeId, year, quota], conn);
  return { id: res.insertId, quota, used: 0 };
}

export function leavesRouter(): Router {
  const router = Router();

  // List pengajuan (karyawan: hanya miliknya; admin/hrd: semua)
  router.get('/', async (req, res) => {
    const user = req.user!;
    const where: string[] = [];
    const params: unknown[] = [];
    if (user.role === 'karyawan') {
      if (!user.employeeId) {
        res.json({ items: [], summary: { pending: 0, approved: 0, rejected: 0, cancelled: 0 } });
        return;
      }
      where.push('l.employee_id = ?');
      params.push(user.employeeId);
    }
    const { status, employeeId, year } = req.query;
    if (typeof status === 'string' && status) {
      where.push('l.status = ?');
      params.push(status);
    }
    if (employeeId && user.role !== 'karyawan') {
      where.push('l.employee_id = ?');
      params.push(Number(employeeId));
    }
    if (year) {
      where.push('YEAR(l.start_date) = ?');
      params.push(Number(year));
    }
    const rows = await query<LeaveRow>(
      `${BASE_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY l.created_at DESC, l.id DESC`,
      params,
    );

    const counts = await query<RowDataPacket>(
      `SELECT status, COUNT(*) AS c FROM leave_requests l ${where.length ? `WHERE ${where.join(' AND ')}` : ''} GROUP BY status`,
      params,
    );
    const summary = { pending: 0, approved: 0, rejected: 0, cancelled: 0 };
    for (const c of counts) {
      if (c.status in summary) (summary as Record<string, number>)[c.status] = Number(c.c);
    }

    // Saldo cuti untuk karyawan yang login (tahun sesuai query `year`, default tahun berjalan)
    let balance: { year: number; quota: number; used: number; remaining: number } | null = null;
    if (user.role === 'karyawan' && user.employeeId) {
      const settings = await getSettings();
      const requestedYear = typeof year === 'string' && /^\d{4}$/.test(year) ? Number(year) : null;
      const yr = requestedYear ?? new Date().getFullYear();
      const bal = await getOrCreateBalance(user.employeeId, yr, settings.annualLeaveQuota);
      balance = { year: yr, quota: bal.quota, used: bal.used, remaining: Math.max(0, bal.quota - bal.used) };
    }

    res.json({ items: rows.map(mapLeave), summary, balance });
  });

  // Ajukan cuti/izin (karyawan untuk diri sendiri; admin/hrd boleh pilih karyawan)
  router.post('/', async (req, res) => {
    const user = req.user!;
    const body = { ...(req.body ?? {}) };
    let employeeId: number;
    if (user.role === 'karyawan') {
      if (!user.employeeId) throw badRequest('Akun Anda belum terhubung dengan data karyawan');
      employeeId = user.employeeId;
    } else {
      const parsed = z.object({ employeeId: z.number().int().positive('Karyawan wajib dipilih') }).parse(body);
      employeeId = parsed.employeeId;
    }
    const data = createSchema.parse(body);
    if (data.endDate < data.startDate) throw badRequest('Tanggal selesai tidak boleh lebih awal dari tanggal mulai');

    const employee = await queryOne<RowDataPacket>('SELECT id, full_name, status FROM employees WHERE id = ?', [employeeId]);
    if (!employee) throw badRequest('Karyawan tidak ditemukan');
    if (employee.status !== 'aktif') throw badRequest('Karyawan tidak aktif');

    const workDays = (await getEffectiveWorkdays(data.startDate, data.endDate)).length;
    if (workDays === 0) throw badRequest('Rentang tanggal tidak memiliki hari kerja (Senin–Jumat, di luar hari libur)');

    // Cek bentrok dengan pengajuan lain yang masih pending/approved
    const overlap = await queryOne<RowDataPacket>(
      `SELECT id FROM leave_requests
       WHERE employee_id = ? AND status IN ('pending','approved') AND start_date <= ? AND end_date >= ?`,
      [employeeId, data.endDate, data.startDate],
    );
    if (overlap) throw conflict('Terdapat pengajuan cuti/izin lain yang beririsan dengan tanggal tersebut');

    // Cek kuota cuti untuk jenis cuti
    const settings = await getSettings();
    const year = Number(data.startDate.slice(0, 4));
    if (data.leaveType === 'cuti') {
      const bal = await getOrCreateBalance(employeeId, year, settings.annualLeaveQuota);
      const remaining = bal.quota - bal.used;
      if (workDays > remaining) {
        throw badRequest(`Sisa kuota cuti tahun ${year} tidak mencukupi (sisa ${remaining} hari, diajukan ${workDays} hari)`);
      }
    }

    const result = await execute(
      `INSERT INTO leave_requests (employee_id, leave_type, start_date, end_date, days, reason, status)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
      [employeeId, data.leaveType, data.startDate, data.endDate, workDays, data.reason],
    );
    await auditLog({
      action: 'leave.create',
      entity: 'leave',
      entityId: result.insertId,
      description: `${employee.full_name} mengajukan ${data.leaveType} ${data.startDate} s.d. ${data.endDate} (${workDays} hari kerja)`,
    }, req);
    const row = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [result.insertId]);
    res.status(201).json(mapLeave(row!));
  });

  // Batalkan pengajuan (pemilik, hanya saat pending)
  router.post('/:id/cancel', async (req, res) => {
    const user = req.user!;
    const id = parseId(req.params.id);
    const row = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [id]);
    if (!row) throw notFound('Pengajuan tidak ditemukan');
    if (user.role === 'karyawan' && row.employee_id !== user.employeeId) throw forbidden('Anda tidak dapat membatalkan pengajuan karyawan lain');
    if (row.status !== 'pending') throw conflict('Hanya pengajuan berstatus pending yang dapat dibatalkan');
    await execute(`UPDATE leave_requests SET status = 'cancelled', updated_at = ? WHERE id = ?`, [nowDateTime(), id]);
    await auditLog({ action: 'leave.cancel', entity: 'leave', entityId: id, description: `Membatalkan pengajuan ${row.employee_name}` }, req);
    const updated = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [id]);
    res.json(mapLeave(updated!));
  });

  // Approve / reject (admin/hrd)
  router.post('/:id/review', (req, _res, next) => {
    if (!req.user || !['admin', 'hrd'].includes(req.user.role)) {
      next(forbidden('Hanya admin/HRD yang dapat menyetujui atau menolak pengajuan'));
      return;
    }
    next();
  }, async (req, res) => {
    const user = req.user!;
    const id = parseId(req.params.id);
    const data = reviewSchema.parse(req.body ?? {});
    const row = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [id]);
    if (!row) throw notFound('Pengajuan tidak ditemukan');
    if (row.status !== 'pending') throw conflict('Pengajuan ini sudah diproses');

    if (data.action === 'reject') {
      await execute(
        `UPDATE leave_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_notes = ? WHERE id = ?`,
        [user.id, nowDateTime(), data.reviewNotes, id],
      );
      await auditLog({ action: 'leave.reject', entity: 'leave', entityId: id, description: `Menolak pengajuan ${row.employee_name}` }, req);
      const updated = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [id]);
      res.json(mapLeave(updated!));
      return;
    }

    // Approve: validasi ulang bentrok dengan absensi, lalu buat record absensi tiap hari kerja (di luar hari libur)
    const settings = await getSettings();
    const dates = await getEffectiveWorkdays(row.start_date, row.end_date);
    const existingAttendance = await query<RowDataPacket>(
      `SELECT date FROM attendance WHERE employee_id = ? AND date BETWEEN ? AND ?`,
      [row.employee_id, row.start_date, row.end_date],
    );
    const taken = new Set(existingAttendance.map((a) => a.date as string));
    const clash = dates.find((d) => taken.has(d));
    if (clash) throw conflict(`Sudah ada data absensi pada tanggal ${clash}. Hapus/perbaiki data absensi tersebut terlebih dahulu.`);

    const year = Number(row.start_date.slice(0, 4));
    const effectiveDays = dates.length;
    if (effectiveDays === 0) throw badRequest('Rentang pengajuan tidak memiliki hari kerja (di luar hari libur)');
    if (row.leave_type === 'cuti') {
      const bal = await getOrCreateBalance(row.employee_id, year, settings.annualLeaveQuota);
      if (effectiveDays > bal.quota - bal.used) {
        throw badRequest(`Sisa kuota cuti tahun ${year} tidak mencukupi (sisa ${bal.quota - bal.used} hari)`);
      }
    }

    await withTransaction(async (conn) => {
      for (const d of dates) {
        await execute(
          `INSERT INTO attendance (employee_id, date, status, notes, created_by)
           VALUES (?, ?, ?, ?, ?)`,
          [row.employee_id, d, row.leave_type, `Dari pengajuan #${row.id}: ${row.reason ?? ''}`.slice(0, 255), user.id],
          conn,
        );
      }
      if (row.leave_type === 'cuti') {
        const bal = await getOrCreateBalance(row.employee_id, year, settings.annualLeaveQuota, conn);
        await execute('UPDATE leave_balances SET used = used + ? WHERE id = ?', [effectiveDays, bal.id], conn);
      }
      await execute(
        `UPDATE leave_requests SET status = 'approved', reviewed_by = ?, reviewed_at = ?, review_notes = ?, days = ? WHERE id = ?`,
        [user.id, nowDateTime(), data.reviewNotes, effectiveDays, id],
        conn,
      );
    });
    await auditLog({
      action: 'leave.approve',
      entity: 'leave',
      entityId: id,
      description: `Menyetujui pengajuan ${row.employee_name} (${row.leave_type}, ${effectiveDays} hari) — absensi dibuat otomatis`,
    }, req);
    const updated = await queryOne<LeaveRow>(`${BASE_SELECT} WHERE l.id = ?`, [id]);
    res.json(mapLeave(updated!));
  });

  return router;
}

export { todayString };
