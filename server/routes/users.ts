import { Router } from 'express';
import { z } from 'zod';
import { hashPassword } from '../auth.js';
import { execute, query, queryOne, type RowDataPacket } from '../db.js';
import { badRequest, conflict, forbidden, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';

interface UserRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'hrd' | 'karyawan';
  is_active: number;
  employee_id: number | null;
  last_login_at: string | null;
  created_at: string;
  employee_name: string | null;
  employee_code: string | null;
}

const baseSchema = z.object({
  name: z.string().trim().min(3, 'Nama minimal 3 karakter').max(150),
  email: z.string().trim().email('Format email tidak valid').max(150),
  role: z.enum(['admin', 'hrd', 'karyawan'], { message: 'Role tidak valid' }),
  employeeId: z.number().int().positive().nullable().optional().default(null),
  isActive: z.boolean().optional().default(true),
});

const createSchema = baseSchema.extend({
  password: z.string().min(6, 'Password minimal 6 karakter').max(100),
});

const updateSchema = baseSchema.extend({
  password: z.string().min(6, 'Password minimal 6 karakter').max(100).optional().or(z.literal('')),
});

const BASE_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.is_active, u.employee_id, u.last_login_at, u.created_at,
         e.full_name AS employee_name, e.employee_code
  FROM users u LEFT JOIN employees e ON e.id = u.employee_id
`;

function mapUser(r: UserRow) {
  return {
    id: r.id,
    name: r.name,
    email: r.email,
    role: r.role,
    isActive: Boolean(r.is_active),
    employeeId: r.employee_id,
    employeeName: r.employee_name,
    employeeCode: r.employee_code,
    lastLoginAt: r.last_login_at,
    createdAt: r.created_at,
  };
}

async function validateLinks(data: z.infer<typeof baseSchema>, excludeId?: number) {
  if (data.role === 'karyawan' && !data.employeeId) {
    throw badRequest('Role karyawan wajib terhubung dengan data karyawan');
  }
  if (data.employeeId) {
    const emp = await queryOne<RowDataPacket>('SELECT id, full_name FROM employees WHERE id = ?', [data.employeeId]);
    if (!emp) throw badRequest('Data karyawan yang dipilih tidak ditemukan');
    const linked = await queryOne<RowDataPacket>(
      'SELECT id FROM users WHERE employee_id = ? AND id <> ?',
      [data.employeeId, excludeId ?? 0],
    );
    if (linked) throw conflict('Karyawan tersebut sudah terhubung dengan akun pengguna lain');
  }
}

export function usersRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await query<UserRow>(`${BASE_SELECT} ORDER BY u.role ASC, u.name ASC`);
    res.json(rows.map(mapUser));
  });

  router.post('/', async (req, res) => {
    const data = createSchema.parse(req.body ?? {});
    await validateLinks(data);
    const dup = await queryOne<RowDataPacket>('SELECT id FROM users WHERE email = ?', [data.email.toLowerCase()]);
    if (dup) throw conflict('Email sudah digunakan oleh akun lain');
    const result = await execute(
      'INSERT INTO users (name, email, password_hash, role, is_active, employee_id) VALUES (?, ?, ?, ?, ?, ?)',
      [data.name, data.email.toLowerCase(), await hashPassword(data.password), data.role, data.isActive ? 1 : 0, data.employeeId],
    );
    await auditLog({ action: 'user.create', entity: 'user', entityId: result.insertId, description: `Membuat akun ${data.email} (${data.role})` }, req);
    const row = await queryOne<UserRow>(`${BASE_SELECT} WHERE u.id = ?`, [result.insertId]);
    res.status(201).json(mapUser(row!));
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<UserRow>(`${BASE_SELECT} WHERE u.id = ?`, [id]);
    if (!existing) throw notFound('Pengguna tidak ditemukan');
    const data = updateSchema.parse(req.body ?? {});
    await validateLinks(data, id);
    const dup = await queryOne<RowDataPacket>('SELECT id FROM users WHERE email = ? AND id <> ?', [data.email.toLowerCase(), id]);
    if (dup) throw conflict('Email sudah digunakan oleh akun lain');

    const self = req.user!;
    if (id === self.id) {
      if (!data.isActive) throw forbidden('Anda tidak dapat menonaktifkan akun Anda sendiri');
      if (data.role !== 'admin') throw forbidden('Anda tidak dapat mengubah role akun Anda sendiri');
    }
    // Jangan sampai admin aktif terakhir hilang
    if (existing.role === 'admin' && existing.is_active && (data.role !== 'admin' || !data.isActive)) {
      const otherAdmins = await queryOne<RowDataPacket>(
        `SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?`,
        [id],
      );
      if (!otherAdmins || Number(otherAdmins.c) === 0) throw forbidden('Harus tersisa minimal satu admin yang aktif');
    }

    await execute(
      'UPDATE users SET name = ?, email = ?, role = ?, is_active = ?, employee_id = ? WHERE id = ?',
      [data.name, data.email.toLowerCase(), data.role, data.isActive ? 1 : 0, data.employeeId, id],
    );
    if (data.password) {
      await execute('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(data.password), id]);
    }
    await auditLog({
      action: 'user.update',
      entity: 'user',
      entityId: id,
      description: `Mengubah akun ${data.email}${data.password ? ' (reset password)' : ''}`,
    }, req);
    const row = await queryOne<UserRow>(`${BASE_SELECT} WHERE u.id = ?`, [id]);
    res.json(mapUser(row!));
  });

  router.post('/:id/reset-password', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<UserRow>('SELECT id, email FROM users WHERE id = ?', [id]);
    if (!existing) throw notFound('Pengguna tidak ditemukan');
    const { password } = z.object({ password: z.string().min(6, 'Password minimal 6 karakter').max(100) }).parse(req.body ?? {});
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(password), id]);
    await auditLog({ action: 'user.reset_password', entity: 'user', entityId: id, description: `Reset password akun ${existing.email}` }, req);
    res.json({ message: 'Password berhasil direset' });
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<UserRow>('SELECT id, email, role, is_active FROM users WHERE id = ?', [id]);
    if (!existing) throw notFound('Pengguna tidak ditemukan');
    if (id === req.user!.id) throw forbidden('Anda tidak dapat menghapus akun Anda sendiri');
    if (existing.role === 'admin' && existing.is_active) {
      const otherAdmins = await queryOne<RowDataPacket>(
        `SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1 AND id <> ?`,
        [id],
      );
      if (!otherAdmins || Number(otherAdmins.c) === 0) throw forbidden('Harus tersisa minimal satu admin yang aktif');
    }
    await execute('DELETE FROM users WHERE id = ?', [id]);
    await auditLog({ action: 'user.delete', entity: 'user', entityId: id, description: `Menghapus akun ${existing.email}` }, req);
    res.json({ message: 'Pengguna berhasil dihapus' });
  });

  return router;
}
