import { Router } from 'express';
import { badRequest } from '../http.js';
import { getCalendarMonth } from '../services/calendar.js';

/**
 * Kalender bulanan — semua role.
 * Karyawan hanya melihat catatan absensinya sendiri.
 */
export function calendarRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const now = new Date();
    const month = Number(req.query.month) || now.getMonth() + 1;
    const year = Number(req.query.year) || now.getFullYear();
    const user = req.user!;

    let employeeId: number | null = null;
    if (user.role === 'karyawan') {
      employeeId = user.employeeId ?? -1;
    } else if (req.query.employeeId !== undefined && req.query.employeeId !== '') {
      const id = Number(req.query.employeeId);
      if (!Number.isFinite(id) || id <= 0) throw badRequest('Karyawan tidak valid');
      employeeId = id;
    }

    res.json(await getCalendarMonth(month, year, { employeeId }));
  });

  return router;
}
