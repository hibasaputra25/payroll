import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAlphaDeduction,
  calculateComponent,
  calculateLateDeduction,
  calculateOvertimePay,
  deriveAttendance,
} from '../server/services/attendanceRules.js';
import { calculatePph21 } from '../server/services/pph21.js';
import { DEFAULT_SETTINGS, type AppSettings } from '../server/services/settings.js';
import {
  calculateEmployeePayroll,
  calculateProratedBaseSalary,
  findUnrecordedWorkdays,
} from '../server/services/payrollService.js';
import { calculatePeriodProgress } from '../server/services/payrollProgress.js';

const S: AppSettings = { ...DEFAULT_SETTINGS };

test('deriveAttendance: hadir tepat waktu tidak terlambat', () => {
  const r = deriveAttendance({ checkIn: '07:50', checkOut: '17:10', isPresent: true }, S);
  assert.equal(r.status, 'hadir');
  assert.equal(r.lateMinutes, 0);
  assert.equal(r.overtimeMinutes, 10);
});

test('deriveAttendance: terlambat dengan toleransi', () => {
  const s = { ...S, lateToleranceMinutes: 10 };
  assert.equal(deriveAttendance({ checkIn: '08:10', checkOut: '17:00', isPresent: true }, s).lateMinutes, 0);
  assert.equal(deriveAttendance({ checkIn: '08:10', checkOut: '17:00', isPresent: true }, s).status, 'hadir');
  const late = deriveAttendance({ checkIn: '08:25', checkOut: '17:00', isPresent: true }, s);
  assert.equal(late.status, 'terlambat');
  assert.equal(late.lateMinutes, 15);
});

test('deriveAttendance: lembur dihitung dari jam pulang > jam kerja', () => {
  const r = deriveAttendance({ checkIn: '08:00', checkOut: '19:30', isPresent: true }, S);
  assert.equal(r.overtimeMinutes, 150);
});

test('calculateOvertimePay: jam pertama x1.5, berikutnya x2', () => {
  const base = 8_650_000;
  const hourly = base / 173;
  // 90 menit â†’ 60 x 1.5 + 30 x 2
  const r = calculateOvertimePay(base, [{ minutes: 90 }], S);
  const expected = Math.round((60 / 60) * hourly * 1.5 + (30 / 60) * hourly * 2);
  assert.equal(r.pay, expected);
  assert.equal(r.totalMinutes, 90);
});

test('calculateComponent: nominal dan persentase gaji pokok', () => {
  assert.deepEqual(calculateComponent(6_000_000, { name: 'Transport', type: 'tunjangan', calcMethod: 'nominal', amount: 600000 }), {
    name: 'Transport',
    type: 'tunjangan',
    amount: 600000,
  });
  assert.equal(
    calculateComponent(6_000_000, { name: 'BPJS', type: 'potongan', calcMethod: 'persentase', amount: 1 }).amount,
    60000,
  );
});

test('calculateAlphaDeduction & calculateLateDeduction', () => {
  assert.equal(calculateAlphaDeduction(8_800_000, 2, S), Math.round((8_800_000 / 22) * 2));
  assert.equal(calculateAlphaDeduction(8_800_000, 0, S), 0);
  assert.equal(calculateLateDeduction(3, S), 30000);
});

test('PPh 21: PTKP TK/0, gaji 6 juta + tunjangan â†’ pajak masuk akal', () => {
  // Bruto 7.750.000, PTKP 54jt â†’ neto setahun 93jt - biaya jabatan 4.65jt = 88.35jt â†’ PKP 34jt â†’ 5% = 1.7jt / 12
  const r = calculatePph21({ grossMonthly: 7_750_000, employeeInsuranceMonthly: 180_000, ptkpCode: 'TK/0', settings: S });
  assert.ok(r.taxAnnual > 0);
  assert.equal(r.taxMonthly, Math.round(r.taxAnnual / 12));
  assert.equal(r.grossAnnual, 93_000_000);
  assert.equal(r.biayaJabatan, Math.min(93_000_000 * 0.05, 6_000_000));
});

