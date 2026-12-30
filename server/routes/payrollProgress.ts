import { Router } from 'express';
import { getPayrollProgressReport, buildProgressExcel } from '../services/payrollProgress.js';

/**
 * Progres gaji periode berjalan — dapat diakses semua role.
 * Untuk role `karyawan`, laporan dibatasi hanya untuk dirinya sendiri.
 */
export function payrollProgressRouter(): Router {
  const router = Router();

  const scope = (req: { user?: { role: string; employeeId: number | null } }) => {
    const u = req.user;
    if (u && u.role === 'karyawan') {
      return { employeeId: u.employeeId ?? -1 };
    }
    return {};
  };

  // GET /api/payroll-progress?month=1&year=2026 — prorata perolehan awal bulan s.d. hari ini
  router.get('/', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    res.json(await getPayrollProgressReport(month, year, scope(req)));
  });

  // GET /api/payroll-progress/export?month=..&year=.. — unduh XLSX
  router.get('/export', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    const { buffer, filename } = await buildProgressExcel(month, year, scope(req));
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  });

  return router;
}
