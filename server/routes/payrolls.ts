import { Router } from 'express';
import { z } from 'zod';
import { parseId } from '../http.js';
import { auditLog } from '../services/audit.js';
import {
  addBonus,
  createPayroll,
  deleteBonus,
  deletePayroll,
  finalizePayroll,
  getPayrollDetail,
  listPayrolls,
  markPayrollPaid,
  recalculatePayroll,
} from '../services/payrollService.js';
import { periodLabel } from '../utils/date.js';

const createSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  notes: z.string().trim().max(255).optional().default(''),
});

const bonusSchema = z.object({
  employeeId: z.number().int().positive(),
  description: z.string().trim().min(2, 'Keterangan bonus minimal 2 karakter').max(150),
  amount: z.number().positive('Nominal bonus harus lebih dari 0').max(1_000_000_000_000),
});

export function payrollsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const list = await listPayrolls();
    res.json(
      list.map((p) => ({
        ...p,
        periodLabel: periodLabel(p.period_month, p.period_year),
      })),
    );
  });

  router.post('/', async (req, res) => {
    const data = createSchema.parse(req.body ?? {});
    const payroll = await createPayroll(data.month, data.year, req.user?.id ?? null, data.notes);
    await auditLog({
      action: 'payroll.create',
      entity: 'payroll',
      entityId: payroll.id,
      description: `Membuat periode penggajian ${periodLabel(data.month, data.year)}`,
    }, req);
    res.status(201).json(await getPayrollDetail(payroll.id));
  });

  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    res.json(await getPayrollDetail(id));
  });

  router.post('/:id/calculate', async (req, res) => {
    const id = parseId(req.params.id);
    await recalculatePayroll(id);
    await auditLog({ action: 'payroll.recalculate', entity: 'payroll', entityId: id, description: 'Menghitung ulang penggajian' }, req);
    res.json(await getPayrollDetail(id));
  });

  router.post('/:id/finalize', async (req, res) => {
    const id = parseId(req.params.id);
    const payroll = await finalizePayroll(id, req.user?.id ?? null);
    await auditLog({
      action: 'payroll.finalize',
      entity: 'payroll',
      entityId: id,
      description: `Finalisasi penggajian ${periodLabel(payroll.period_month, payroll.period_year)}`,
    }, req);
    res.json(await getPayrollDetail(id));
  });

  router.post('/:id/pay', async (req, res) => {
    const id = parseId(req.params.id);
    const payroll = await markPayrollPaid(id, req.user?.id ?? null);
    await auditLog({
      action: 'payroll.pay',
      entity: 'payroll',
      entityId: id,
      description: `Menandai penggajian ${periodLabel(payroll.period_month, payroll.period_year)} sudah dibayar`,
    }, req);
    res.json(await getPayrollDetail(id));
  });

  router.delete('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    await deletePayroll(id);
    await auditLog({ action: 'payroll.delete', entity: 'payroll', entityId: id, description: 'Menghapus draft penggajian' }, req);
    res.json({ message: 'Draft penggajian berhasil dihapus' });
  });

  router.post('/:id/bonuses', async (req, res) => {
    const id = parseId(req.params.id);
    const data = bonusSchema.parse(req.body ?? {});
    await addBonus(id, data.employeeId, data.description, data.amount, req.user?.id ?? null);
    await auditLog({
      action: 'payroll.bonus.add',
      entity: 'payroll',
      entityId: id,
      description: `Menambah bonus untuk karyawan #${data.employeeId}: ${data.description}`,
    }, req);
    res.status(201).json(await getPayrollDetail(id));
  });

  router.delete('/:id/bonuses/:bonusId', async (req, res) => {
    const id = parseId(req.params.id);
    const bonusId = parseId(req.params.bonusId, 'ID bonus');
    await deleteBonus(id, bonusId);
    await auditLog({ action: 'payroll.bonus.delete', entity: 'payroll', entityId: id, description: `Menghapus bonus #${bonusId}` }, req);
    res.json(await getPayrollDetail(id));
  });

  return router;
}