test('PPh 21: penghasilan di bawah PTKP â†’ pajak 0', () => {
  const r = calculatePph21({ grossMonthly: 4_000_000, employeeInsuranceMonthly: 0, ptkpCode: 'TK/0', settings: S });
  assert.equal(r.taxAnnual, 0);
  assert.equal(r.taxMonthly, 0);
});

test('PPh 21: tarif progresif multi-lapisan', () => {
  // Bruto 350jt/tahun â†’ biaya jabatan 5%Ã—350jt dipotong maksimal 6jt â†’ neto 344jt
  // PKP = 344jt âˆ’ 54jt = 290jt â†’ 60jtÃ—5% (3jt) + 190jtÃ—15% (28,5jt) + 40jtÃ—25% (10jt) = 41,5jt
  const r = calculatePph21({ grossMonthly: 350_000_000 / 12, employeeInsuranceMonthly: 0, ptkpCode: 'TK/0', settings: S });
  assert.equal(r.biayaJabatan, 6_000_000);
  assert.equal(r.taxableAnnual, 290_000_000);
  assert.equal(r.taxAnnual, 41_500_000);
  assert.equal(r.breakdown.length, 3);
  assert.equal(r.breakdown[0]!.rate, 0.05);
  assert.equal(r.breakdown[1]!.rate, 0.15);
  assert.equal(r.breakdown[2]!.rate, 0.25);
});

test('calculateEmployeePayroll: end-to-end sesuai rumus', () => {
  const result = calculateEmployeePayroll({
    employee: {
      id: 1,
      employee_code: 'EMP-001',
      full_name: 'Test',
      position_name: 'Staff',
      department_name: 'TI',
      base_salary: 6_000_000,
      ptkp_status: 'TK/0',
      join_date: '2022-01-01',
    },
    attendance: [
      { status: 'hadir', late_minutes: 0, overtime_minutes: 0, date: '2026-12-01' },
      { status: 'terlambat', late_minutes: 20, overtime_minutes: 90, date: '2026-12-02' },
      { status: 'alpha', late_minutes: 0, overtime_minutes: 0, date: '2026-12-03' },
      { status: 'cuti', late_minutes: 0, overtime_minutes: 0, date: '2026-12-04' },
    ],
    components: [
      { name: 'Tunjangan Makan', type: 'tunjangan', calcMethod: 'nominal', amount: 750000 },
      { name: 'BPJS', type: 'potongan', calcMethod: 'persentase', amount: 1 },
    ],
    bonuses: [{ description: 'Bonus', amount: 500000 }],
    settings: S,
  });

  assert.equal(result.presentDays, 2);
  assert.equal(result.lateDays, 1);
  assert.equal(result.absentDays, 1);
  assert.equal(result.paidLeaveDays, 1);
  assert.equal(result.overtimeMinutes, 90);
  assert.equal(result.fixedAllowanceTotal, 750000);
  assert.equal(result.bonusTotal, 500000);
  assert.equal(result.fixedDeductionTotal, 60000);
  assert.equal(result.alphaDeduction, Math.round(6_000_000 / 22));
  assert.equal(result.lateDeduction, 10000);
  assert.equal(result.grossSalary, 6_000_000 + 750000 + 500000 + result.overtimePay);
  assert.equal(result.netSalary, result.grossSalary - result.totalDeductions);
  assert.ok(result.details.some((d) => d.category === 'gaji_pokok'));
  assert.ok(result.details.some((d) => d.category === 'pph21'));
});

test('calculateProratedBaseSalary: karyawan masuk 23 Des 2026 â†’ 7/22 hari kerja', () => {
  const r = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2026-12-23',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    workingDaysPerMonth: 22,
  });
  // Hari kerja 23â€“31 Des 2026: 23, 24, 25, 28, 29, 30, 31 = 7 hari
  assert.equal(r.workingDaysFromJoin, 7);
  assert.equal(r.divisor, 22);
  assert.equal(r.amount, Math.round((6_000_000 * 7) / 22));
  assert.equal(r.prorated, true);
});

