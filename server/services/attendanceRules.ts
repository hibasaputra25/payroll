import type { AppSettings } from './settings.js';
import { minutesToTime, timeToMinutes } from '../utils/date.js';

export interface AttendanceTimes {
  checkIn: string | null; // HH:MM
  checkOut: string | null; // HH:MM
  isPresent: boolean; // true untuk status hadir / terlambat
}

export interface AttendanceDerived {
  status: 'hadir' | 'terlambat';
  lateMinutes: number;
  overtimeMinutes: number;
}

/**
 * Menghitung keterlambatan & lembur dari jam masuk/pulang dan aturan di Pengaturan.
 * - Terlambat  = max(0, jam masuk - (jam masuk kerja + toleransi))
 * - Lembur     = max(0, jam pulang - jam pulang kerja)
 */
export function deriveAttendance(times: AttendanceTimes, settings: AppSettings): AttendanceDerived {
  const start = timeToMinutes(settings.workStartTime) ?? 480;
  const end = timeToMinutes(settings.workEndTime) ?? 1020;
  const inMin = timeToMinutes(times.checkIn);
  const outMin = timeToMinutes(times.checkOut);

  let lateMinutes = 0;
  if (inMin !== null) {
    lateMinutes = Math.max(0, inMin - (start + settings.lateToleranceMinutes));
  }
  let overtimeMinutes = 0;
  if (outMin !== null && inMin !== null && outMin > inMin) {
    overtimeMinutes = Math.max(0, outMin - end);
  }
  const status: 'hadir' | 'terlambat' = lateMinutes > 0 ? 'terlambat' : 'hadir';
  return { status, lateMinutes, overtimeMinutes };
}

export interface OvertimeDay {
  minutes: number;
}

export interface OvertimeResult {
  totalMinutes: number;
  pay: number;
  hourlyRate: number;
}

/**
 * Upah lembur:
 *   upah sejam = gaji pokok / pembagi (default 173)
 *   jam pertama (s.d. N menit) x pengali1
 *   sisanya x pengali2
 */
export function calculateOvertimePay(
  baseSalary: number,
  days: OvertimeDay[],
  settings: AppSettings,
): OvertimeResult {
  const hourlyRate = baseSalary / settings.overtimeDivisor;
  const firstCap = settings.overtimeFirstHourMinutes;
  let totalMinutes = 0;
  let pay = 0;
  for (const day of days) {
    const minutes = Math.max(0, day.minutes);
    if (minutes === 0) continue;
    totalMinutes += minutes;
    const firstPart = Math.min(minutes, firstCap);
    const rest = Math.max(0, minutes - firstCap);
    pay += (firstPart / 60) * hourlyRate * settings.overtimeMultiplier1;
    pay += (rest / 60) * hourlyRate * settings.overtimeMultiplier2;
  }
  return { totalMinutes, pay: Math.round(pay), hourlyRate };
}

export interface ComponentCalcInput {
  type: 'tunjangan' | 'potongan';
  calcMethod: 'nominal' | 'persentase';
  amount: number;
  name: string;
}

export interface ComponentCalcResult {
  name: string;
  type: 'tunjangan' | 'potongan';
  amount: number;
}

/** Menghitung nilai komponen gaji: nominal langsung, atau persentase x gaji pokok */
export function calculateComponent(baseSalary: number, comp: ComponentCalcInput): ComponentCalcResult {
  const value = comp.calcMethod === 'nominal' ? comp.amount : (comp.amount / 100) * baseSalary;
  return { name: comp.name, type: comp.type, amount: Math.round(value) };
}

/** Potongan alpha per hari = gaji pokok / pembagi (default 22) */
export function calculateAlphaDeduction(baseSalary: number, absentDays: number, settings: AppSettings): number {
  if (absentDays <= 0) return 0;
  return Math.round((baseSalary / settings.alphaDeductionPerDay) * absentDays);
}

/** Denda keterlambatan = jumlah hari terlambat x denda per hari */
export function calculateLateDeduction(lateDays: number, settings: AppSettings): number {
  return lateDays > 0 ? Math.round(lateDays * settings.lateDeductionPerDay) : 0;
}

export { minutesToTime };
