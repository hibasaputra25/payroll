import ExcelJS from 'exceljs';
import { query, type RowDataPacket } from '../db.js';
import { badRequest } from '../http.js';
import { getSettings, type AppSettings } from './settings.js';
import { getHolidayDates } from './holidays.js';
import {
  calculateAlphaDeduction,
  calculateComponent,
  calculateLateDeduction,
  calculateOvertimePay,
  type OvertimeDay,
} from './attendanceRules.js';
import {
  daysBetweenInclusive,
  formatDateID,
  isWeekend,
  monthBounds,
  monthName,
  todayString,
} from '../utils/date.js';

// =====================================================================
// Progres gaji periode berjalan (prorata perolehan s.d. hari ini)
// =====================================================================

export interface ProgressRow {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  positionName: string;
  joinDate: string;
  /** true bila karyawan bergabung di tengah periode (gaji pokok diprorata) */
  prorated: boolean;
  /** Hari kerja (Senin–Jumat) pada rentang tanggal yang dihitung */
  workingDays: number;
  /** Hari kerja rentang yang sudah tercatat absensi apa pun */
  recordedDays: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  paidLeaveDays: number;
  /** Hari kerja pada rentang yang belum punya catatan absensi (tidak dihitung alpha) */
  unrecordedDays: number;
  overtimeMinutes: number;
  baseSalaryFull: number;
  /** Perolehan gaji pokok secara prorata untuk rentang tanggal */
  baseSalary: number;
  allowanceTotal: number;
  gross: number;
  overtimePay: number;
  alphaDeduction: number;
  lateDeduction: number;
  deductionTotal: number;
  /** Perolehan bersih = gaji pokok prorata + tunjangan + lembur − potongan */
  net: number;
}

export interface ProgressTotals {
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
  items: ProgressRow[];
  totals: ProgressTotals;
}

interface ProgressEmployeeRow extends RowDataPacket {
  id: number;
  employee_code: string;
  full_name: string;
  department_name: string;
  position_name: string;
  base_salary: number;
  join_date: string;
}

interface ProgressAttendanceRow extends RowDataPacket {
  employee_id: number;
  status: string;
  late_minutes: number;
  overtime_minutes: number;
  date: string;
}

interface ProgressComponentRow extends RowDataPacket {
  employee_id: number;
  name: string;
  type: 'tunjangan' | 'potongan';
  calc_method: 'nominal' | 'persentase';
  amount: number;
}

/**
 * Hitung perolehan gaji secara prorata untuk rentang tanggal (awal bulan s.d. hari ini).
 *
 * Aturan:
 *  - hanya hari kerja Senin–Jumat,
 *  - pembagi = jumlah hari kerja pada bulat penuh periode (mis. 23 hari),
 *  - perolehan hari kerja = hari kerja pada rentang yang sudah lewat dari join_date,
 *  - gaji pokok = gaji pokok × hari kerja ÷ pembagi (maks. 100%),
 *  - tunjangan tetap dibayar penuh (prorata hanya pada gaji pokok),
 *  - potongan alpha & denda telat memakai catatan absensi pada rentang tanggal;
 *    hari kerja yang belum tercatat TIDAK dianggap alpha,
 *  - lembur dihitung dari catatan absensi pada rentang tanggal.
 */
