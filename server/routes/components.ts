import { Router } from 'express';
import { z } from 'zod';
import { execute, query, queryOne, type RowDataPacket } from '../db.js';
import { conflict, notFound, parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import { formatRupiah } from '../utils/date.js';
import { getSettings } from '../services/settings.js';

interface ComponentRow extends RowDataPacket {
  id: number;
  name: string;
  type: 'tunjangan' | 'potongan';
  calc_method: 'nominal' | 'persentase';
  amount: number;
  description: string;
  is_active: number;
  usage_count: number;
}

const componentSchema = z
  .object({
    name: z.string().trim().min(2, 'Nama komponen minimal 2 karakter').max(120),
    type: z.enum(['tunjangan', 'potongan'], { message: 'Tipe harus tunjangan atau potongan' }),
    calcMethod: z.enum(['nominal', 'persentase'], { message: 'Metode harus nominal atau persentase' }),
    amount: z.number().min(0, 'Nilai tidak boleh negatif').max(1_000_000_000_000),
    description: z.string().trim().max(255).optional().default(''),
    isActive: z.boolean().optional().default(true),
  })
  .refine((d) => !(d.calcMethod === 'persentase' && d.amount > 100), {
    message: 'Persentase maksimal 100%',
    path: ['amount'],
  })
  .refine((d) => !(d.calcMethod === 'nominal' && d.amount <= 0), {
    message: 'Nominal harus lebih dari 0',
    path: ['amount'],
  });

function mapComponent(r: ComponentRow) {
  const calcMethod = r.calc_method;
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    calcMethod,
    amount: Number(r.amount),
    amountDisplay:
      calcMethod === 'persentase' ? `${Number(r.amount)}%` : formatRupiah(r.amount),
    description: r.description,
    isActive: Boolean(r.is_active),
    usageCount: Number(r.usage_count),
  };
}

export function componentsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const rows = await query<ComponentRow>(
      `SELECT c.*, (SELECT COUNT(*) FROM employee_components ec WHERE ec.component_id = c.id) AS usage_count
       FROM components c ORDER BY c.type ASC, c.name ASC`,
    );
    res.json(rows.map(mapComponent));
  });

  /** Info aturan perhitungan aktif (untuk banner di halaman komponen gaji) */
  router.get('/rules', async (_req, res) => {
    const s = await getSettings();
    res.json({
      overtime: {
        divisor: s.overtimeDivisor,
        multiplier1: s.overtimeMultiplier1,
        multiplier2: s.overtimeMultiplier2,
        firstHourMinutes: s.overtimeFirstHourMinutes,
      },
      lateDeductionPerDay: s.lateDeductionPerDay,
      alphaDeductionPerDay: s.alphaDeductionPerDay,
      workingDaysPerMonth: s.workingDaysPerMonth,
      workStartTime: s.workStartTime,
      workEndTime: s.workEndTime,
    });
  });

  router.post('/', async (req, res) => {
    const data = componentSchema.parse(req.body ?? {});
    const dup = await queryOne<RowDataPacket>('SELECT id FROM components WHERE name = ?', [data.name]);
    if (dup) throw conflict('Nama komponen sudah digunakan');
    const result = await execute(
      'INSERT INTO components (name, type, calc_method, amount, description, is_active) VALUES (?, ?, ?, ?, ?, ?)',
      [data.name, data.type, data.calcMethod, data.amount, data.description, data.isActive ? 1 : 0],
    );
    await auditLog({ action: 'component.create', entity: 'component', entityId: result.insertId, description: `Menambah komponen ${data.name}` }, req);
    const created = await queryOne<ComponentRow>('SELECT c.*, 0 AS usage_count FROM components c WHERE c.id = ?', [result.insertId]);
    res.status(201).json(mapComponent(created!));
  });

  router.put('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const data = componentSchema.parse(req.body ?? {});
    const existing = await queryOne<ComponentRow>('SELECT c.*, 0 AS usage_count FROM components c WHERE c.id = ?', [id]);
    if (!existing) throw notFound('Komponen tidak ditemukan');
    const dup = await queryOne<RowDataPacket>('SELECT id FROM components WHERE name = ? AND id <> ?', [data.name, id]);
    if (dup) throw conflict('Nama komponen sudah digunakan');
    await execute(
      'UPDATE components SET name = ?, type = ?, calc_method = ?, amount = ?, description = ?, is_active = ? WHERE id = ?',
      [data.name, data.type, data.calcMethod, data.amount, data.description, data.isActive ? 1 : 0, id],
    );
    await auditLog({ action: 'component.update', entity: 'component', entityId: id, description: `Mengubah komponen ${data.name}` }, req);
    const row = await queryOne<ComponentRow>(
      `SELECT c.*, (SELECT COUNT(*) FROM employee_components ec WHERE ec.component_id = c.id) AS usage_count
       FROM components c WHERE c.id = ?`,
      [id],
    );
    res.json(mapComponent(row!));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const existing = await queryOne<ComponentRow>('SELECT c.*, 0 AS usage_count FROM components c WHERE c.id = ?', [id]);
    if (!existing) throw notFound('Komponen tidak ditemukan');
    const used = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM employee_components WHERE component_id = ?', [id]);
    if (used && Number(used.c) > 0) {
      throw conflict('Komponen masih dipakai oleh karyawan. Lepas dari karyawan terlebih dahulu atau nonaktifkan komponen.');
    }
    await execute('DELETE FROM components WHERE id = ?', [id]);
    await auditLog({ action: 'component.delete', entity: 'component', entityId: id, description: `Menghapus komponen ${existing.name}` }, req);
    res.json({ message: 'Komponen berhasil dihapus' });
  });

  return router;
}