test('calculateProratedBaseSalary: sudah bergabung sebelum periode â†’ gaji penuh', () => {
  const r = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2026-12-01',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    workingDaysPerMonth: 22,
  });
  assert.equal(r.amount, 6_000_000);
  assert.equal(r.prorated, false);
});

test('calculateProratedBaseSalary: hari kerja sejak join mencapai pembagi â†’ gaji penuh', () => {
  // 2 Des 2026: sisa hari kerja = 22 (23 hari kerja bulan Des âˆ’ 1) â†’ mencapai pembagi 22
  const capped = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2026-12-02',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    workingDaysPerMonth: 22,
  });
  assert.equal(capped.workingDaysFromJoin, 22);
  assert.equal(capped.amount, 6_000_000);
  assert.equal(capped.prorated, false);

  // 3 Des 2026: sisa hari kerja = 21 â†’ prorata 21/22
  const partial = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2026-12-03',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    workingDaysPerMonth: 22,
  });
  assert.equal(partial.workingDaysFromJoin, 21);
  assert.equal(partial.amount, Math.round((6_000_000 * 21) / 22));
  assert.equal(partial.prorated, true);
});

test('calculateProratedBaseSalary: masuk setelah periode berakhir â†’ 0', () => {
  const r = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2027-01-05',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    workingDaysPerMonth: 22,
  });
  assert.equal(r.amount, 0);
  assert.equal(r.prorated, true);
});

test('findUnrecordedWorkdays: hanya hari kerja terlewat (â‰¤ kemarin) yang belum tercatat', () => {
  const dates = findUnrecordedWorkdays({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    joinDate: '2026-11-02',
    recordedDates: new Set(['2026-12-01', '2026-12-02']),
    today: '2026-12-29',
  });
  // Des 2026 punya 23 hari kerja; 29â€“31 belum terlewat (3 hari), 1â€“2 sudah tercatat (2 hari)
  assert.equal(dates.length, 18);
  assert.equal(dates[0], '2026-12-03');
  assert.equal(dates[dates.length - 1], '2026-12-28');
  assert.ok(!dates.includes('2026-12-29'), 'hari ini tidak boleh dihitung alpha');
  assert.ok(dates.every((d) => new Date(d + 'T00:00:00').getDay() % 6 !== 0), 'akhir pekan tidak dihitung');
});

test('findUnrecordedWorkdays: hari ini Senin â†’ Minggu kemarin tidak dihitung, Jumat tetap dihitung', () => {
  const dates = findUnrecordedWorkdays({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    joinDate: '2026-11-02',
    recordedDates: new Set(),
    today: '2026-12-28', // Senin
  });
  assert.equal(dates[dates.length - 1], '2026-12-25'); // Jumat
  assert.ok(!dates.includes('2026-12-26'));
  assert.ok(!dates.includes('2026-12-27'));
  assert.ok(!dates.includes('2026-12-28'));
});

test('findUnrecordedWorkdays: periode mendatang (Feb 2027 dibuat Des 2026) â†’ kosong', () => {
  const dates = findUnrecordedWorkdays({
    periodStart: '2027-02-01',
    periodEnd: '2027-02-28',
    joinDate: '2026-11-02',
    recordedDates: new Set(),
    today: '2026-12-29',
  });
  assert.deepEqual(dates, []);
});