export function calculatePeriodProgress(args: {
  employee: {
    id: number;
    employee_code: string;
    full_name: string;
    department_name: string;
    position_name: string;
    base_salary: number;
    join_date: string;
  };
  attendance: { status: string; late_minutes: number; overtime_minutes: number; date: string }[];
  components: { name: string; type: 'tunjangan' | 'potongan'; calcMethod: 'nominal' | 'persentase'; amount: number }[];
  settings: AppSettings;
  /** Batas rentang yang dihitung (inklusif) */
  start: string;
  end: string;
  /** Batas bulan periode (untuk pembagi hari kerja) */
  periodStart: string;
  periodEnd: string;
  /** Tanggal hari libur (libur nasional / cuti bersama) — dikeluarkan dari hari kerja efektif */
  holidays?: Set<string>;
}): ProgressRow {
  const { employee, attendance, components, settings, start, end, periodStart, periodEnd } = args;
  const holidays = args.holidays ?? new Set<string>();
  const isWorkday = (d: string) => !isWeekend(d) && !holidays.has(d);
  const fullBaseSalary = Math.round(Number(employee.base_salary));
  const joinDate = String(employee.join_date).slice(0, 10);

  // Pembagi: hari kerja efektif pada bulan penuh periode (Senin–Jumat minus hari libur)
  const periodWorkdays = daysBetweenInclusive(periodStart, periodEnd).filter(isWorkday).length;
  // Hari kerja efektif pada rentang sejak join_date (yang dihitung sebagai perolehan karyawan)
  const effectiveStart = joinDate > start ? joinDate : start;
  const workingdays = effectiveStart > end
    ? 0
    : daysBetweenInclusive(effectiveStart, end).filter(isWorkday).length;

  // Gaji pokok prorata: kapasitas maksimal 100% (hari kerja ÷ pembagi)
  const baseSalary = periodWorkdays > 0 && workingdays > 0
    ? Math.round((fullBaseSalary * Math.min(workingdays, periodWorkdays)) / periodWorkdays)
    : 0;

  // Rekap absensi pada rentang
  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let paidLeaveDays = 0;
  const overtimeDays: OvertimeDay[] = [];
  const recordedDates = new Set<string>();
  for (const a of attendance) {
    const date = String(a.date).slice(0, 10);
    if (date < start || date > end) continue;
    const onHoliday = holidays.has(date);
    recordedDates.add(date);
    if (a.status === 'hadir' || a.status === 'terlambat') {
      presentDays += 1;
      if (a.status === 'terlambat' && !onHoliday) lateDays += 1;
      if (Number(a.overtime_minutes) > 0) overtimeDays.push({ minutes: Number(a.overtime_minutes) });
    } else if (a.status === 'alpha') {
      if (!onHoliday) absentDays += 1;
    } else if (a.status === 'izin' || a.status === 'sakit' || a.status === 'cuti') {
      paidLeaveDays += 1;
    }
  }

  // Hari kerja yang sudah lewat tapi belum ada catatan absensi apa pun (informasi tracking)
  const unrecordedDays = workingdays === 0
    ? 0
    : daysBetweenInclusive(effectiveStart, end).filter((d) => isWorkday(d) && !recordedDates.has(d)).length;

  // Tunjangan tetap: dibayar penuh (dihitung dari gaji pokok penuh, tidak diikuti prorata)
  let allowanceTotal = 0;
  for (const comp of components) {
    if (comp.type !== 'tunjangan') continue;
    allowanceTotal += calculateComponent(fullBaseSalary, comp).amount;
  }

  const overtime = calculateOvertimePay(fullBaseSalary, overtimeDays, settings);
  const alphaDeduction = calculateAlphaDeduction(fullBaseSalary, absentDays, settings);
  const lateDeduction = calculateLateDeduction(lateDays, settings);
  const deductionTotal = alphaDeduction + lateDeduction;
  const gross = baseSalary + allowanceTotal;

  return {
    employeeId: employee.id,
    employeeCode: employee.employee_code,
    employeeName: employee.full_name,
    departmentName: employee.department_name,
    positionName: employee.position_name,
    joinDate,
    prorated: joinDate > periodStart,
    workingDays: workingdays,
    recordedDays: recordedDates.size,
    presentDays,
    lateDays,
    absentDays,
    paidLeaveDays,
    unrecordedDays,
    overtimeMinutes: overtime.totalMinutes,
    baseSalaryFull: fullBaseSalary,
    baseSalary,
    allowanceTotal,
    gross,
    overtimePay: overtime.pay,
    alphaDeduction,
    lateDeduction,
    deductionTotal,
    net: gross + overtime.pay - deductionTotal,
  };
}

