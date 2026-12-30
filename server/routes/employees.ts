import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, withTransaction, type RowDataPacket } from '../db.js';
import { badRequest, conflict, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import { PTKP_OPTIONS } from '../services/settings.js';
import { isValidDateString } from '../utils/date.js';

interface EmployeeRow extends RowDataPacket {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  gender: 'L' | 'P';
  birth_date: string | null;
  address: string | null;
  department_id: number;
  position_id: number;
  join_date: string;
  status: 'aktif' | 'nonaktif';
  ptkp_status: string;
  department_name: string;
  position_name: string;
  base_salary: number;
  component_count: number;
  has_user: number;
}

const ptkpCodes = PTKP_OPTIONS.map((p) => p.code);

const employeeSchema = z.object({
  fullName: z.string().trim().min(3, 'Nama lengkap minimal 3 karakter').max(150),
  email: z.string().trim().email('Format email tidak valid').max(150),
  phone: z.string().trim().max(30).optional().default(''),
  gender: z.enum(['L', 'P'], { message: 'Jenis kelamin harus L atau P' }),
  birthDate: z
    .string()
    .optional()
    .nullable()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || isValidDateString(v), 'Tanggal lahir tidak valid'),
  address: z.string().trim().max(500).optional().default(''),
  departmentId: z.number().int().positive('Departemen wajib dipilih'),
  positionId: z.number().int().positive('Jabatan wajib dipilih'),
  joinDate: z.string().refine(isValidDateString, 'Tanggal bergabung tidak valid'),
  status: z.enum(['aktif', 'nonaktif']).optional().default('aktif'),
  ptkpStatus: z.enum(ptkpCodes as [string, ...string[]]).optional().default('TK/0'),
  componentIds: z.array(z.number().int().positive()).optional().default([]),
});

function mapEmployee(r: EmployeeRow) {
  return {
    id: r.id,
    employeeCode: r.employee_code,
    fullName: r.full_name,
    email: r.email,
    phone: r.phone,
    gender: r.gender,
    birthDate: r.birth_date,
    address: r.address ?? '',
    departmentId: r.department_id,
    departmentName: r.department_name,
    positionId: r.position_id,
    positionName: r.position_name,
    baseSalary: Number(r.base_salary),
    joinDate: r.join_date,
    status: r.status,
    ptkpStatus: r.ptkp_status,
    componentCount: Number(r.component_count),
    hasUser: Boolean(r.has_user),
  };
}

const BASE_SELECT = `
  SELECT e.*, d.name AS department_name, p.name AS position_name, p.base_salary,
         (SELECT COUNT(*) FROM employee_components ec WHERE ec.employee_id = e.id) AS component_count,
         (SELECT COUNT(*) FROM users u WHERE u.employee_id = e.id) AS has_user
  FROM employees e
  JOIN departments d ON d.id = e.department_id
  JOIN positions p ON p.id = e.position_id
`;

async function generateEmployeeCode(): Promise<string> {
  const row = await queryOne<RowDataPacket>(
    `SELECT MAX(CAST(SUBSTRING(employee_code, 5) AS UNSIGNED)) AS max_num FROM employees WHERE employee_code LIKE 'EMP-%'`,
  );
  const next = (Number(row?.max_num) || 0) + 1;
  return `EMP-${String(next).padStart(3, '0')}`;
}

async function validateRefs(data: z.infer<typeof employeeSchema>, excludeId?: number): Promise<void> {
  const dept = await queryOne<RowDataPacket>('SELECT id FROM departments WHERE id = ?', [data.departmentId]);
  if (!dept) throw badRequest('Departemen tidak ditemukan');
  const pos = await queryOne<RowDataPacket>('SELECT id FROM positions WHERE id = ?', [data.positionId]);
  if (!pos) throw badRequest('Jabatan tidak ditemukan');
  const dupEmail = await queryOne<RowDataPacket>(
    'SELECT id FROM employees WHERE email = ? AND id <> ?',
    [data.email.toLowerCase(), excludeId ?? 0],
  );
  if (dupEmail) throw conflict('Email sudah digunakan oleh karyawan lain');
  if (data.componentIds.length > 0) {
    const unique = [...new Set(data.componentIds)];
    const placeholders = unique.map(() => '?').join(',');
    const found = await query<RowDataPacket>(`SELECT id FROM components WHERE id IN (${placeholders})`, unique);
    if (found.length !== unique.length) throw badRequest('Terdapat komponen gaji yang tidak ditemukan');
  }
}

