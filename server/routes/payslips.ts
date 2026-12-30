import { Router } from 'express';
import type { AuthUser } from '../auth.js';
import { query, queryOne, type RowDataPacket } from '../db.js';
import { forbidden, notFound, parseId } from '../http.js';
import { buildPayslipPdf } from '../services/payslipPdf.js';
import { getSettings } from '../services/settings.js';
import { formatDateID, formatRupiah, monthName, periodLabel } from '../utils/date.js';

export interface PayslipItemRow extends RowDataPacket {
  id: number;
  payroll_id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  position_name: string;
  department_name: string;
  base_salary: number;
  present_days: number;
  late_days: number;
  absent_days: number;
  paid_leave_days: number;
  overtime_minutes: number;
  fixed_allowance_total: number;
  bonus_total: number;
  overtime_pay: number;
  gross_salary: number;
  alpha_deduction: number;
  late_deduction: number;
  fixed_deduction_total: number;
  pph21_deduction: number;
  total_deductions: number;
  net_salary: number;
  slip_number: string | null;
  period_month: number;
  period_year: number;
  payroll_status: 'draft' | 'final' | 'paid';
  finalized_at: string | null;
  paid_at: string | null;
  employee_email: string;
  employee_join_date: string;
  ptkp_status: string;
}

export const PAYSLIP_SELECT = `
  SELECT i.*, p.period_month, p.period_year, p.status AS payroll_status, p.finalized_at, p.paid_at,
         e.email AS employee_email, e.join_date AS employee_join_date, e.ptkp_status
  FROM payroll_items i
  JOIN payrolls p ON p.id = i.payroll_id
  JOIN employees e ON e.id = i.employee_id
`;

export interface PayslipDetail {
  id: number;
  slipNumber: string | null;
  payrollId: number;
  payrollStatus: 'final' | 'paid';
  periodMonth: number;
  periodYear: number;
  periodLabel: string;
  employee: {
    id: number;
    code: string;
    name: string;
    email: string;
    positionName: string;
    departmentName: string;
    joinDate: string;
    ptkpStatus: string;
  };
  attendance: {
    presentDays: number;
    lateDays: number;
    absentDays: number;
    paidLeaveDays: number;
    overtimeMinutes: number;
  };
  earnings: { label: string; amount: number }[];
  deductions: { label: string; amount: number }[];
  summary: {
    grossSalary: number;
    totalDeductions: number;
    netSalary: number;
  };
  breakdown: {
    fixedAllowanceTotal: number;
    bonusTotal: number;
    overtimePay: number;
    fixedDeductionTotal: number;
    alphaDeduction: number;
    lateDeduction: number;
    pph21Deduction: number;
  };
  finalizedAt: string | null;
  paidAt: string | null;
}

export async function loadPayslip(itemId: number, user: AuthUser): Promise<PayslipDetail> {
  const row = await queryOne<PayslipItemRow>(`${PAYSLIP_SELECT} WHERE i.id = ?`, [itemId]);
  if (!row) throw notFound('Slip gaji tidak ditemukan');
  if (row.payroll_status === 'draft') throw notFound('Slip gaji belum tersedia karena penggajian masih berstatus draft');
  if (user.role === 'karyawan' && row.employee_id !== user.employeeId) {
    throw forbidden('Anda tidak dapat melihat slip gaji karyawan lain');
  }

  const details = await query<RowDataPacket>(
    'SELECT category, label, amount, sort_order FROM payroll_item_details WHERE payroll_item_id = ? ORDER BY sort_order ASC',
    [itemId],
  );

  const earnings: { label: string; amount: number }[] = [];
  const deductions: { label: string; amount: number }[] = [];
  for (const d of details) {
    const amount = Number(d.amount);
    if (amount >= 0) {
      earnings.push({ label: d.label, amount });
    } else {
      deductions.push({ label: d.label, amount: Math.abs(amount) });
    }
  }

  return {
    id: row.id,
    slipNumber: row.slip_number,
    payrollId: row.payroll_id,
    payrollStatus: row.payroll_status as 'final' | 'paid',
    periodMonth: row.period_month,
    periodYear: row.period_year,
    periodLabel: periodLabel(row.period_month, row.period_year),
    employee: {
      id: row.employee_id,
      code: row.employee_code,
      name: row.employee_name,
      email: row.employee_email,
      positionName: row.position_name,
      departmentName: row.department_name,
      joinDate: row.employee_join_date,
      ptkpStatus: row.ptkp_status,
    },
    attendance: {
      presentDays: Number(row.present_days),
      lateDays: Number(row.late_days),
      absentDays: Number(row.absent_days),
      paidLeaveDays: Number(row.paid_leave_days),
      overtimeMinutes: Number(row.overtime_minutes),
    },
    earnings,
    deductions,
    summary: {
      grossSalary: Number(row.gross_salary),
      totalDeductions: Number(row.total_deductions),
      netSalary: Number(row.net_salary),
    },
    breakdown: {
      fixedAllowanceTotal: Number(row.fixed_allowance_total),
      bonusTotal: Number(row.bonus_total),
      overtimePay: Number(row.overtime_pay),
      fixedDeductionTotal: Number(row.fixed_deduction_total),
      alphaDeduction: Number(row.alpha_deduction),
      lateDeduction: Number(row.late_deduction),
      pph21Deduction: Number(row.pph21_deduction),
    },
    finalizedAt: row.finalized_at,
    paidAt: row.paid_at,
  };
}

