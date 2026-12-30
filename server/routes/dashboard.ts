import { Router } from 'express';
import type { AuthUser } from '../auth.js';
import { query, queryOne, type RowDataPacket } from '../db.js';
import { getSettings } from '../services/settings.js';
import { addMonths, formatRupiah, isWeekend, monthBounds, monthName, nowDateTime, periodLabel, todayString } from '../utils/date.js';

function lastNMonths(n: number): { year: number; month: number; label: string }[] {
  const now = new Date();
  const result: { year: number; month: number; label: string }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const p = addMonths(now.getFullYear(), now.getMonth() + 1, -i);
    result.push({ ...p, label: `${monthName(p.month, true)} ${String(p.year).slice(2)}` });
  }
  return result;
}

async function adminDashboard() {
  const today = todayString();
  const now = new Date();

  const empCount = await queryOne<RowDataPacket>(
    `SELECT COUNT(*) AS total, SUM(status='aktif') AS active FROM employees`,
  );
  const deptCount = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM departments');
  const posCount = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM positions WHERE is_active = 1');

  // Kehadiran hari ini
  const activeCount = Number(empCount?.active ?? 0);
  const todayAtt = await queryOne<RowDataPacket>(
    `SELECT
       SUM(a.status IN ('hadir','terlambat')) AS present,
       SUM(a.status = 'terlambat') AS late,
       SUM(a.status = 'alpha') AS alpha,
       SUM(a.status IN ('izin','sakit','cuti')) AS leave_days,
       COUNT(*) AS recorded
     FROM attendance a JOIN employees e ON e.id = a.employee_id
     WHERE a.date = ? AND e.status = 'aktif'`,
    [today],
  );
  const present = Number(todayAtt?.present ?? 0);
  const recorded = Number(todayAtt?.recorded ?? 0);
  const weekend = isWeekend(today);
  const attendanceToday = {
    date: today,
    isWeekend: weekend,
    activeEmployees: activeCount,
    present,
    late: Number(todayAtt?.late ?? 0),
    alpha: Number(todayAtt?.alpha ?? 0),
    leaveDays: Number(todayAtt?.leave_days ?? 0),
    notRecorded: Math.max(0, activeCount - recorded),
    rate: activeCount > 0 && !weekend ? Math.round((present / activeCount) * 100) : 0,
  };

  // Payroll bulan ini & terbaru
  const currentPayroll = await queryOne<RowDataPacket>(
    `SELECT p.*, (SELECT COUNT(*) FROM payroll_items i WHERE i.payroll_id = p.id) AS employee_count,
            (SELECT COALESCE(SUM(i.net_salary),0) FROM payroll_items i WHERE i.payroll_id = p.id) AS net_total
     FROM payrolls p WHERE p.period_month = ? AND p.period_year = ?`,
    [now.getMonth() + 1, now.getFullYear()],
  );
  const latestPayrollRow = await queryOne<RowDataPacket>(
    `SELECT p.*, (SELECT COUNT(*) FROM payroll_items i WHERE i.payroll_id = p.id) AS employee_count,
            (SELECT COALESCE(SUM(i.net_salary),0) FROM payroll_items i WHERE i.payroll_id = p.id) AS net_total
     FROM payrolls p ORDER BY p.period_year DESC, p.period_month DESC LIMIT 1`,
  );

  const recentPayrolls = await query<RowDataPacket>(
    `SELECT p.id, p.period_month, p.period_year, p.status,
            (SELECT COUNT(*) FROM payroll_items i WHERE i.payroll_id = p.id) AS employee_count,
            (SELECT COALESCE(SUM(i.net_salary),0) FROM payroll_items i WHERE i.payroll_id = p.id) AS net_total
     FROM payrolls p ORDER BY p.period_year DESC, p.period_month DESC LIMIT 4`,
  );

  // Tren pengeluaran gaji 6 bulan: bulan yang sudah final/paid; untuk bulan berjalan yang masih
  // draft, tampilkan nilai draft-nya agar grafik tidak terjun ke nol.
  const months = lastNMonths(6);
  const trendRows = await query<RowDataPacket>(
    `SELECT p.period_month, p.period_year, p.status, COALESCE(SUM(i.net_salary),0) AS total,
            COALESCE(SUM(i.gross_salary),0) AS gross
     FROM payrolls p LEFT JOIN payroll_items i ON i.payroll_id = p.id
     WHERE p.status IN ('final','paid')
        OR (p.status = 'draft' AND p.period_year = ? AND p.period_month = ?)
     GROUP BY p.period_month, p.period_year, p.status`,
    [now.getFullYear(), now.getMonth() + 1],
  );
  const trendMap = new Map(trendRows.map((r) => [`${r.period_year}-${r.period_month}`, r]));
  const payrollTrend = months.map((m) => {
    const row = trendMap.get(`${m.year}-${m.month}`);
    return {
      label: m.label,
      month: m.month,
      year: m.year,
      periodLabel: periodLabel(m.month, m.year),
      status: (row?.status as string | undefined) ?? null,
      netTotal: Number(row?.total ?? 0),
      grossTotal: Number(row?.gross ?? 0),
    };
  });

  // Komposisi karyawan per departemen
  const deptRows = await query<RowDataPacket>(
    `SELECT d.name, COUNT(e.id) AS total,
            SUM(e.status = 'aktif') AS active
     FROM departments d LEFT JOIN employees e ON e.department_id = d.id
     GROUP BY d.id, d.name ORDER BY active DESC, d.name ASC`,
  );
  const departmentDistribution = deptRows.map((d) => ({
    name: d.name as string,
    total: Number(d.total),
    active: Number(d.active ?? 0),
  }));

  // Absensi bulan berjalan (komposisi status)
  const { start, end } = monthBounds(now.getFullYear(), now.getMonth() + 1);
  const monthAtt = await queryOne<RowDataPacket>(
    `SELECT
       SUM(status = 'hadir') AS hadir,
       SUM(status = 'terlambat') AS terlambat,
       SUM(status IN ('izin','sakit','cuti')) AS izin,
       SUM(status = 'alpha') AS alpha
     FROM attendance WHERE date BETWEEN ? AND ?`,
    [start, end],
  );

  // Cuti menunggu persetujuan
  const pendingLeaves = await queryOne<RowDataPacket>(`SELECT COUNT(*) AS c FROM leave_requests WHERE status = 'pending'`);
  const leaveRows = await query<RowDataPacket>(
    `SELECT l.id, l.leave_type, l.start_date, l.end_date, l.days, e.full_name AS employee_name, d.name AS department_name
     FROM leave_requests l JOIN employees e ON e.id = l.employee_id JOIN departments d ON d.id = e.department_id
     WHERE l.status = 'pending' ORDER BY l.created_at ASC LIMIT 5`,
  );

  return {
    employeeCount: Number(empCount?.total ?? 0),
    activeEmployeeCount: activeCount,
    departmentCount: Number(deptCount?.c ?? 0),
    positionCount: Number(posCount?.c ?? 0),
    attendanceToday,
    currentPayroll: currentPayroll
      ? {
          id: currentPayroll.id,
          periodLabel: periodLabel(currentPayroll.period_month, currentPayroll.period_year),
          status: currentPayroll.status,
          employeeCount: Number(currentPayroll.employee_count),
          netTotal: Number(currentPayroll.net_total),
          netFormatted: formatRupiah(currentPayroll.net_total),
        }
      : null,
    latestPayroll: latestPayrollRow
      ? {
          id: latestPayrollRow.id,
          periodLabel: periodLabel(latestPayrollRow.period_month, latestPayrollRow.period_year),
          status: latestPayrollRow.status,
          employeeCount: Number(latestPayrollRow.employee_count),
          netTotal: Number(latestPayrollRow.net_total),
          netFormatted: formatRupiah(latestPayrollRow.net_total),
        }
      : null,
    payrollTrend,
    departmentDistribution,
    monthAttendance: {
      present: Number(monthAtt?.hadir ?? 0) + Number(monthAtt?.terlambat ?? 0),
      late: Number(monthAtt?.terlambat ?? 0),
      leave: Number(monthAtt?.izin ?? 0),
      alpha: Number(monthAtt?.alpha ?? 0),
    },
    recentPayrolls: recentPayrolls.map((p) => ({
      id: p.id,
      periodLabel: periodLabel(p.period_month, p.period_year),
      status: p.status,
      employeeCount: Number(p.employee_count),
      netTotal: Number(p.net_total),
      netFormatted: formatRupiah(p.net_total),
    })),
    pendingLeaveCount: Number(pendingLeaves?.c ?? 0),
    pendingLeaves: leaveRows.map((l) => ({
      id: l.id,
      employeeName: l.employee_name,
      departmentName: l.department_name,
      leaveType: l.leave_type,
      startDate: l.start_date,
      endDate: l.end_date,
      days: Number(l.days),
    })),
  };
}

