import { Router } from 'express';
import { z } from 'zod';
import { query, queryOne, execute, type RowDataPacket } from '../db.js';
import { conflict, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import { formatRupiah } from '../utils/date.js';

interface DepartmentRow extends RowDataPacket {
  id: number;
  code: string;
  name: string;
  employee_count: number;
}

const departmentSchema = z.object({
  code: z.string().trim().min(2, 'Kode minimal 2 karakter').max(10).toUpperCase(),
  name: z.string().trim().min(2, 'Nama departemen minimal 2 karakter').max(100),
});

export function departmentsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await query<DepartmentRow>(
      `SELECT d.id, d.code, d.name,
              (SELECT COUNT(*) FROM employees e WHERE e.department_id = d.id AND e.status = 'aktif') AS employee_count
       FROM departments d ORDER BY d.name ASC`,
    );
    res.json(
      rows.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        employeeCount: Number(r.employee_count),
      })),
    );
  });

  router.post('/', async (req, res) => {
    const data = departmentSchema.parse(req.body ?? {});
    const dup = await queryOne<RowDataPacket>(
      'SELECT id FROM departments WHERE code = ? OR name = ?',
      [data.code, data.name],
    );
    if (dup) throw conflict('Kode atau nama departemen sudah digunakan');
    const result = await execute('INSERT INTO departments (code, name) VALUES (?, ?)', [data.code, data.name]);
    await auditLog({ action: 'department.create', entity: 'department', entityId: result.insertId, description: `Menambah departemen ${data.name}` }, req);
    const created = await queryOne<DepartmentRow>('SELECT id, code, name FROM departments WHERE id = ?', [result.insertId]);
    res.status(201).json({ id: created!.id, code: created!.code, name: created!.name, employeeCount: 0 });
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const data = departmentSchema.parse(req.body ?? {});
    const existing = await queryOne<DepartmentRow>('SELECT id, code, name FROM departments WHERE id = ?', [id]);
    if (!existing) throw notFound('Departemen tidak ditemukan');
    const dup = await queryOne<RowDataPacket>(
      'SELECT id FROM departments WHERE (code = ? OR name = ?) AND id <> ?',
      [data.code, data.name, id],
    );
    if (dup) throw conflict('Kode atau nama departemen sudah digunakan');
    await execute('UPDATE departments SET code = ?, name = ? WHERE id = ?', [data.code, data.name, id]);
    await auditLog({ action: 'department.update', entity: 'department', entityId: id, description: `Mengubah departemen ${existing.name} → ${data.name}` }, req);
    res.json({ id, code: data.code, name: data.name });
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<DepartmentRow>('SELECT id, name FROM departments WHERE id = ?', [id]);
    if (!existing) throw notFound('Departemen tidak ditemukan');
    const used = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM employees WHERE department_id = ?', [id]);
    if (used && Number(used.c) > 0) throw conflict('Departemen masih memiliki karyawan sehingga tidak dapat dihapus');
    await execute('DELETE FROM departments WHERE id = ?', [id]);
    await auditLog({ action: 'department.delete', entity: 'department', entityId: id, description: `Menghapus departemen ${existing.name}` }, req);
    res.json({ message: 'Departemen berhasil dihapus' });
  });

  return router;
}

// =====================================================================
// Jabatan (Positions)
// =====================================================================
interface PositionRow extends RowDataPacket {
  id: number;
  name: string;
  base_salary: number;
  description: string;
  is_active: number;
  employee_count: number;
}

const positionSchema = z.object({
  name: z.string().trim().min(2, 'Nama jabatan minimal 2 karakter').max(100),
  baseSalary: z.number().min(0, 'Gaji pokok tidak boleh negatif').max(1_000_000_000_000),
  description: z.string().trim().max(255).optional().default(''),
  isActive: z.boolean().optional().default(true),
});

function mapPosition(r: PositionRow) {
  return {
    id: r.id,
    name: r.name,
    baseSalary: Number(r.base_salary),
    baseSalaryFormatted: formatRupiah(r.base_salary),
    description: r.description,
    isActive: Boolean(r.is_active),
    employeeCount: Number(r.employee_count),
  };
}

export function positionsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await query<PositionRow>(
      `SELECT p.id, p.name, p.base_salary, p.description, p.is_active,
              (SELECT COUNT(*) FROM employees e WHERE e.position_id = p.id) AS employee_count
       FROM positions p ORDER BY p.base_salary DESC, p.name ASC`,
    );
    res.json(rows.map(mapPosition));
  });

  router.post('/', async (req, res) => {
    const data = positionSchema.parse(req.body ?? {});
    const dup = await queryOne<RowDataPacket>('SELECT id FROM positions WHERE name = ?', [data.name]);
    if (dup) throw conflict('Nama jabatan sudah digunakan');
    const result = await execute(
      'INSERT INTO positions (name, base_salary, description, is_active) VALUES (?, ?, ?, ?)',
      [data.name, data.baseSalary, data.description, data.isActive ? 1 : 0],
    );
    await auditLog({ action: 'position.create', entity: 'position', entityId: result.insertId, description: `Menambah jabatan ${data.name} (gaji pokok ${formatRupiah(data.baseSalary)})` }, req);
    const created = await queryOne<PositionRow>(
      `SELECT p.*, 0 AS employee_count FROM positions p WHERE p.id = ?`,
      [result.insertId],
    );
    res.status(201).json(mapPosition(created!));
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const data = positionSchema.parse(req.body ?? {});
    const existing = await queryOne<PositionRow>('SELECT * FROM positions WHERE id = ?', [id]);
    if (!existing) throw notFound('Jabatan tidak ditemukan');
    const dup = await queryOne<RowDataPacket>('SELECT id FROM positions WHERE name = ? AND id <> ?', [data.name, id]);
    if (dup) throw conflict('Nama jabatan sudah digunakan');
    await execute(
      'UPDATE positions SET name = ?, base_salary = ?, description = ?, is_active = ? WHERE id = ?',
      [data.name, data.baseSalary, data.description, data.isActive ? 1 : 0, id],
    );
    await auditLog({ action: 'position.update', entity: 'position', entityId: id, description: `Mengubah jabatan ${existing.name} → ${data.name}` }, req);
    const row = await queryOne<PositionRow>(
      `SELECT p.*, (SELECT COUNT(*) FROM employees e WHERE e.position_id = p.id) AS employee_count
       FROM positions p WHERE p.id = ?`,
      [id],
    );
    res.json(mapPosition(row!));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<PositionRow>('SELECT * FROM positions WHERE id = ?', [id]);
    if (!existing) throw notFound('Jabatan tidak ditemukan');
    const used = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM employees WHERE position_id = ?', [id]);
    if (used && Number(used.c) > 0) throw conflict('Jabatan masih digunakan oleh karyawan sehingga tidak dapat dihapus');
    await execute('DELETE FROM positions WHERE id = ?', [id]);
    await auditLog({ action: 'position.delete', entity: 'position', entityId: id, description: `Menghapus jabatan ${existing.name}` }, req);
    res.json({ message: 'Jabatan berhasil dihapus' });
  });

  return router;
}