async function setComponents(employeeId: number, componentIds: number[], conn: Parameters<typeof execute>[2]) {
  await execute('DELETE FROM employee_components WHERE employee_id = ?', [employeeId], conn);
  for (const cid of [...new Set(componentIds)]) {
    await execute('INSERT INTO employee_components (employee_id, component_id) VALUES (?, ?)', [employeeId, cid], conn);
  }
}

export function employeesRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const where: string[] = [];
    const params: unknown[] = [];
    const { search, status, departmentId } = req.query;
    if (typeof search === 'string' && search.trim()) {
      where.push('(e.full_name LIKE ? OR e.employee_code LIKE ? OR e.email LIKE ? OR p.name LIKE ?)');
      const q = `%${search.trim()}%`;
      params.push(q, q, q, q);
    }
    if (status === 'aktif' || status === 'nonaktif') {
      where.push('e.status = ?');
      params.push(status);
    }
    if (departmentId) {
      where.push('e.department_id = ?');
      params.push(Number(departmentId));
    }
    const sql = `${BASE_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY e.employee_code ASC`;
    const rows = await query<EmployeeRow>(sql, params);
    res.json(rows.map(mapEmployee));
  });

  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const row = await queryOne<EmployeeRow>(`${BASE_SELECT} WHERE e.id = ?`, [id]);
    if (!row) throw notFound('Karyawan tidak ditemukan');

    const comps = await query<RowDataPacket>(
      `SELECT c.id, c.name, c.type, c.calc_method, c.amount, c.is_active
       FROM employee_components ec JOIN components c ON c.id = ec.component_id
       WHERE ec.employee_id = ? ORDER BY c.type, c.name`,
      [id],
    );

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    const lastDay = new Date(year, month, 0).getDate();
    const endDate = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    const attSummary = await queryOne<RowDataPacket>(
      `SELECT
         SUM(status IN ('hadir','terlambat')) AS present,
         SUM(status = 'terlambat') AS late,
         SUM(status = 'alpha') AS alpha,
         SUM(status IN ('izin','sakit','cuti')) AS leave_days,
         COALESCE(SUM(overtime_minutes), 0) AS overtime_minutes
       FROM attendance WHERE employee_id = ? AND date BETWEEN ? AND ?`,
      [id, startDate, endDate],
    );

    const history = await query<RowDataPacket>(
      `SELECT pi.id AS item_id, p.id AS payroll_id, p.period_month, p.period_year, p.status,
              pi.net_salary, pi.gross_salary, pi.total_deductions, pi.slip_number
       FROM payroll_items pi JOIN payrolls p ON p.id = pi.payroll_id
       WHERE pi.employee_id = ? ORDER BY p.period_year DESC, p.period_month DESC LIMIT 12`,
      [id],
    );

    res.json({
      ...mapEmployee(row),
      components: comps.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type as 'tunjangan' | 'potongan',
        calcMethod: c.calc_method as 'nominal' | 'persentase',
        amount: Number(c.amount),
        isActive: Boolean(c.is_active),
      })),
      attendanceSummary: {
        present: Number(attSummary?.present ?? 0),
        late: Number(attSummary?.late ?? 0),
        alpha: Number(attSummary?.alpha ?? 0),
        leaveDays: Number(attSummary?.leave_days ?? 0),
        overtimeMinutes: Number(attSummary?.overtime_minutes ?? 0),
      },
      payrollHistory: history.map((h) => ({
        itemId: h.item_id,
        payrollId: h.payroll_id,
        periodMonth: h.period_month,
        periodYear: h.period_year,
        status: h.status,
        netSalary: Number(h.net_salary),
        grossSalary: Number(h.gross_salary),
        totalDeductions: Number(h.total_deductions),
        slipNumber: h.slip_number,
      })),
    });
  });

  router.post('/', async (req, res) => {
    const data = employeeSchema.parse(req.body ?? {});
    await validateRefs(data);
    const code = await generateEmployeeCode();
    const id = await withTransaction(async (conn) => {
      const result = await execute(
        `INSERT INTO employees (employee_code, full_name, email, phone, gender, birth_date, address, department_id, position_id, join_date, status, ptkp_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          code,
          data.fullName,
          data.email.toLowerCase(),
          data.phone,
          data.gender,
          data.birthDate,
          data.address,
          data.departmentId,
          data.positionId,
          data.joinDate,
          data.status,
          data.ptkpStatus,
        ],
        conn,
      );
      await setComponents(result.insertId, data.componentIds, conn);
      return result.insertId;
    });
    await auditLog({ action: 'employee.create', entity: 'employee', entityId: id, description: `Menambah karyawan ${data.fullName} (${code})` }, req);
    const row = await queryOne<EmployeeRow>(`${BASE_SELECT} WHERE e.id = ?`, [id]);
    res.status(201).json(mapEmployee(row!));
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<EmployeeRow>('SELECT * FROM employees WHERE id = ?', [id]);
    if (!existing) throw notFound('Karyawan tidak ditemukan');
    const data = employeeSchema.parse(req.body ?? {});
    await validateRefs(data, id);
    await withTransaction(async (conn) => {
      await execute(
        `UPDATE employees SET full_name = ?, email = ?, phone = ?, gender = ?, birth_date = ?, address = ?,
           department_id = ?, position_id = ?, join_date = ?, status = ?, ptkp_status = ? WHERE id = ?`,
        [
          data.fullName,
          data.email.toLowerCase(),
          data.phone,
          data.gender,
          data.birthDate,
          data.address,
          data.departmentId,
          data.positionId,
          data.joinDate,
          data.status,
          data.ptkpStatus,
          id,
        ],
        conn,
      );
      await setComponents(id, data.componentIds, conn);
    });
    await auditLog({ action: 'employee.update', entity: 'employee', entityId: id, description: `Mengubah data karyawan ${data.fullName}` }, req);
    const row = await queryOne<EmployeeRow>(`${BASE_SELECT} WHERE e.id = ?`, [id]);
    res.json(mapEmployee(row!));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<EmployeeRow>('SELECT * FROM employees WHERE id = ?', [id]);
    if (!existing) throw notFound('Karyawan tidak ditemukan');
    const payrollUsed = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM payroll_items WHERE employee_id = ?', [id]);
    if (payrollUsed && Number(payrollUsed.c) > 0) {
      throw conflict('Karyawan sudah memiliki riwayat penggajian sehingga tidak dapat dihapus. Ubah status menjadi nonaktif.');
    }
    const leaveUsed = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM leave_requests WHERE employee_id = ?', [id]);
    if (leaveUsed && Number(leaveUsed.c) > 0) throw conflict('Karyawan memiliki riwayat pengajuan cuti sehingga tidak dapat dihapus. Ubah status menjadi nonaktif.');
    const attUsed = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM attendance WHERE employee_id = ?', [id]);
    if (attUsed && Number(attUsed.c) > 0) throw conflict('Karyawan memiliki riwayat absensi sehingga tidak dapat dihapus. Ubah status menjadi nonaktif.');
    await execute('DELETE FROM employees WHERE id = ?', [id]);
    await auditLog({ action: 'employee.delete', entity: 'employee', entityId: id, description: `Menghapus karyawan ${existing.full_name}` }, req);
    res.json({ message: 'Karyawan berhasil dihapus' });
  });

  return router;
}