test('findUnrecordedWorkdays: mulai dari join_date bila bergabung di tengah periode', () => {
  const dates = findUnrecordedWorkdays({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    joinDate: '2026-12-23',
    recordedDates: new Set(),
    today: '2026-12-29',
  });
  assert.deepEqual(dates, ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28']);
});

test('calculateEmployeePayroll: prorata + auto-alpha untuk karyawan masuk 23 Des', () => {
  const result = calculateEmployeePayroll({
    employee: {
      id: 2,
      employee_code: 'EMP-002',
      full_name: 'Karyawan Baru',
      position_name: 'Staff',
      department_name: 'TI',
      base_salary: 6_000_000,
      ptkp_status: 'TK/0',
      join_date: '2026-12-23',
    },
    attendance: [],
    components: [],
    bonuses: [],
    settings: S,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    today: '2026-12-29',
    autoAlpha: true,
  });

  // Prorata: 7 hari kerja (23â€“31 Des) / 22
  assert.equal(result.prorated, true);
  assert.equal(result.baseSalary, Math.round((6_000_000 * 7) / 22));
  // Auto-alpha: 23, 24, 25, 28 Des (4 hari); 29 Des (hari ini) & 30â€“31 (mendatang) tidak dihitung
  assert.equal(result.autoAlphaDays, 4);
  assert.equal(result.absentDays, 4);
  // Potongan alpha memakai gaji pokok penuh (bukan gaji prorata)
  assert.equal(result.alphaDeduction, calculateAlphaDeduction(6_000_000, 4, S));
  assert.equal(result.grossSalary, result.baseSalary);
  assert.equal(result.netSalary, result.grossSalary - result.totalDeductions);
  assert.ok(result.details.some((d) => d.category === 'gaji_pokok' && d.label.includes('prorata 7/22')));
  assert.ok(result.details.some((d) => d.category === 'alpha' && d.label.includes('4 otomatis')));
});

test('calculateEmployeePayroll: periode mendatang â†’ tidak ada auto-alpha & prorata', () => {
  const result = calculateEmployeePayroll({
    employee: {
      id: 2,
      employee_code: 'EMP-002',
      full_name: 'Karyawan Baru',
      position_name: 'Staff',
      department_name: 'TI',
      base_salary: 6_000_000,
      ptkp_status: 'TK/0',
      join_date: '2026-12-23',
    },
    attendance: [],
    components: [],
    bonuses: [],
    settings: S,
    periodStart: '2027-02-01',
    periodEnd: '2027-02-28',
    today: '2026-12-29',
    autoAlpha: true,
  });

  assert.equal(result.autoAlphaDays, 0);
  assert.equal(result.absentDays, 0);
  assert.equal(result.alphaDeduction, 0);
  assert.equal(result.prorated, false);
  assert.equal(result.baseSalary, 6_000_000);
});

test('calculateEmployeePayroll: absensi lengkap â†’ tidak ada auto-alpha', () => {
  // Semua hari kerja 23â€“31 Des 2026 sudah tercatat hadir
  const attendance = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']
    .map((date) => ({ status: 'hadir', late_minutes: 0, overtime_minutes: 0, date }));
  const result = calculateEmployeePayroll({
    employee: {
      id: 2,
      employee_code: 'EMP-002',
      full_name: 'Karyawan Baru',
      position_name: 'Staff',
      department_name: 'TI',
      base_salary: 6_000_000,
      ptkp_status: 'TK/0',
      join_date: '2026-12-23',
    },
    attendance,
    components: [],
    bonuses: [],
    settings: S,
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    today: '2026-12-29',
    autoAlpha: true,
  });
  assert.equal(result.autoAlphaDays, 0);
  assert.equal(result.absentDays, 0);
  assert.equal(result.alphaDeduction, 0);
  assert.equal(result.presentDays, 7);
  assert.equal(result.baseSalary, Math.round((6_000_000 * 7) / 22));
});

test('calculatePeriodProgress: prorata perolehan awal bulan s.d. tanggal tertentu', () => {
  const emp = {
    id: 1, employee_code: 'EMP-001', full_name: 'Budi', department_name: 'TI', position_name: 'Staff',
    base_salary: 6_000_000, join_date: '2026-01-01',
  };
  const comps = [
    { name: 'Tunjangan Transport', type: 'tunjangan' as const, calcMethod: 'nominal' as const, amount: 600000 },
  ];
  // Jan 2026: 22 hari kerja penuh. Rentang 1-7 Jan â†’ hari kerja 1,2,5,6,7 = 5 hari
  const r = calculatePeriodProgress({
    employee: emp, attendance: [], components: comps, settings: S,
    start: '2026-01-01', end: '2026-01-07', periodStart: '2026-01-01', periodEnd: '2026-01-31',
  });
  assert.equal(r.workingDays, 5);
  assert.equal(r.baseSalary, Math.round((6_000_000 * 5) / 22));
  assert.equal(r.allowanceTotal, 600000);
  assert.equal(r.unrecordedDays, 5); // belum ada catatan absensi
  assert.equal(r.absentDays, 0); // belum tercatat TIDAK dihitung alpha
  assert.equal(r.alphaDeduction, 0);
  assert.equal(r.net, r.gross + r.overtimePay - r.deductionTotal);
});

test('calculatePeriodProgress: alpha & terlambat hanya dari catatan absensi yang ada', () => {
  const emp = {
    id: 1, employee_code: 'EMP-001', full_name: 'Budi', department_name: 'TI', position_name: 'Staff',
    base_salary: 6_000_000, join_date: '2026-01-01',
  };
  const attendance = [
    { status: 'hadir', late_minutes: 0, overtime_minutes: 0, date: '2026-01-01' },
    { status: 'terlambat', late_minutes: 20, overtime_minutes: 60, date: '2026-01-02' },
    { status: 'alpha', late_minutes: 0, overtime_minutes: 0, date: '2026-01-05' },
    { status: 'sakit', late_minutes: 0, overtime_minutes: 0, date: '2026-01-06' },
  ];
  const r = calculatePeriodProgress({
    employee: emp, attendance, components: [], settings: S,
    start: '2026-01-01', end: '2026-01-07', periodStart: '2026-01-01', periodEnd: '2026-01-31',
  });
  assert.equal(r.presentDays, 2);
  assert.equal(r.lateDays, 1);
  assert.equal(r.absentDays, 1);
  assert.equal(r.paidLeaveDays, 1);
  assert.equal(r.unrecordedDays, 1); // 7 Jan belum tercatat
  assert.equal(r.alphaDeduction, Math.round(6_000_000 / 22));
  assert.equal(r.lateDeduction, 10000);
  assert.ok(r.overtimePay > 0);
});

test('calculatePeriodProgress: karyawan baru join di tengah rentang â†’ prorata sejak join_date', () => {
  const emp = {
    id: 2, employee_code: 'EMP-002', full_name: 'Sari', department_name: 'TI', position_name: 'Staff',
    base_salary: 6_000_000, join_date: '2026-01-05',
  };
  const r = calculatePeriodProgress({
    employee: emp, attendance: [], components: [], settings: S,
    start: '2026-01-01', end: '2026-01-07', periodStart: '2026-01-01', periodEnd: '2026-01-31',
  });
  // Hari kerja sejak 5 Jan s.d. 7 Jan = 3 hari (5, 6, 7)
  assert.equal(r.prorated, true);
  assert.equal(r.workingDays, 3);
  assert.equal(r.baseSalary, Math.round((6_000_000 * 3) / 22));
});

test('calculatePeriodProgress: rentang penuh sebulan â†’ gaji pokok penuh', () => {
  const emp = {
    id: 1, employee_code: 'EMP-001', full_name: 'Budi', department_name: 'TI', position_name: 'Staff',
    base_salary: 6_000_000, join_date: '2026-01-01',
  };
  const r = calculatePeriodProgress({
    employee: emp, attendance: [], components: [], settings: S,
    start: '2026-01-01', end: '2026-01-31', periodStart: '2026-01-01', periodEnd: '2026-01-31',
  });
  assert.equal(r.workingDays, 22);
  assert.equal(r.baseSalary, 6_000_000);
});

// ---------- Fitur Kalender & Hari Libur ----------

test('calculateProratedBaseSalary: hari libur dikeluarkan dari hari kerja efektif', () => {
  // Jan 2027: Seninâ€“Jumat = 21 hari (1 Jan Jumat tidak terhitung karena 1 Jan 2027 = Jumat)
  const base = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2027-01-04',
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    workingDaysPerMonth: 22,
  });
  // Tanpa libur: hari kerja sejak 4 Jan = 20
  assert.equal(base.workingDaysFull, 21);
  assert.equal(base.workingDaysFromJoin, 20);

  const withHoliday = calculateProratedBaseSalary({
    baseSalary: 6_000_000,
    joinDate: '2027-01-04',
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    workingDaysPerMonth: 22,
    holidays: new Set(['2027-01-01']),
  });
  // 1 Jan (Jumat) libur → hari kerja efektif Januari = 20, sejak 4 Jan tetap 20
  assert.equal(withHoliday.workingDaysFull, 20);
  assert.equal(withHoliday.workingDaysFromJoin, 20);
});

