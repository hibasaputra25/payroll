import { Router } from 'express';
import { z } from 'zod';
import { parseId } from '../http.js';
import { requireRole } from '../auth.js';
import { auditLog } from '../services/audit.js';
import {
  createHoliday,
  createHolidayRange,
  deleteHoliday,
  listHolidays,
  updateHoliday,
} from '../services/holidays.js';
import { isValidDateString, monthBounds } from '../utils/date.js';

const typeSchema = z.enum(['libur_nasional', 'cuti_bersama']);

const singleSchema = z.object({
  date: z.string().refine(isValidDateString, 'Tanggal tidak valid'),
  name: z.string().trim().min(2, 'Nama hari libur minimal 2 karakter').max(120),
  type: typeSchema,
  notes: z.string().trim().max(255).optional().default(''),
});

const rangeSchema = z.object({
  startDate: z.string().refine(isValidDateString, 'Tanggal mulai tidak valid'),
  endDate: z.string().refine(isValidDateString, 'Tanggal selesai tidak valid'),
  name: z.string().trim().min(2, 'Nama hari libur minimal 2 karakter').max(120),
  type: typeSchema,
  notes: z.string().trim().max(255).optional().default(''),
});

const updateSchema = z.object({
  date: z.string().refine(isValidDateString, 'Tanggal tidak valid').optional(),
  name: z.string().trim().min(2, 'Nama hari libur minimal 2 karakter').max(120).optional(),
  type: typeSchema.optional(),
  notes: z.string().trim().max(255).optional(),
});

export function holidaysRouter(): Router {
  const router = Router();
  const staff = requireRole('admin', 'hrd');

  // GET /api/holidays?year=2026&month=1 — semua role boleh melihat
  router.get('/', async (req, res) => {
    const year = Number(req.query.year);
    const month = Number(req.query.month);
    let from: string | undefined;
    let to: string | undefined;
    if (yearsValid(year, month)) {
      const bounds = monthBounds(year, month);
      from = bounds.start;
      to = bounds.end;
    } else if (yearsValid(year, 1)) {
      from = `${year}-01-01`;
      to = `${year}-12-31`;
    } else {
      const fromParam = typeof req.query.from === 'string' ? req.query.from : undefined;
      const toParam = typeof req.query.to === 'string' ? req.query.to : undefined;
      if (fromParam && isValidDateString(fromParam)) from = fromParam;
      if (toParam && isValidDateString(toParam)) to = toParam;
    }
    res.json({ items: await listHolidays(from, to) });
  });

  // POST /api/holidays — tambah 1 tanggal atau rentang (admin & HRD)
  router.post('/', staff, async (req, res) => {
    const body = req.body ?? {};
    if (body.startDate !== undefined || body.endDate !== undefined) {
      const data = rangeSchema.parse(body);
      const items = await createHolidayRange(data);
      await auditLog({
        action: 'holiday.create',
        entity: 'holiday',
        description: `Menambah ${items.length} hari libur "${data.name}" (${data.type}) ${data.startDate} s.d. ${data.endDate}`,
      }, req);
      res.status(201).json({ items });
      return;
    }
    const data = singleSchema.parse(body);
    const item = await createHoliday(data);
    await auditLog({
      action: 'holiday.create',
      entity: 'holiday',
      entityId: item.id,
      description: `Menambah hari libur "${item.name}" (${item.type}) tanggal ${item.date}`,
    }, req);
    res.status(201).json(item);
  });

  // PUT /api/holidays/:id — ubah (admin & HRD)
  router.put('/:id', staff, async (req, res) => {
    const id = parseId(String(req.params.id));
    const data = updateSchema.parse(req.body ?? {});
    const item = await updateHoliday(id, data);
    await auditLog({
      action: 'holiday.update',
      entity: 'holiday',
      entityId: id,
      description: `Mengubah hari libur "${item.name}" (${item.type}) tanggal ${item.date}`,
    }, req);
    res.json(item);
  });

  // DELETE /api/holidays/:id — hapus (admin & HRD)
  router.delete('/:id', staff, async (req, res) => {
    const id = parseId(String(req.params.id));
    await deleteHoliday(id);
    await auditLog({
      action: 'holiday.delete',
      entity: 'holiday',
      entityId: id,
      description: 'Menghapus hari libur',
    }, req);
    res.json({ message: 'Hari libur berhasil dihapus' });
  });

  return router;
}

function yearsValid(year: number, month: number): boolean {
  return Number.isInteger(year) && year >= 2000 && year <= 2100 && Number.isInteger(month) && month >= 1 && month <= 12;
}
