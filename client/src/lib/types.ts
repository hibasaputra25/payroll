export type Role = 'admin' | 'hrd' | 'karyawan';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
  employeeId: number | null;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  employeeCount: number;
}

export interface Position {
  id: number;
  name: string;
  baseSalary: number;
  baseSalaryFormatted: string;
  description: string;
  isActive: boolean;
  employeeCount: number;
}

export interface Component {
  id: number;
  name: string;
  type: 'tunjangan' | 'potongan';
  calcMethod: 'nominal' | 'persentase';
  amount: number;
  amountDisplay: string;
  description: string;
  isActive: boolean;
  usageCount: number;
}

export interface Employee {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  gender: 'L' | 'P';
  birthDate: string | null;
  address: string;
  departmentId: number;
  departmentName: string;
  positionId: number;
  positionName: string;
  baseSalary: number;
  joinDate: string;
  status: 'aktif' | 'nonaktif';
  ptkpStatus: string;
  componentCount: number;
  hasUser: boolean;
}

export interface EmployeeDetail extends Employee {
  components: { id: number; name: string; type: 'tunjangan' | 'potongan'; calcMethod: 'nominal' | 'persentase'; amount: number; isActive: boolean }[];
  attendanceSummary: { present: number; late: number; alpha: number; leaveDays: number; overtimeMinutes: number };
  payrollHistory: {
    itemId: number; payrollId: number; periodMonth: number; periodYear: number; status: string;
    netSalary: number; grossSalary: number; totalDeductions: number; slipNumber: string | null;
  }[];
}

export interface AttendanceRecord {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  date: string;
  status: 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'cuti' | 'alpha';
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  overtimeMinutes: number;
  notes: string;
}