export function payslipsRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const user = req.user!;
    const where: string[] = [`p.status IN ('final','paid')`];
    const params: unknown[] = [];

    if (user.role === 'karyawan') {
      if (!user.employeeId) {
        res.json({ items: [] });
        return;
      }
      where.push('i.employee_id = ?');
      params.push(user.employeeId);
    }

    const { month, year, search } = req.query;
    if (month) {
      where.push('p.period_month = ?');
      params.push(Number(month));
    }
    if (year) {
      where.push('p.period_year = ?');
      params.push(Number(year));
    }
    if (typeof search === 'string' && search.trim() && user.role !== 'karyawan') {
      where.push('(i.employee_name LIKE ? OR i.employee_code LIKE ? OR i.slip_number LIKE ?)');
      const q = `%${search.trim()}%`;
      params.push(q, q, q);
    }

    const rows = await query<PayslipItemRow>(
      `${PAYSLIP_SELECT} WHERE ${where.join(' AND ')} ORDER BY p.period_year DESC, p.period_month DESC, i.employee_name ASC`,
      params,
    );

    const periods = await query<RowDataPacket>(
      `SELECT DISTINCT p.period_month, p.period_year FROM payrolls p WHERE p.status IN ('final','paid') ORDER BY p.period_year DESC, p.period_month DESC`,
    );

    if (user.role === 'karyawan') {
      res.json({
        items: rows.map((r) => ({
          id: r.id,
          slipNumber: r.slip_number,
          employeeId: r.employee_id,
          periodLabel: periodLabel(r.period_month, r.period_year),
          periodMonth: r.period_month,
          periodYear: r.period_year,
          netSalary: Number(r.net_salary),
          grossSalary: Number(r.gross_salary),
          totalDeductions: Number(r.total_deductions),
          netFormatted: formatRupiah(r.net_salary),
          grossFormatted: formatRupiah(r.gross_salary),
          payrollStatus: r.payroll_status,
        })),
        periods: [],
      });
      return;
    }

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        slipNumber: r.slip_number,
        payrollId: r.payroll_id,
        employeeId: r.employee_id,
        employeeCode: r.employee_code,
        employeeName: r.employee_name,
        positionName: r.position_name,
        departmentName: r.department_name,
        periodMonth: r.period_month,
        periodYear: r.period_year,
        periodLabel: periodLabel(r.period_month, r.period_year),
        payrollStatus: r.payroll_status,
        grossSalary: Number(r.gross_salary),
        totalDeductions: Number(r.total_deductions),
        netSalary: Number(r.net_salary),
        grossFormatted: formatRupiah(r.gross_salary),
        netFormatted: formatRupiah(r.net_salary),
      })),
      periods: periods.map((p) => ({
        month: p.period_month,
        year: p.period_year,
        label: periodLabel(p.period_month, p.period_year),
      })),
    });
  });

  router.get('/:id', async (req, res) => {
    const id = parseId(req.params.id);
    res.json(await loadPayslip(id, req.user!));
  });

  router.get('/:id/pdf', async (req, res) => {
    const id = parseId(req.params.id);
    const user = req.user!;
    const [detail, settings] = await Promise.all([loadPayslip(id, user), getSettings()]);
    const download = req.query.download === '1';

    const filename = `slip-gaji-${detail.employee.code}-${detail.periodYear}-${String(detail.periodMonth).padStart(2, '0')}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`);

    const doc = buildPayslipPdf(detail, settings);
    doc.pipe(res);
    doc.end();
  });

  return router;
}

export { formatDateID, monthName };