function emptyReport(m: number, y: number, start: string, end: string, today: string): PayrollProgressReport {
  return {
    period: { month: m, year: y, label: `${monthName(m)} ${y}` },
    range: { start, end, startLabel: formatDateID(start), endLabel: formatDateID(end), workingDays: 0 },
    today,
    items: [],
    totals: { employeeCount: 0, baseSalaryTotal: 0, allowanceTotal: 0, overtimeTotal: 0, grossTotal: 0, deductionTotal: 0, netTotal: 0 },
  };
}

/**
 * Laporan progres gaji untuk periode berjalan (default bulan ini s.d. hari ini).
 * `employeeId` diisi bila pengguna ber-role karyawan → hanya baris miliknya sendiri.
 */
export async function getPayrollProgressReport(
  month?: number,
  year?: number,
  opts: { employeeId?: number | null } = {},
): Promise<PayrollProgressReport> {
  const now = new Date();
  const today = todayString(now);
  const m = month && month >= 1 && month <= 12 ? month : now.getMonth() + 1;
  const y = year && year >= 2000 && year <= 2100 ? year : now.getFullYear();
  if (y < 2000 || y > 2100) throw badRequest('Tahun tidak valid');

  const { start: periodStart, end: periodEnd } = monthBounds(y, m);

  // Rentang yang dihitung: awal bulan s.d. hari ini (maksimal akhir bulan untuk periode lampau).
  if (today < periodStart) {
    // Periode belum dimulai → kosong
    return emptyReport(m, y, periodStart, periodStart, today);
  }
  const end = today > periodEnd ? periodEnd : today;
  const start = periodStart;

  const onlyEmployeeId = opts.employeeId ?? null;
  if (onlyEmployeeId !== null && onlyEmployeeId < 0) {
    // Karyawan yang tidak punya data karyawan → laporan kosong
    return emptyReport(m, y, start, end, today);
  }

  const employees = await query<ProgressEmployeeRow>(
    `SELECT e.id, e.employee_code, e.full_name, d.name AS department_name, p.name AS position_name,
            p.base_salary, e.join_date
     FROM employees e
     JOIN departments d ON d.id = e.department_id
     JOIN positions p ON p.id = e.position_id
     WHERE e.status = 'aktif' AND e.join_date <= ?
       ${onlyEmployeeId ? 'AND e.id = ?' : ''}
     ORDER BY e.employee_code ASC`,
    onlyEmployeeId ? [end, onlyEmployeeId] : [end],
  );

  const attendanceRows = await query<ProgressAttendanceRow>(
    `SELECT employee_id, status, late_minutes, overtime_minutes, date
     FROM attendance WHERE date BETWEEN ? AND ?`,
    [start, end],
  );
  const attendanceByEmp = new Map<number, ProgressAttendanceRow[]>();
  for (const a of attendanceRows) {
    const list = attendanceByEmp.get(a.employee_id) ?? [];
    list.push(a);
    attendanceByEmp.set(a.employee_id, list);
  }

  const componentRows = await query<ProgressComponentRow>(
    `SELECT ec.employee_id, c.name, c.type, c.calc_method, c.amount
     FROM employee_components ec JOIN components c ON c.id = ec.component_id
     WHERE c.is_active = 1`,
  );
  const compsByEmp = new Map<number, ProgressComponentRow[]>();
  for (const c of componentRows) {
    const list = compsByEmp.get(c.employee_id) ?? [];
    list.push(c);
    compsByEmp.set(c.employee_id, list);
  }

  const settings = await getSettings();
  const holidays = await getHolidayDates(periodStart, periodEnd);
  const items: ProgressRow[] = [];
  for (const emp of employees) {
    const joinDate = String(emp.join_date).slice(0, 10);
    if (joinDate > end) continue; // belum bergabung s.d. tanggal ini
    items.push(
      calculatePeriodProgress({
        employee: {
          id: emp.id,
          employee_code: emp.employee_code,
          full_name: emp.full_name,
          department_name: emp.department_name,
          position_name: emp.position_name,
          base_salary: Number(emp.base_salary),
          join_date: joinDate,
        },
        attendance: attendanceByEmp.get(emp.id) ?? [],
        components: (compsByEmp.get(emp.id) ?? []).map((c) => ({
          name: c.name,
          type: c.type,
          calcMethod: c.calc_method,
          amount: Number(c.amount),
        })),
        settings,
        start,
        end,
        periodStart,
        periodEnd,
        holidays,
      }),
    );
  }

  items.sort((a, b) => a.employeeCode.localeCompare(b.employeeCode));

  const totals: ProgressTotals = {
    employeeCount: items.length,
    baseSalaryTotal: 0,
    allowanceTotal: 0,
    overtimeTotal: 0,
    grossTotal: 0,
    deductionTotal: 0,
    netTotal: 0,
  };
  for (const i of items) {
    totals.baseSalaryTotal += i.baseSalary;
    totals.allowanceTotal += i.allowanceTotal;
    totals.overtimeTotal += i.overtimePay;
    totals.grossTotal += i.gross;
    totals.deductionTotal += i.deductionTotal;
    totals.netTotal += i.net;
  }

  return {
    period: { month: m, year: y, label: `${monthName(m)} ${y}` },
    range: {
      start,
      end,
      startLabel: formatDateID(start),
      endLabel: formatDateID(end),
      workingDays: daysBetweenInclusive(start, end).filter((d) => !isWeekend(d) && !holidays.has(d)).length,
    },
    today,
    items,
    totals,
  };
}