async function employeeDashboard(user: AuthUser) {
  const today = todayString();
  const now = new Date();
  if (!user.employeeId) return { linked: false as const };

  const profile = await queryOne<RowDataPacket>(
    `SELECT e.id, e.employee_code, e.full_name, e.join_date, e.status, e.ptkp_status,
            p.name AS position_name, d.name AS department_name
     FROM employees e JOIN positions p ON p.id = e.position_id JOIN departments d ON d.id = e.department_id
     WHERE e.id = ?`,
    [user.employeeId],
  );
  if (!profile) return { linked: false as const };

  const { start, end } = monthBounds(now.getFullYear(), now.getMonth() + 1);
  const att = await queryOne<RowDataPacket>(
    `SELECT
       SUM(status = 'hadir') AS hadir,
       SUM(status = 'terlambat') AS terlambat,
       SUM(status IN ('izin','sakit','cuti')) AS izin,
       SUM(status = 'alpha') AS alpha,
       COALESCE(SUM(overtime_minutes), 0) AS overtime_minutes
     FROM attendance WHERE employee_id = ? AND date BETWEEN ? AND ?`,
    [user.employeeId, start, end],
  );

  const settings = await getSettings();
  const leaveBal = await queryOne<RowDataPacket>(
    'SELECT quota, used FROM leave_balances WHERE employee_id = ? AND year = ?',
    [user.employeeId, now.getFullYear()],
  );
  const quota = Number(leaveBal?.quota ?? settings.annualLeaveQuota);
  const used = Number(leaveBal?.used ?? 0);

  const latest = await queryOne<RowDataPacket>(
    `SELECT i.id, i.net_salary, i.gross_salary, i.total_deductions, i.slip_number, p.period_month, p.period_year, p.status
     FROM payroll_items i JOIN payrolls p ON p.id = i.payroll_id
     WHERE i.employee_id = ? AND p.status IN ('final','paid')
     ORDER BY p.period_year DESC, p.period_month DESC LIMIT 1`,
    [user.employeeId],
  );

  const history = await query<RowDataPacket>(
    `SELECT i.id, i.net_salary, p.period_month, p.period_year
     FROM payroll_items i JOIN payrolls p ON p.id = i.payroll_id
     WHERE i.employee_id = ? AND p.status IN ('final','paid')
     ORDER BY p.period_year DESC, p.period_month DESC LIMIT 6`,
    [user.employeeId],
  );
  const salaryTrend = history
    .reverse()
    .map((h) => ({
      label: monthName(h.period_month, true),
      periodLabel: periodLabel(h.period_month, h.period_year),
      netSalary: Number(h.net_salary),
    }));

  const recent = await query<RowDataPacket>(
    `SELECT date, status, check_in, check_out, late_minutes, overtime_minutes
     FROM attendance WHERE employee_id = ? ORDER BY date DESC LIMIT 7`,
    [user.employeeId],
  );

  const pending = await queryOne<RowDataPacket>(
    `SELECT COUNT(*) AS c FROM leave_requests WHERE employee_id = ? AND status = 'pending'`,
    [user.employeeId],
  );

  return {
    linked: true as const,
    profile: {
      id: profile.id,
      employeeCode: profile.employee_code,
      fullName: profile.full_name,
      positionName: profile.position_name,
      departmentName: profile.department_name,
      joinDate: profile.join_date,
      status: profile.status,
      ptkpStatus: profile.ptkp_status,
    },
    today,
    monthAttendance: {
      present: Number(att?.hadir ?? 0) + Number(att?.terlambat ?? 0),
      onTime: Number(att?.hadir ?? 0),
      late: Number(att?.terlambat ?? 0),
      leave: Number(att?.izin ?? 0),
      alpha: Number(att?.alpha ?? 0),
      overtimeMinutes: Number(att?.overtime_minutes ?? 0),
    },
    leaveBalance: { year: now.getFullYear(), quota, used, remaining: Math.max(0, quota - used) },
    latestPayslip: latest
      ? {
          id: latest.id,
          slipNumber: latest.slip_number,
          periodLabel: periodLabel(latest.period_month, latest.period_year),
          periodMonth: latest.period_month,
          periodYear: latest.period_year,
          status: latest.status,
          grossSalary: Number(latest.gross_salary),
          totalDeductions: Number(latest.total_deductions),
          netSalary: Number(latest.net_salary),
          netFormatted: formatRupiah(latest.net_salary),
        }
      : null,
    salaryTrend,
    recentAttendance: recent.map((r) => ({
      date: r.date,
      status: r.status,
      checkIn: r.check_in,
      checkOut: r.check_out,
      lateMinutes: Number(r.late_minutes),
      overtimeMinutes: Number(r.overtime_minutes),
    })),
    pendingLeaveCount: Number(pending?.c ?? 0),
  };
}

export function dashboardRouter(): Router {
  const router = Router();
  router.get('/', async (req, res) => {
    const user = req.user!;
    if (user.role === 'karyawan') {
      res.json({ role: 'karyawan', generatedAt: nowDateTime(), ...(await employeeDashboard(user)) });
      return;
    }
    res.json({ role: user.role, generatedAt: nowDateTime(), ...(await adminDashboard()) });
  });
  return router;
}
