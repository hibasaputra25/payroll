import express, { type Express } from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import compression from 'compression';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { config } from './config.js';
import { requireAuth, requireRole } from './auth.js';
import { errorHandler } from './http.js';
import { authRouter } from './routes/auth.js';
import { departmentsRouter, positionsRouter } from './routes/master.js';
import { employeesRouter } from './routes/employees.js';
import { employeesExcelRouter } from './routes/employeesExcel.js';
import { componentsRouter } from './routes/components.js';
import { attendanceRouter } from './routes/attendance.js';
import { leavesRouter } from './routes/leaves.js';
import { payrollsRouter } from './routes/payrolls.js';
import { payslipsRouter } from './routes/payslips.js';
import { payrollProgressRouter } from './routes/payrollProgress.js';
import { calendarRouter } from './routes/calendar.js';
import { holidaysRouter } from './routes/holidays.js';
import { dashboardRouter } from './routes/dashboard.js';
import { reportsRouter } from './routes/reports.js';
import { usersRouter } from './routes/users.js';
import { auditRouter, settingsRouter } from './routes/settings.js';

export function createApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // ---------- Health check ----------
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  // ---------- Auth ----------
  app.use('/api/auth', authRouter());

  // ---------- Dashboard (semua role yang login) ----------
  app.use('/api/dashboard', requireAuth, dashboardRouter());

  // ---------- Master data (admin & hrd) ----------
  const staff = requireRole('admin', 'hrd');
  app.use('/api/departments', requireAuth, staff, departmentsRouter());
  app.use('/api/positions', requireAuth, staff, positionsRouter());
  app.use('/api/employees', requireAuth, staff, employeesExcelRouter()); // /template, /export, /import
  app.use('/api/employees', requireAuth, staff, employeesRouter());
  app.use('/api/components', requireAuth, staff, componentsRouter());
  app.use('/api/attendance', requireAuth, staff, attendanceRouter());
  app.use('/api/payrolls', requireAuth, staff, payrollsRouter());
  app.use('/api/reports', requireAuth, staff, reportsRouter());

  // ---------- Cuti (semua role) ----------
  app.use('/api/leaves', requireAuth, leavesRouter());

  // ---------- Slip gaji (semua role; karyawan hanya miliknya) ----------
  app.use('/api/payslips', requireAuth, payslipsRouter());

  // ---------- Progres gaji periode berjalan (semua role) ----------
  app.use('/api/payroll-progress', requireAuth, payrollProgressRouter());

  // ---------- Kalender & hari libur (lihat: semua role; kelola: admin & HRD) ----------
  app.use('/api/calendar', requireAuth, calendarRouter());
  app.use('/api/holidays', requireAuth, holidaysRouter());

  // ---------- Pengaturan (baca: semua staff; tulis: admin) ----------
  app.use(
    '/api/settings',
    requireAuth,
    (req, res, next) => {
      if (req.method === 'GET') return staff(req, res, next);
      return requireRole('admin')(req, res, next);
    },
    settingsRouter(),
  );

  // ---------- Users & Audit log (admin) ----------
  app.use('/api/users', requireAuth, requireRole('admin'), usersRouter());
  app.use('/api/audit-logs', requireAuth, requireRole('admin'), auditRouter());

  // ---------- Static frontend (production build) ----------
  const distDir = path.join(config.rootDir, 'dist');
  if (existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  // ---------- 404 API ----------
  app.use('/api', (_req, res) => {
    res.status(404).json({ message: 'Endpoint tidak ditemukan' });
  });

  app.use(errorHandler);
  return app;
}