/** Export XLSX laporan progres gaji */
export async function buildProgressExcel(
  month?: number,
  year?: number,
  opts: { employeeId?: number | null } = {},
): Promise<{ buffer: Buffer; filename: string }> {
  const report = await getPayrollProgressReport(month, year, opts);
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SipGaji';
  const ws = wb.addWorksheet('Progres Gaji');

  ws.mergeCells('A1:P1');
  ws.getCell('A1').value = `PROGRES GAJI — ${report.period.label}`;
  ws.getCell('A1').font = { bold: true, size: 14 };
  ws.mergeCells('A2:P2');
  ws.getCell('A2').value = `Rentang: ${report.range.startLabel} s.d. ${report.range.endLabel} (${report.range.workingDays} hari kerja)`;
  ws.getCell('A2').font = { italic: true, color: { argb: 'FF555555' } };

  const headerRow = [
    'Kode', 'Nama', 'Departemen', 'Jabatan', 'Tanggal Masuk',
    'Hari Kerja', 'Hadir', 'Telat', 'Alpha', 'Cuti/Izin/Sakit', 'Belum Tercatat',
    'Gaji Pokok (Prorata)', 'Tunjangan', 'Lembur', 'Potongan', 'Perolehan',
  ];
  const hr = ws.addRow(headerRow);
  hr.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF118263' } };
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFDDDDDD' } } };
  });

  for (const i of report.items) {
    ws.addRow([
      i.employeeCode, i.employeeName, i.departmentName, i.positionName, i.joinDate,
      i.workingDays, i.presentDays, i.lateDays, i.absentDays, i.paidLeaveDays, i.unrecordedDays,
      i.baseSalary, i.allowanceTotal, i.overtimePay, i.deductionTotal, i.net,
    ]);
  }
  const totalRow = ws.addRow([
    'TOTAL', '', '', '', '',
    '', '', '', '', '', '',
    report.totals.baseSalaryTotal, report.totals.allowanceTotal, report.totals.overtimeTotal,
    report.totals.deductionTotal, report.totals.netTotal,
  ]);
  totalRow.font = { bold: true };
  totalRow.eachCell((cell) => {
    cell.border = { top: { style: 'thin', color: { argb: 'FF999999' } } };
  });

  ws.columns.forEach((col) => { col.width = 14; });
  ws.getColumn(2).width = 28;
  ws.getColumn(3).width = 20;
  ws.getColumn(4).width = 20;
  for (let r = 4; r <= ws.rowCount; r++) {
    for (const c of [12, 13, 14, 15, 16]) {
      ws.getCell(r, c).numFmt = '#,##0';
    }
  }

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  const filename = `progres-gaji-${report.period.year}-${String(report.period.month).padStart(2, '0')}.xlsx`;
  return { buffer, filename };
}
