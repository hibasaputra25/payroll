import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, type RowDataPacket } from '../db.js';
import { badRequest, conflict, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import { deriveAttendance } from '../services/attendanceRules.js';
import { getSettings } from '../services/settings.js';
import { isValidDateString, minutesToTime, normalizeTime, timeToMinutes, monthBounds, pad2 } from '../utils/date.js';

interface AttendanceRow extends RowDataPacket {
  id: number;
  employee_id: number;
  date: string;
  status: 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'cuti' | 'alpha';
  check_in: string | null;
  check_out: string | null;
  late_minutes: number;
  overtime_minutes: number;
  notes: string;
  employee_code: string;
  employee_name: string;
  department_name: string;
  position_name: string;
}

const attendanceSchema = z
  .object({
    employeeId: z.number().int().positive('Karyawan wajib dipilih'),
    date: z.string().refine(isValidDateString, 'Tanggal tidak valid'),
    status: z.enum(['hadir', 'izin', 'sakit', 'cuti', 'alpha'], {
      message: 'Status harus hadir, izin, sakit, cuti, atau alpha',
    }),
    checkIn: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeTime(v || null)),
    checkOut: z
      .string()
      .optional()
      .nullable()
      .transform((v) => normalizeTime(v || null)),
    notes: z.string().trim().max(255).optional().default(''),
  })
  .superRefine((d, ctx) => {
    if (d.status === 'hadir') {
      if (!d.checkIn) {
        ctx.addIssue({ code: 'custom', path: ['checkIn'], message: 'Jam masuk wajib diisi untuk status hadir' });
        return;
      }
      if (d.checkOut) {
        const i = timeToMinutes(d.checkIn)!;
        const o = timeToMinutes(d.checkOut)!;
        if (o <= i) {
          ctx.addIssue({ code: 'custom', path: ['checkOut'], message: 'Jam keluar harus lebih besar dari jam masuk' });
        }
      }
    }
  });

function mapAttendance(r: AttendanceRow) {
  return {
    id: r.id,
    employeeId: r.employee_id,
    employeeCode: r.employee_code,
    employeeName: r.employee_name,
    departmentName: r.department_name,
    positionName: r.position_name,
    date: r.date,
    status: r.status,
    checkIn: r.check_in,
    checkOut: r.check_out,
    lateMinutes: Number(r.late_minutes),
    overtimeMinutes: Number(r.overtime_minutes),
    notes: r.notes,
  };
}

const BASE_SELECT = `
  SELECT a.*, e.employee_code, e.full_name AS employee_name, d.name AS department_name, p.name AS position_name
  FROM attendance a
  JOIN employees e ON e.id = a.employee_id
  JOIN departments d ON d.id = e.department_id
  JOIN positions p ON p.id = e.position_id
`;