test('findUnrecordedWorkdays: hari libur tidak dihitung alpha', () => {
  const dates = findUnrecordedWorkdays({
    periodStart: '2027-01-01',
    periodEnd: '2027-01-31',
    joinDate: '2026-01-01',
    recordedDates: new Set(),
    today: '2027-01-08',
    holidays: new Set(['2027-01-01']),
  });
  // Hari kerja terlewat 1â€“7 Jan: 4,5,6,7 Jan (1 Jan libur, 8 Jan belum lewat)
  assert.deepEqual(dates, ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07']);
});

test('calculateEmployeePayroll: catatan alpha pada hari libur diabaikan', () => {
  const result = calculateEmployeePayroll({
    employee: {
      id: 3, employee_code: 'EMP-003', full_name: 'Andi', position_name: 'Staff', department_name: 'TI',
      base_salary: 6_000_000, ptkp_status: 'TK/0', join_date: '2026-12-01',
    },
    attendance: [{ status: 'alpha', late_minutes: 0, overtime_minutes: 0, date: '2027-01-01' }],
    components: [], bonuses: [], settings: S,
    periodStart: '2027-01-01', periodEnd: '2027-01-31',
    holidays: new Set(['2027-01-01']),
  });
  assert.equal(result.absentDays, 0);
  assert.equal(result.alphaDeduction, 0);
  assert.equal(result.autoAlphaDays, 0);
});

test('calculateEmployeePayroll: karyawan baru masuk setelah libur → prorata memakai hari kerja efektif', () => {
  const result = calculateEmployeePayroll({
    employee: {
      id: 3, employee_code: 'EMP-003', full_name: 'Andi', position_name: 'Staff', department_name: 'TI',
      base_salary: 6_000_000, ptkp_status: 'TK/0', join_date: '2027-01-04',
    },
    attendance: [],
    components: [], bonuses: [], settings: S,
    periodStart: '2027-01-01', periodEnd: '2027-01-31',
    holidays: new Set(['2027-01-01']),
    autoAlpha: false,
  });
  // Hari kerja efektif Jan 2027 = 20 (21 Senin–Jumat − 1 Jan libur); sejak 4 Jan = 20 hari kerja.
  // Prorata memakai pembagi pengaturan (22): 20/22 × gaji pokok.
  assert.equal(result.prorated, true);
  assert.equal(result.baseSalary, Math.round((6_000_000 * 20) / 22));
  assert.equal(result.workingDaysFull, 20);
});

test('calculatePeriodProgress: hari libur dikeluarkan dari hari kerja', () => {
  const emp = {
    id: 1, employee_code: 'EMP-001', full_name: 'Budi', department_name: 'TI', position_name: 'Staff',
    base_salary: 6_000_000, join_date: '2026-01-01',
  };
  const r = calculatePeriodProgress({
    employee: emp, attendance: [], components: [], settings: S,
    start: '2027-01-01', end: '2027-01-08',
    periodStart: '2027-01-01', periodEnd: '2027-01-31',
    holidays: new Set(['2027-01-01']),
  });
  // Hari kerja efektif Jan 2027 = 20 (21 Seninâ€“Jumat âˆ’ 1 Jan libur)
  // Hari kerja efektif 1â€“8 Jan = 4,5,6,7,8 = 5 hari
  assert.equal(r.workingDays, 5);
  assert.equal(r.baseSalary, Math.round((6_000_000 * 5) / 20));
});
