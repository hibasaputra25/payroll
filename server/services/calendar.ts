import { query, type RowDataPacket } from '../db.js';
import { badRequest } from '../http.js';
import { listHolidays, type Holiday } from './holidays.js';
import { datesInMonth, isWeekend, monthBounds, monthName, parseDateOnly, todayString } from '../utils/date.js';

export interface CalendarRecord {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentName: string;
  status: string;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  overtimeMinutes: number;
  notes: string;
}

export interface CalendarDay {
  date: string;
  day: number;
  /** 0 = Senin, 1 = Selasa, ... 6 = Minggu */
  weekdayIndex: number;
  isWeekend: boolean;
  holiday: { id: number; name: string; type: Holiday['type'] } | null;
  counts: { hadir: number; terlambat: number; izin: number; sakit: number; cuti: number; alpha: number; total: number };
  records: CalendarRecord[];
}

export interface CalendarResponse {
  period: { month: number; year: number; label: string };
  today: string;
  days: CalendarDay[];
  holidays: Holiday[];
}

interface CalendarAttendanceRow extends RowDataPacket {
  employee_id: number;
  employee_code: string;
  employee_name: string;
  department_name: string;
  status: string;
  check_in: string | null;
  check_out: string | null;
  late_minutes: number;
  overtime_minutes: number;
  notes: string;
  date: string;
}

/**
 * Data kalender bulanan: hari libur + seluruh catatan absensi per tanggal.
 * `employeeId` bila diisi → hanya catatan milik karyawan tersebut (dipakai role karyawan / filter).
 */
export async function getCalendarMonth(
  month: number,
  year: number,
  opts: { employeeId?: number | null } = {},
): Promise<CalendarResponse> {
  if (!Number.isInteger(month) || month < 1 || month > 12) throw badRequest('Bulan tidak valid');
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw badRequest('Tahun tidak valid');

  const { start, end } = monthBounds(year, month);
  const holidays = await listHolidays(start, end);
  const holidayByDate = new Map(holidays.map((h) => [h.date, h]));

  const onlyEmployeeId = opts.employeeId ?? null;
  const params: unknown[] = [start, end];
  let employeeFilter = '';
  if (onlyEmployeeId !== null) {
    if (onlyEmployeeId < 0) {
      // Karyawan tanpa data karyawan → kalender kosong
      return {
        period: { month, year, label: `${monthName(month)} ${year}` },
        today: todayString(),
        days: buildDays(month, year, holidayByDate, new Map()),
        holidays,
      };
    }
    employeeFilter = 'AND a.employee_id = ?';
    params.push(onlyEmployeeId);
  }

  const rows = await query<CalendarAttendanceRow>(
    `SELECT a.employee_id, e.employee_code, e.full_name AS employee_name, d.name AS department_name,
            a.status, a.check_in, a.check_out, a.late_minutes, a.overtime_minutes, a.notes, a.date
     FROM attendance a
     JOIN employees e ON e.id = a.employee_id
     JOIN departments d ON d.id = e.department_id
     WHERE a.date BETWEEN ? AND ? ${employeeFilter}
     ORDER BY a.date ASC, e.full_name ASC`,
    params,
  );

  const byDate = new Map<string, CalendarRecord[]>();
  for (const r of rows) {
    const date = String(r.date).slice(0, 10);
    const list = byDate.get(date) ?? [];
    list.push({
      employeeId: r.employee_id,
      employeeCode: r.employee_code,
      employeeName: r.employee_name,
      departmentName: r.department_name,
      status: r.status,
      checkIn: normalizeTimeValue(r.check_in),
      checkOut: normalizeTimeValue(r.check_out),
      lateMinutes: Number(r.late_minutes),
      overtimeMinutes: Number(r.overtime_minutes),
      notes: r.notes ?? '',
    });
    byDate.set(date, list);
  }

  return {
    period: { month, year, label: `${monthName(month)} ${year}` },
    today: todayString(),
    days: buildDays(month, year, holidayByDate, byDate),
    holidays,
  };
}

function normalizeTimeValue(value: string | null): string | null {
  if (!value) return null;
  return value.length > 5 ? value.slice(0, 5) : value;
}

function buildDays(
  month: number,
  year: number,
  holidayByDate: Map<string, Holiday>,
  byDate: Map<string, CalendarRecord[]>,
): CalendarDay[] {
  const dates = datesInMonth(year, month);
  return dates.map((date) => {
    const d = parseDateOnly(date);
    const records = byDate.get(date) ?? [];
    const counts = { hadir: 0, terlambat: 0, izin: 0, sakit: 0, cuti: 0, alpha: 0, total: records.length };
    for (const r of records) {
      if (r.status in counts) counts[r.status as keyof typeof counts] += 1;
    }
    const h = holidayByDate.get(date) ?? null;
    return {
      date,
      day: d.getDate(),
      weekdayIndex: (d.getDay() + 6) % 7,
      isWeekend: isWeekend(date),
      holiday: h ? { id: h.id, name: h.name, type: h.type } : null,
      counts,
      records,
    };
  });
}