export function attendanceRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    if (month < 1 || month > 12 || year < 2000 || year > 2100) throw badRequest('Periode tidak valid');
    const { start, end } = monthBounds(year, month);

    const where: string[] = ['a.date BETWEEN ? AND ?'];
    const params: unknown[] = [start, end];
    const { search, status, employeeId, date } = req.query;

    if (typeof search === 'string' && search.trim()) {
      where.push('(e.full_name LIKE ? OR e.employee_code LIKE ?)');
      const q = `%${search.trim()}%`;
      params.push(q, q);
    }
    if (typeof status === 'string' && status) {
      where.push('a.status = ?');
      params.push(status);
    }
    if (employeeId) {
      where.push('a.employee_id = ?');
      params.push(Number(employeeId));
    }
    if (typeof date === 'string' && isValidDateString(date)) {
      where.push('a.date = ?');
      params.push(date);
    }

    const rows = await query<AttendanceRow>(
      `${BASE_SELECT} WHERE ${where.join(' AND ')} ORDER BY a.date DESC, e.full_name ASC`,
      params,
    );

    const summary = await queryOne<RowDataPacket>(
      `SELECT
         SUM(a.status IN ('hadir','terlambat')) AS present,
         SUM(a.status = 'terlambat') AS late,
         SUM(a.status = 'alpha') AS alpha,
         SUM(a.status IN ('izin','sakit','cuti')) AS leave_days,
         COALESCE(SUM(a.overtime_minutes), 0) AS overtime_minutes,
         COUNT(*) AS total
       FROM attendance a JOIN employees e ON e.id = a.employee_id
       WHERE ${where.join(' AND ')}`,
      params,
    );

    res.json({
      period: { month, year },
      records: rows.map(mapAttendance),
      summary: {
        present: Number(summary?.present ?? 0),
        late: Number(summary?.late ?? 0),
        alpha: Number(summary?.alpha ?? 0),
        leaveDays: Number(summary?.leave_days ?? 0),
        overtimeMinutes: Number(summary?.overtime_minutes ?? 0),
        total: Number(summary?.total ?? 0),
      },
    });
  });

  router.post('/', async (req, res) => {
    const data = attendanceSchema.parse(req.body ?? {});
    const employee = await queryOne<RowDataPacket>('SELECT id, full_name FROM employees WHERE id = ?', [data.employeeId]);
    if (!employee) throw badRequest('Karyawan tidak ditemukan');

    const settings = await getSettings();
    let status: AttendanceRow['status'];
    let checkIn: string | null = null;
    let checkOut: string | null = null;
    let lateMinutes = 0;
    let overtimeMinutes = 0;

    if (data.status === 'hadir') {
      const derived = deriveAttendance(
        { checkIn: data.checkIn, checkOut: data.checkOut, isPresent: true },
        settings,
      );
      status = derived.status;
      checkIn = data.checkIn;
      checkOut = data.checkOut;
      lateMinutes = derived.lateMinutes;
      overtimeMinutes = derived.overtimeMinutes;
    } else {
      status = data.status;
    }

    const dup = await queryOne<RowDataPacket>(
      'SELECT id FROM attendance WHERE employee_id = ? AND date = ?',
      [data.employeeId, data.date],
    );
    if (dup) throw conflict('Absensi karyawan pada tanggal tersebut sudah tercatat');

    const result = await execute(
      `INSERT INTO attendance (employee_id, date, status, check_in, check_out, late_minutes, overtime_minutes, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [data.employeeId, data.date, status, checkIn, checkOut, lateMinutes, overtimeMinutes, data.notes, req.user?.id ?? null],
    );
    await auditLog(
      { action: 'attendance.create', entity: 'attendance', entityId: result.insertId, description: `Mencatat absensi ${employee.full_name} tanggal ${data.date} (${status})` },
      req,
    );
    const row = await queryOne<AttendanceRow>(`${BASE_SELECT} WHERE a.id = ?`, [result.insertId]);
    res.status(201).json(mapAttendance(row!));
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<AttendanceRow>(`${BASE_SELECT} WHERE a.id = ?`, [id]);
    if (!existing) throw notFound('Data absensi tidak ditemukan');
    const data = attendanceSchema.parse(req.body ?? {});

    const settings = await getSettings();
    let status: AttendanceRow['status'];
    let checkIn: string | null = null;
    let checkOut: string | null = null;
    let lateMinutes = 0;
    let overtimeMinutes = 0;
    if (data.status === 'hadir') {
      const derived = deriveAttendance(
        { checkIn: data.checkIn, checkOut: data.checkOut, isPresent: true },
        settings,
      );
      status = derived.status;
      checkIn = data.checkIn;
      checkOut = data.checkOut;
      lateMinutes = derived.lateMinutes;
      overtimeMinutes = derived.overtimeMinutes;
    } else {
      status = data.status;
    }

    const dup = await queryOne<RowDataPacket>(
      'SELECT id FROM attendance WHERE employee_id = ? AND date = ? AND id <> ?',
      [data.employeeId, data.date, id],
    );
    if (dup) throw conflict('Absensi karyawan pada tanggal tersebut sudah tercatat');

    await execute(
      `UPDATE attendance SET employee_id = ?, date = ?, status = ?, check_in = ?, check_out = ?,
         late_minutes = ?, overtime_minutes = ?, notes = ? WHERE id = ?`,
      [data.employeeId, data.date, status, checkIn, checkOut, lateMinutes, overtimeMinutes, data.notes, id],
    );
    await auditLog({ action: 'attendance.update', entity: 'attendance', entityId: id, description: `Mengubah absensi ${existing.employee_name} tanggal ${data.date}` }, req);
    const row = await queryOne<AttendanceRow>(`${BASE_SELECT} WHERE a.id = ?`, [id]);
    res.json(mapAttendance(row!));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<AttendanceRow>(`${BASE_SELECT} WHERE a.id = ?`, [id]);
    if (!existing) throw notFound('Data absensi tidak ditemukan');
    await execute('DELETE FROM attendance WHERE id = ?', [id]);
    await auditLog({ action: 'attendance.delete', entity: 'attendance', entityId: id, description: `Menghapus absensi ${existing.employee_name} tanggal ${existing.date}` }, req);
    res.json({ message: 'Data absensi berhasil dihapus' });
  });

  return router;
}

export { minutesToTime, pad2 };