export interface AttendanceResponse {
  period: { month: number; year: number };
  records: AttendanceRecord[];
  summary: { present: number; late: number; alpha: number; leaveDays: number; overtimeMinutes: number; total: number };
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

export interface Payroll {
  id: number;
  period_month: number;
  period_year: number;
  periodLabel?: string;
  status: 'draft' | 'final' | 'paid';
  notes: string;
  created_by: number | null;
  created_at: string;
  finalized_at: string | null;
  paid_at: string | null;
  totals?: PayrollTotals;
  createdByName?: string | null;
}

export interface PayrollItemDetailLine {
  id: number;
  category: string;
  label: string;
  amount: number;
  sortOrder: number;
}

export interface PayrollItem {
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
  details: PayrollItemDetailLine[];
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
  today: string;
  totalDays: number;
  employeeCount: number;
  employees: UnrecordedEmployee[];
}

export interface PayrollDetailResponse {
  payroll: Payroll;
  items: PayrollItem[];
  totals: PayrollTotals;
  unrecordedAttendance: UnrecordedAttendanceSummary;
}

export interface PayrollProgressRow {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  joinDate: string;
  prorated: boolean;
  workingDays: number;
  recordedDays: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  paidLeaveDays: number;
  unrecordedDays: number;
  overtimeMinutes: number;
  baseSalary: number;
  baseSalaryFull: number;
  allowanceTotal: number;
  gross: number;
  overtimePay: number;
  alphaDeduction: number;
  lateDeduction: number;
  deductionTotal: number;
  net: number;
}

export interface PayrollProgressTotals {
  employeeCount: number;
  baseSalaryTotal: number;
  allowanceTotal: number;
  overtimeTotal: number;
  grossTotal: number;
  deductionTotal: number;
  netTotal: number;
}

export interface PayrollProgressReport {
  period: { month: number; year: number; label: string };
  range: { start: string; end: string; startLabel: string; endLabel: string; workingDays: number };
  today: string;
  items: PayrollProgressRow[];
  totals: PayrollProgressTotals;
}

export type HolidayType = 'libur_nasional' | 'cuti_bersama';

export interface Holiday {
  id: number;
  date: string;
  name: string;
  type: HolidayType;
  notes: string;
}

export interface CalendarRecord {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  status: 'hadir' | 'terlambat' | 'izin' | 'sakit' | 'cuti' | 'alpha';
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  overtimeMinutes: number;
  notes: string;
}

export interface CalendarDay {
  date: string;
  day: number;
  weekdayIndex: number;
  isWeekend: boolean;
  holiday: { id: number; name: string; type: HolidayType } | null;
  counts: { hadir: number; terlambat: number; izin: number; sakit: number; cuti: number; alpha: number; total: number };
  records: CalendarRecord[];
}

export interface CalendarResponse {
  period: { month: number; year: number; label: string };
  today: string;
  days: CalendarDay[];
  holidays: Holiday[];
}

export interface PayslipListResponse {
  items: {
    id: number;
    slipNumber: string | null;
    employeeId?: number;
    employeeCode?: string;
    employeeName?: string;
    positionName?: string;
    departmentName?: string;
    periodLabel: string;
    periodMonth?: number;
    periodYear?: number;
    payrollStatus: 'final' | 'paid';
    grossSalary?: number;
    totalDeductions?: number;
    netSalary: number;
    netFormatted: string;
  }[];
  periods: { month: number; year: number; label: string }[];
}

export interface PayslipDetail {
  id: number;
  slipNumber: string | null;
  payrollId: number;
  payrollStatus: 'final' | 'paid';
  periodMonth: number;
  periodYear: number;
  periodLabel: string;
  employee: { id: number; code: string; name: string; email: string; positionName: string; departmentName: string; joinDate: string; ptkpStatus: string };
  attendance: { presentDays: number; lateDays: number; absentDays: number; paidLeaveDays: number; overtimeMinutes: number };
  earnings: { label: string; amount: number }[];
  deductions: { label: string; amount: number }[];
  summary: { grossSalary: number; totalDeductions: number; netSalary: number };
  breakdown: { fixedAllowanceTotal: number; bonusTotal: number; overtimePay: number; fixedDeductionTotal: number; alphaDeduction: number; lateDeduction: number; pph21Deduction: number };
  finalizedAt: string | null;
  paidAt: string | null;
}

export interface LeaveRequest {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  leaveType: 'cuti' | 'izin' | 'sakit';
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewedBy: number | null;
  reviewerName: string | null;
  reviewedAt: string | null;
  reviewNotes: string;
  createdAt: string;
}

export interface AppSettings {
  workStartTime: string;
  workEndTime: string;
  lateToleranceMinutes: number;
  workingDaysPerMonth: number;
  overtimeDivisor: number;
  overtimeMultiplier1: number;
  overtimeMultiplier2: number;
  overtimeFirstHourMinutes: number;
  lateDeductionPerDay: number;
  alphaDeductionPerDay: number;
  annualLeaveQuota: number;
  pphBiayaJabatanPercent: number;
  pphBiayaJabatanMaxAnnual: number;
  pphTariffBrackets: number[];
  pphRates: number[];
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyLogoText: string;
  signerName: string;
  signerTitle: string;
}

export interface SettingMeta {
  key: keyof AppSettings;
  dbKey: string;
  label: string;
  group: 'absensi' | 'lembur' | 'potongan' | 'cuti' | 'pph21' | 'perusahaan';
  unit: 'text' | 'time' | 'number' | 'money' | 'percent' | 'json';
  hint: string;
}

export interface SettingHistoryItem {
  id: number;
  key: string;
  label: string;
  oldDisplay: string;
  newDisplay: string;
  changedBy: string;
  changedAt: string;
}

export interface AuditLog {
  id: number;
  userId: number | null;
  userName: string;
  userRole: string;
  action: string;
  entity: string;
  entityId: string;
  description: string;
  ipAddress: string;
  createdAt: string;
}

export interface ManagedUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  employeeId: number | null;
  employeeName: string | null;
  employeeCode: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminDashboard {
  role: string;
  generatedAt: string;
  employeeCount: number;
  activeEmployeeCount: number;
  departmentCount: number;
  positionCount: number;
  attendanceToday: {
    date: string; isWeekend: boolean; activeEmployees: number; present: number; late: number;
    alpha: number; leaveDays: number; notRecorded: number; rate: number;
  };
  currentPayroll: { id: number; periodLabel: string; status: string; employeeCount: number; netTotal: number; netFormatted: string } | null;
  latestPayroll: { id: number; periodLabel: string; status: string; employeeCount: number; netTotal: number; netFormatted: string } | null;
  payrollTrend: { label: string; month: number; year: number; periodLabel: string; status: string | null; netTotal: number; grossTotal: number }[];
  departmentDistribution: { name: string; total: number; active: number }[];
  monthAttendance: { present: number; late: number; leave: number; alpha: number };
  recentPayrolls: { id: number; periodLabel: string; status: string; employeeCount: number; netTotal: number; netFormatted: string }[];
  pendingLeaveCount: number;
  pendingLeaves: { id: number; employeeName: string; departmentName: string; leaveType: string; startDate: string; endDate: string; days: number }[];
}

export interface EmployeeDashboard {
  role: 'karyawan';
  linked: boolean;
  generatedAt?: string;
  profile?: {
    id: number; employeeCode: string; fullName: string; positionName: string; departmentName: string;
    joinDate: string; status: string; ptkpStatus: string;
  };
  today?: string;
  monthAttendance?: { present: number; onTime: number; late: number; leave: number; alpha: number; overtimeMinutes: number };
  leaveBalance?: { year: number; quota: number; used: number; remaining: number };
  latestPayslip?: {
    id: number; slipNumber: string | null; periodLabel: string; periodMonth: number; periodYear: number;
    status: string; grossSalary: number; totalDeductions: number; netSalary: number; netFormatted: string;
  } | null;
  salaryTrend?: { label: string; periodLabel: string; netSalary: number }[];
  recentAttendance?: { date: string; status: string; checkIn: string | null; checkOut: string | null; lateMinutes: number; overtimeMinutes: number }[];
  pendingLeaveCount?: number;
}

export interface ReportResponse {
  available: boolean;
  reason?: 'no_payroll' | 'draft';
  payroll: { id: number; status: string; finalizedAt?: string | null; paidAt?: string | null } | null;
  periodMonth: number;
  periodYear: number;
  periodLabel: string;
  totals?: PayrollTotals;
  formatted?: { grossTotal: string; deductionTotal: string; netTotal: string };
  byDepartment?: {
    department: string; employeeCount: number; baseSalary: number; allowance: number; bonus: number;
    overtime: number; gross: number; deductions: number; net: number;
  }[];
  items?: {
    itemId: number; employeeId: number; employeeCode: string; employeeName: string; positionName: string; departmentName: string;
    presentDays: number; lateDays: number; absentDays: number; baseSalary: number; allowance: number; bonus: number;
    overtime: number; gross: number; alphaDeduction: number; lateDeduction: number; fixedDeduction: number;
    pph21: number; totalDeductions: number; netSalary: number; slipNumber: string | null;
  }[];
}
