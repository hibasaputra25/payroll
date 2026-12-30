import { execute, query, queryOne, withTransaction, type PoolConnection, type RowDataPacket } from '../db.js';
import { badRequest, conflict, notFound } from '../http.js';
import { getSettings, type AppSettings } from './settings.js';
import { getHolidayDates } from './holidays.js';
import { calculateAlphaDeduction, calculateComponent, calculateLateDeduction, calculateOvertimePay, type OvertimeDay } from './attendanceRules.js';
import { calculatePph21 } from './pph21.js';
import {
  daysBetweenInclusive,
  isWeekend,
  monthBounds,
  nowDateTime,
  parseDateOnly,
  periodLabel,
  toDateString,
  todayString,
} from '../utils/date.js';

export interface PayrollRow extends RowDataPacket {
  id: number;
  period_month: number;
  period_year: number;
  status: 'draft' | 'final' | 'paid';
  notes: string;
  created_by: number | null;
  finalized_by: number | null;
  paid_by: number | null;
  finalized_at: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PayrollItemRow extends RowDataPacket {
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
  created_at: string;
}

export interface PayrollDetailLine {
  category: string;
  label: string;
  amount: number;
  sortOrder: number;
}

export interface PayrollTotals {
  employeeCount: number;
  baseSalaryTotal: number;
  allowanceTotal: number;
  bonusTotal: number;
  overtimeTotal: number;
  grossTotal: number;
  alphaDeductionTotal: number;
  lateDeductionTotal: number;
  fixedDeductionTotal: number;
  pph21Total: number;
  deductionTotal: number;
  netTotal: number;
}

// =====================================================================
// Perhitungan satu karyawan
// =====================================================================

interface CalcEmployee {
  id: number;
  employee_code: string;
  full_name: string;
  position_name: string;
  department_name: string;
  base_salary: number;
  ptkp_status: string;
  join_date: string;
}

interface CalcAttendance {
  status: string;
  late_minutes: number;
  overtime_minutes: number;
  date: string;
}

interface CalcComponent {
  name: string;
  type: 'tunjangan' | 'potongan';
  calc_method: 'nominal' | 'persentase';
  amount: number;
}

interface CalcComponentInput {
  name: string;
  type: 'tunjangan' | 'potongan';
  calcMethod: 'nominal' | 'persentase';
  amount: number;
}

interface CalcBonus {
  description: string;
  amount: number;
}

/**
 * Prorata gaji pokok berdasarkan tanggal masuk (join_date) vs rentang periode.
 *
 *   prorata = gaji pokok x (hari kerja sejak join_date s.d. akhir periode) / pembagi
 *
 * Pembagi = pengaturan "Hari Kerja per Bulan" (default 22). Bila hari kerja sejak
 * join_date sudah mencapai/melampaui pembagi, gaji pokok dibayar penuh.
 * Karyawan yang sudah bergabung sebelum periode dimulai → 100% (tanpa prorata).
 */
export function calculateProratedBaseSalary(args: {
  baseSalary: number;
  joinDate: string;
  periodStart: string;
  periodEnd: string;
  workingDaysPerMonth: number;
  /** Tanggal hari libur (libur nasional / cuti bersama) — dikeluarkan dari hari kerja efektif */
  holidays?: Set<string>;
}): {
  amount: number;
  workingDaysFull: number;
  workingDaysFromJoin: number;
  divisor: number;
  prorated: boolean;
} {
  const { baseSalary, joinDate, periodStart, periodEnd } = args;
  const holidays = args.holidays ?? new Set<string>();
  const divisor = Math.max(1, Math.round(args.workingDaysPerMonth));
  const isWorkday = (d: string) => !isWeekend(d) && !holidays.has(d);
  const fullDays = daysBetweenInclusive(periodStart, periodEnd).filter(isWorkday).length;
  if (fullDays <= 0) {
    return { amount: baseSalary, workingDaysFull: 0, workingDaysFromJoin: 0, divisor, prorated: false };
  }

  // Sudah aktif sebelum periode dimulai → gaji penuh
  if (joinDate <= periodStart) {
    return { amount: baseSalary, workingDaysFull: fullDays, workingDaysFromJoin: fullDays, divisor, prorated: false };
  }
  // Masuk setelah periode berakhir → tidak berhak
  if (joinDate > periodEnd) {
    return { amount: 0, workingDaysFull: fullDays, workingDaysFromJoin: 0, divisor, prorated: true };
  }
  const fromJoin = daysBetweenInclusive(joinDate, periodEnd).filter(isWorkday).length;
  // Hari kerja sejak join sudah menutupi pembagi penuh → gaji penuh
  if (fromJoin >= divisor) {
    return { amount: baseSalary, workingDaysFull: fullDays, workingDaysFromJoin: fromJoin, divisor, prorated: false };
  }
  return {
    amount: Math.round((baseSalary * fromJoin) / divisor),
    workingDaysFull: fullDays,
    workingDaysFromJoin: fromJoin,
    divisor,
    prorated: true,
  };
}

/**
 * Daftar tanggal (YYYY-MM-DD) hari kerja yang sudah terlewat dan belum punya
 * catatan absensi — dipakai untuk auto-alpha.
 *
 * Aturan:
 *  - hanya Senin–Jumat,
 *  - bukan hari libur nasional / cuti bersama,
 *  - hanya tanggal yang sudah lewat dari hari ini (<= kemarin),
 *  - mulai dari join_date (kalau join mid-periode),
 *  - tanggal yang sudah ada catatan absensi tidak dihitung.
 */
export function findUnrecordedWorkdays(args: {
  periodStart: string;
  periodEnd: string;
  joinDate: string;
  recordedDates: Set<string>;
  today?: string;
  /** Tanggal hari libur (libur nasional / cuti bersama) — tidak dihitung alpha */
  holidays?: Set<string>;
}): string[] {
  const { periodStart, periodEnd, joinDate, recordedDates } = args;
  const holidays = args.holidays ?? new Set<string>();
  const today = args.today ?? todayString();
  const from = joinDate > periodStart ? joinDate : periodStart;
  if (from > periodEnd) return [];

  // Hanya hari yang benar-benar sudah terlewat: <= kemarin
  const yesterdayDate = parseDateOnly(today);
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = toDateString(yesterdayDate);

  const until = periodEnd < yesterday ? periodEnd : yesterday;
  if (from > until) return [];

  return daysBetweenInclusive(from, until).filter(
    (date) => !isWeekend(date) && !holidays.has(date) && !recordedDates.has(date),
  );
}

export interface CalculatedItem {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  positionName: string;
  departmentName: string;
  baseSalary: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  paidLeaveDays: number;
  overtimeMinutes: number;
  fixedAllowanceTotal: number;
  bonusTotal: number;
  overtimePay: number;
  grossSalary: number;
  alphaDeduction: number;
  lateDeduction: number;
  fixedDeductionTotal: number;
  pph21Deduction: number;
  totalDeductions: number;
  netSalary: number;
  details: PayrollDetailLine[];
  /** Gaji pokok sebelum prorata (untuk ditampilkan) */
  fullBaseSalary: number;
  /** Jumlah hari kerja penuh pada periode (Senin–Jumat) */
  workingDaysFull: number;
  /** Jumlah hari kerja sejak join_date s.d. akhir periode */
  workingDaysFromJoin: number;
  /** true bila gaji pokok diprorata karena join_date di tengah periode */
  prorated: boolean;
  /** Jumlah hari alpha yang dihitung otomatis (tidak ada catatan absensi) */
  autoAlphaDays: number;
}

/**
 * Hitung komponen gaji untuk satu karyawan dalam satu periode.
 * Fungsi ini murni (tidak menyentuh database) sehingga mudah diuji.
 */
export function calculateEmployeePayroll(args: {
  employee: CalcEmployee;
  attendance: CalcAttendance[];
  components: CalcComponentInput[];
  bonuses: CalcBonus[];
  settings: AppSettings;
  /** Rentang periode (YYYY-MM-DD). Wajib untuk prorata gaji pokok. */
  periodStart?: string;
  periodEnd?: string;
  /** Tanggal hari ini (YYYY-MM-DD) — dipakai untuk auto-alpha. Default: hari ini. */
  today?: string;
  /**
   * Bila true, hari kerja yang sudah terlewat dan belum punya catatan absensi
   * dihitung sebagai alpha (auto-alpha).
   */
  autoAlpha?: boolean;
  /** Tanggal hari libur (libur nasional / cuti bersama) — dikeluarkan dari hari kerja */
  holidays?: Set<string>;
}): CalculatedItem {
  const { employee, attendance, components, bonuses, settings } = args;
  const periodStart = args.periodStart;
  const periodEnd = args.periodEnd;
  const autoAlpha = args.autoAlpha ?? false;
  const holidays = args.holidays ?? new Set<string>();

  // ---- Auto-alpha: hari kerja terlewat tanpa catatan absensi ----
  const recordedDates = new Set(attendance.map((a) => a.date));
  let autoAlphaDays = 0;
  const effectiveAttendance = [...attendance];
  if (autoAlpha && periodStart && periodEnd) {
    const missing = findUnrecordedWorkdays({
      periodStart,
      periodEnd,
      joinDate: employee.join_date,
      recordedDates,
      today: args.today,
      holidays,
    });
    autoAlphaDays = missing.length;
    for (const date of missing) {
      effectiveAttendance.push({ status: 'alpha', late_minutes: 0, overtime_minutes: 0, date });
    }
  }

  // ---- Prorata gaji pokok berdasarkan join_date ----
  const fullBaseSalary = Math.round(Number(employee.base_salary));
  const prorata = periodStart && periodEnd
    ? calculateProratedBaseSalary({
        baseSalary: fullBaseSalary,
        joinDate: employee.join_date,
        periodStart,
        periodEnd,
        workingDaysPerMonth: settings.workingDaysPerMonth,
        holidays,
      })
    : { amount: fullBaseSalary, workingDaysFull: 0, workingDaysFromJoin: 0, divisor: settings.workingDaysPerMonth, prorated: false };
  const baseSalary = prorata.amount;

  // Rekap absensi
  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let paidLeaveDays = 0;
  const overtimeDays: OvertimeDay[] = [];
  for (const a of effectiveAttendance) {
    const onHoliday = holidays.has(String(a.date).slice(0, 10));
    if (a.status === 'hadir' || a.status === 'terlambat') {
      presentDays += 1;
      // Terlambat pada hari libur tidak dikenakan denda
      if (a.status === 'terlambat' && !onHoliday) lateDays += 1;
      if (Number(a.overtime_minutes) > 0) overtimeDays.push({ minutes: Number(a.overtime_minutes) });
    } else if (a.status === 'alpha') {
      // Catatan alpha pada hari libur diabaikan
      if (!onHoliday) absentDays += 1;
    } else if (a.status === 'izin' || a.status === 'sakit' || a.status === 'cuti') {
      paidLeaveDays += 1;
    }
  }

  // Upah lembur memakai gaji pokok penuh (bukan hasil prorata)
  const overtime = calculateOvertimePay(fullBaseSalary, overtimeDays, settings);

  const details: PayrollDetailLine[] = [];
  let order = 0;
  if (prorata.prorated) {
    details.push({
      category: 'gaji_pokok',
      label: `Gaji Pokok (prorata ${prorata.workingDaysFromJoin}/${prorata.divisor} hari kerja)`,
      amount: baseSalary,
      sortOrder: order++,
    });
  } else {
    details.push({ category: 'gaji_pokok', label: 'Gaji Pokok', amount: baseSalary, sortOrder: order++ });
  }

  // Informasi hari kerja efektif (Senin–Jumat dikurangi hari libur nasional / cuti bersama)
  if (holidays.size > 0 && periodStart && periodEnd) {
    const first = [...holidays].find((d) => d >= periodStart && d <= periodEnd);
    if (first) {
      details.push({
        category: 'info',
        label: 'Hari kerja efektif dikurangi hari libur nasional / cuti bersama',
        amount: 0,
        sortOrder: order++,
      });
    }
  }

  let fixedAllowanceTotal = 0;
  let fixedDeductionTotal = 0;
  const allowances: { name: string; amount: number }[] = [];
  const deductions: { name: string; amount: number }[] = [];

  for (const comp of components) {
    const calc = calculateComponent(baseSalary, comp);
    if (calc.amount <= 0) continue;
    if (comp.type === 'tunjangan') {
      fixedAllowanceTotal += calc.amount;
      allowances.push({ name: comp.name, amount: calc.amount });
    } else {
      fixedDeductionTotal += calc.amount;
      deductions.push({ name: comp.name, amount: calc.amount });
    }
  }

  // Urutan detail pendapatan: gaji pokok, tunjangan, lembur, bonus
  for (const a of allowances) details.push({ category: 'tunjangan', label: a.name, amount: a.amount, sortOrder: order++ });

  let bonusTotal = 0;
  for (const b of bonuses) {
    const amount = Math.round(Number(b.amount));
    if (amount <= 0) continue;
    bonusTotal += amount;
    details.push({ category: 'bonus', label: `Bonus – ${b.description}`, amount, sortOrder: order++ });
  }

  if (overtime.pay > 0) {
    details.push({
      category: 'lembur',
      label: `Lembur (${Math.floor(overtime.totalMinutes / 60)} jam ${overtime.totalMinutes % 60} menit)`,
      amount: overtime.pay,
      sortOrder: order++,
    });
  }

  const grossSalary = baseSalary + fixedAllowanceTotal + bonusTotal + overtime.pay;

  // Potongan
  for (const d of deductions) details.push({ category: 'potongan', label: d.name, amount: -d.amount, sortOrder: order++ });

  // Potongan alpha memakai gaji pokok penuh (1 hari alpha = gaji pokok / pembagi alpha)
  const alphaDeduction = calculateAlphaDeduction(fullBaseSalary, absentDays, settings);
  if (alphaDeduction > 0) {
    const autoPart = autoAlphaDays > 0 ? `, ${autoAlphaDays} otomatis` : '';
    details.push({
      category: 'alpha',
      label: `Potongan Alpha (${absentDays} hari${autoPart})`,
      amount: -alphaDeduction,
      sortOrder: order++,
    });
  }

  const lateDeduction = calculateLateDeduction(lateDays, settings);
  if (lateDeduction > 0) {
    details.push({ category: 'terlambat', label: `Denda Keterlambatan (${lateDays} hari)`, amount: -lateDeduction, sortOrder: order++ });
  }

  // PPh 21: iuran karyawan (potongan komponen) menjadi pengurang penghasilan bruto
  const pph = calculatePph21({
    grossMonthly: grossSalary,
    employeeInsuranceMonthly: fixedDeductionTotal,
    ptkpCode: employee.ptkp_status,
    settings,
  });
  const pph21Deduction = pph.taxMonthly;
  if (pph21Deduction > 0) {
    details.push({ category: 'pph21', label: 'PPh 21', amount: -pph21Deduction, sortOrder: order++ });
  }

  const totalDeductions = fixedDeductionTotal + alphaDeduction + lateDeduction + pph21Deduction;
  const netSalary = grossSalary - totalDeductions;

  return {
    employeeId: employee.id,
    employeeCode: employee.employee_code,
    employeeName: employee.full_name,
    positionName: employee.position_name,
    departmentName: employee.department_name,
    baseSalary,
    presentDays,
    lateDays,
    absentDays,
    paidLeaveDays,
    overtimeMinutes: overtime.totalMinutes,
    fixedAllowanceTotal,
    bonusTotal,
    overtimePay: overtime.pay,
    grossSalary,
    alphaDeduction,
    lateDeduction,
    fixedDeductionTotal,
    pph21Deduction,
    totalDeductions,
    netSalary,
    details,
    fullBaseSalary,
    workingDaysFull: prorata.workingDaysFull,
    workingDaysFromJoin: prorata.workingDaysFromJoin,
    prorated: prorata.prorated,
    autoAlphaDays,
  };
}

// =====================================================================
// Akses database
// =====================================================================

export async function getPayrollById(id: number): Promise<PayrollRow> {
  const row = await queryOne<PayrollRow>('SELECT * FROM payrolls WHERE id = ?', [id]);
  if (!row) throw notFound('Periode penggajian tidak ditemukan');
  return row;
}

export async function getPayrollByPeriod(month: number, year: number): Promise<PayrollRow | null> {
  return queryOne<PayrollRow>('SELECT * FROM payrolls WHERE period_month = ? AND period_year = ?', [month, year]);
}

export function calculateTotals(items: PayrollItemRow[]): PayrollTotals {
  const t: PayrollTotals = {
    employeeCount: items.length,
    baseSalaryTotal: 0,
    allowanceTotal: 0,
    bonusTotal: 0,
    overtimeTotal: 0,
    grossTotal: 0,
    alphaDeductionTotal: 0,
    lateDeductionTotal: 0,
    fixedDeductionTotal: 0,
    pph21Total: 0,
    deductionTotal: 0,
    netTotal: 0,
  };
  for (const i of items) {
    t.baseSalaryTotal += Number(i.base_salary);
    t.allowanceTotal += Number(i.fixed_allowance_total);
    t.bonusTotal += Number(i.bonus_total);
    t.overtimeTotal += Number(i.overtime_pay);
    t.grossTotal += Number(i.gross_salary);
    t.alphaDeductionTotal += Number(i.alpha_deduction);
    t.lateDeductionTotal += Number(i.late_deduction);
    t.fixedDeductionTotal += Number(i.fixed_deduction_total);
    t.pph21Total += Number(i.pph21_deduction);
    t.deductionTotal += Number(i.total_deductions);
    t.netTotal += Number(i.net_salary);
  }
  return t;
}

/**
 * Hitung ulang seluruh item pada payroll berstatus draft.
 * Snapshot data karyawan & komponen diambil ulang (hanya karyawan aktif yang join_date <= akhir periode).
 */
export async function recalculatePayroll(payrollId: number): Promise<void> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'draft') throw conflict('Penggajian yang sudah final tidak dapat dihitung ulang');

  const settings = await getSettings();
  const { start, end } = monthBounds(payroll.period_year, payroll.period_month);

  const employees = await query<RowDataPacket & CalcEmployee>(
    `SELECT e.id, e.employee_code, e.full_name, p.name AS position_name, d.name AS department_name,
            p.base_salary, e.ptkp_status, e.join_date
     FROM employees e
     JOIN departments d ON d.id = e.department_id
     JOIN positions p ON p.id = e.position_id
     WHERE e.status = 'aktif' AND e.join_date <= ?
     ORDER BY e.employee_code ASC`,
    [end],
  );

  const attendanceRows = await query<RowDataPacket>(
    `SELECT employee_id, status, late_minutes, overtime_minutes, date
     FROM attendance WHERE date BETWEEN ? AND ?`,
    [start, end],
  );
  const attendanceByEmp = new Map<number, CalcAttendance[]>();
  for (const a of attendanceRows) {
    const list = attendanceByEmp.get(a.employee_id) ?? [];
    list.push({
      status: a.status,
      late_minutes: Number(a.late_minutes),
      overtime_minutes: Number(a.overtime_minutes),
      date: a.date,
    });
    attendanceByEmp.set(a.employee_id, list);
  }

  const componentRows = await query<RowDataPacket>(
    `SELECT ec.employee_id, c.name, c.type, c.calc_method, c.amount
     FROM employee_components ec JOIN components c ON c.id = ec.component_id
     WHERE c.is_active = 1`,
  );
  const compsByEmp = new Map<number, CalcComponentInput[]>();
  for (const c of componentRows) {
    const list = compsByEmp.get(c.employee_id) ?? [];
    list.push({
      name: c.name,
      type: c.type,
      calcMethod: c.calc_method,
      amount: Number(c.amount),
    });
    compsByEmp.set(c.employee_id, list);
  }

  const bonusRows = await query<RowDataPacket>(
    'SELECT employee_id, description, amount FROM payroll_bonuses WHERE payroll_id = ? ORDER BY id ASC',
    [payrollId],
  );
  const bonusByEmp = new Map<number, CalcBonus[]>();
  for (const b of bonusRows) {
    const list = bonusByEmp.get(b.employee_id) ?? [];
    list.push({ description: b.description, amount: Number(b.amount) });
    bonusByEmp.set(b.employee_id, list);
  }

  const today = todayString();
  const holidays = await getHolidayDates(start, end);

  await withTransaction(async (conn) => {
    // Hapus item lama beserta detailnya (cascade) lalu buat ulang
    await execute('DELETE FROM payroll_items WHERE payroll_id = ?', [payrollId], conn);

    for (const emp of employees) {
      const calc = calculateEmployeePayroll({
        employee: emp,
        attendance: attendanceByEmp.get(emp.id) ?? [],
        components: compsByEmp.get(emp.id) ?? [],
        bonuses: bonusByEmp.get(emp.id) ?? [],
        settings,
        periodStart: start,
        periodEnd: end,
        today,
        autoAlpha: true,
        holidays,
      });

      const res = await execute(
        `INSERT INTO payroll_items
          (payroll_id, employee_id, employee_code, employee_name, position_name, department_name, base_salary,
           present_days, late_days, absent_days, paid_leave_days, overtime_minutes,
           fixed_allowance_total, bonus_total, overtime_pay, gross_salary,
           alpha_deduction, late_deduction, fixed_deduction_total, pph21_deduction, total_deductions, net_salary)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          payrollId,
          calc.employeeId,
          calc.employeeCode,
          calc.employeeName,
          calc.positionName,
          calc.departmentName,
          calc.baseSalary,
          calc.presentDays,
          calc.lateDays,
          calc.absentDays,
          calc.paidLeaveDays,
          calc.overtimeMinutes,
          calc.fixedAllowanceTotal,
          calc.bonusTotal,
          calc.overtimePay,
          calc.grossSalary,
          calc.alphaDeduction,
          calc.lateDeduction,
          calc.fixedDeductionTotal,
          calc.pph21Deduction,
          calc.totalDeductions,
          calc.netSalary,
        ],
        conn,
      );

      for (const d of calc.details) {
        await execute(
          'INSERT INTO payroll_item_details (payroll_item_id, category, label, amount, sort_order) VALUES (?, ?, ?, ?, ?)',
          [res.insertId, d.category, d.label, d.amount, d.sortOrder],
          conn,
        );
      }
    }

    await execute('UPDATE payrolls SET updated_at = ? WHERE id = ?', [nowDateTime(), payrollId], conn);
  });
}

export interface PayrollListItem extends PayrollRow {
  totals: PayrollTotals;
  createdByName: string | null;
}

export async function listPayrolls(): Promise<PayrollListItem[]> {
  const payrolls = await query<PayrollRow & RowDataPacket>(
    `SELECT p.*, u.name AS created_by_name FROM payrolls p
     LEFT JOIN users u ON u.id = p.created_by
     ORDER BY p.period_year DESC, p.period_month DESC`,
  );
  const result: PayrollListItem[] = [];
  for (const p of payrolls) {
    const items = await query<PayrollItemRow>('SELECT * FROM payroll_items WHERE payroll_id = ?', [p.id]);
    result.push({ ...p, totals: calculateTotals(items), createdByName: (p as unknown as { created_by_name: string | null }).created_by_name });
  }
  return result;
}

export interface PayrollItemFull extends PayrollItemRow {
  details: { id: number; category: string; label: string; amount: number; sortOrder: number }[];
  bonuses: { id: number; description: string; amount: number }[];
}

export interface UnrecordedEmployee {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  count: number;
  dates: string[];
}

export interface UnrecordedAttendanceSummary {
  /** Tanggal hari ini (YYYY-MM-DD) saat ringkasan dihitung */
  today: string;
  /** Total hari kerja (karyawan × hari) yang terlewat tanpa catatan absensi */
  totalDays: number;
  /** Jumlah karyawan yang masih punya hari kerja belum tercatat */
  employeeCount: number;
  employees: UnrecordedEmployee[];
}

/**
 * Ringkasan hari kerja (Senin–Jumat) yang sudah terlewat dari hari ini tetapi
 * belum memiliki catatan absensi — akan dihitung otomatis sebagai alpha saat
 * penggajian draft dihitung ulang.
 */
export async function getUnrecordedAttendanceSummary(payroll: PayrollRow): Promise<UnrecordedAttendanceSummary> {
  const today = todayString();
  const empty: UnrecordedAttendanceSummary = { today, totalDays: 0, employeeCount: 0, employees: [] };
  if (payroll.status !== 'draft') return empty;

  const { start, end } = monthBounds(payroll.period_year, payroll.period_month);
  const employees = await query<RowDataPacket>(
    `SELECT id, employee_code, full_name, join_date
     FROM employees
     WHERE status = 'aktif' AND join_date <= ?
     ORDER BY employee_code ASC`,
    [end],
  );
  const attendanceRows = await query<RowDataPacket>(
    'SELECT employee_id, date FROM attendance WHERE date BETWEEN ? AND ?',
    [start, end],
  );
  const recordedByEmp = new Map<number, Set<string>>();
  for (const r of attendanceRows) {
    const set = recordedByEmp.get(r.employee_id) ?? new Set<string>();
    set.add(String(r.date).slice(0, 10));
    recordedByEmp.set(r.employee_id, set);
  }

  const holidays = await getHolidayDates(start, end);
  const list: UnrecordedEmployee[] = [];
  for (const e of employees) {
    const dates = findUnrecordedWorkdays({
      periodStart: start,
      periodEnd: end,
      joinDate: e.join_date,
      recordedDates: recordedByEmp.get(e.id) ?? new Set<string>(),
      today,
      holidays,
    });
    if (dates.length === 0) continue;
    list.push({
      employeeId: e.id,
      employeeCode: e.employee_code,
      employeeName: e.full_name,
      count: dates.length,
      dates,
    });
  }

  return {
    today,
    totalDays: list.reduce((sum, e) => sum + e.count, 0),
    employeeCount: list.length,
    employees: list,
  };
}

export async function getPayrollDetail(payrollId: number) {
  const payroll = await getPayrollById(payrollId);
  const items = await query<PayrollItemRow>(
    'SELECT * FROM payroll_items WHERE payroll_id = ? ORDER BY employee_name ASC',
    [payrollId],
  );
  const details = await query<RowDataPacket>(
    `SELECT d.* FROM payroll_item_details d JOIN payroll_items i ON i.id = d.payroll_item_id
     WHERE i.payroll_id = ? ORDER BY d.payroll_item_id ASC, d.sort_order ASC`,
    [payrollId],
  );
  const bonuses = await query<RowDataPacket>(
    'SELECT id, employee_id, description, amount, created_at FROM payroll_bonuses WHERE payroll_id = ? ORDER BY id ASC',
    [payrollId],
  );
  const detailByItem = new Map<number, PayrollItemFull['details']>();
  for (const d of details) {
    const list = detailByItem.get(d.payroll_item_id) ?? [];
    list.push({ id: d.id, category: d.category, label: d.label, amount: Number(d.amount), sortOrder: d.sort_order });
    detailByItem.set(d.payroll_item_id, list);
  }
  const bonusByEmp = new Map<number, PayrollItemFull['bonuses']>();
  for (const b of bonuses) {
    const list = bonusByEmp.get(b.employee_id) ?? [];
    list.push({ id: b.id, description: b.description, amount: Number(b.amount) });
    bonusByEmp.set(b.employee_id, list);
  }
  const fullItems: PayrollItemFull[] = items.map((i) => ({
    ...i,
    details: detailByItem.get(i.id) ?? [],
    bonuses: bonusByEmp.get(i.employee_id) ?? [],
  }));
  const unrecordedAttendance = await getUnrecordedAttendanceSummary(payroll);
  return {
    payroll: {
      ...payroll,
      periodLabel: periodLabel(payroll.period_month, payroll.period_year),
    },
    items: fullItems,
    totals: calculateTotals(items),
    unrecordedAttendance,
  };
}

export async function createPayroll(
  month: number,
  year: number,
  userId: number | null,
  notes = '',
): Promise<PayrollRow> {
  if (month < 1 || month > 12) throw badRequest('Bulan tidak valid');
  if (year < 2000 || year > 2100) throw badRequest('Tahun tidak valid');
  const existing = await getPayrollByPeriod(month, year);
  if (existing) throw conflict(`Periode ${periodLabel(month, year)} sudah memiliki data penggajian`);
  const result = await execute(
    'INSERT INTO payrolls (period_month, period_year, status, notes, created_by) VALUES (?, ?, ?, ?, ?)',
    [month, year, 'draft', notes, userId],
  );
  await recalculatePayroll(result.insertId);
  return getPayrollById(result.insertId);
}

export async function finalizePayroll(payrollId: number, userId: number | null): Promise<PayrollRow> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'draft') throw conflict('Penggajian ini sudah difinalisasi');
  const items = await query<PayrollItemRow>('SELECT * FROM payroll_items WHERE payroll_id = ?', [payrollId]);
  if (items.length === 0) throw badRequest('Tidak ada karyawan aktif yang dapat digaji pada periode ini');
  const prefix = `SLIP-${payroll.period_year}${String(payroll.period_month).padStart(2, '0')}`;
  await withTransaction(async (conn) => {
    for (const item of items) {
      await execute(
        'UPDATE payroll_items SET slip_number = ? WHERE id = ?',
        [`${prefix}-${String(item.id).padStart(4, '0')}`, item.id],
        conn,
      );
    }
    await execute(
      `UPDATE payrolls SET status = 'final', finalized_by = ?, finalized_at = ? WHERE id = ?`,
      [userId, nowDateTime(), payrollId],
      conn,
    );
  });
  return getPayrollById(payrollId);
}

export async function markPayrollPaid(payrollId: number, userId: number | null): Promise<PayrollRow> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'final') throw conflict('Hanya penggajian berstatus final yang dapat ditandai sudah dibayar');
  await execute(`UPDATE payrolls SET status = 'paid', paid_by = ?, paid_at = ? WHERE id = ?`, [
    userId,
    nowDateTime(),
    payrollId,
  ]);
  return getPayrollById(payrollId);
}

export async function deletePayroll(payrollId: number): Promise<void> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'draft') throw conflict('Hanya penggajian berstatus draft yang dapat dihapus');
  await execute('DELETE FROM payrolls WHERE id = ?', [payrollId]);
}

export async function addBonus(
  payrollId: number,
  employeeId: number,
  description: string,
  amount: number,
  userId: number | null,
): Promise<void> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'draft') throw conflict('Bonus hanya dapat ditambahkan pada penggajian berstatus draft');
  const item = await queryOne<RowDataPacket>(
    'SELECT id FROM payroll_items WHERE payroll_id = ? AND employee_id = ?',
    [payrollId, employeeId],
  );
  if (!item) throw badRequest('Karyawan tidak termasuk dalam periode penggajian ini');
  await execute(
    'INSERT INTO payroll_bonuses (payroll_id, employee_id, description, amount, created_by) VALUES (?, ?, ?, ?, ?)',
    [payrollId, employeeId, description, Math.round(amount), userId],
  );
  await recalculatePayroll(payrollId);
}

export async function deleteBonus(payrollId: number, bonusId: number): Promise<void> {
  const payroll = await getPayrollById(payrollId);
  if (payroll.status !== 'draft') throw conflict('Bonus hanya dapat dihapus pada penggajian berstatus draft');
  const bonus = await queryOne<RowDataPacket>(
    'SELECT id FROM payroll_bonuses WHERE id = ? AND payroll_id = ?',
    [bonusId, payrollId],
  );
  if (!bonus) throw notFound('Bonus tidak ditemukan');
  await execute('DELETE FROM payroll_bonuses WHERE id = ?', [bonusId]);
  await recalculatePayroll(payrollId);
}

export type { PoolConnection };
