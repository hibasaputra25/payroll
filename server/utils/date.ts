const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Tanggal lokal hari ini dalam format YYYY-MM-DD */
export function todayString(d = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Tanggal lokal dari Date → YYYY-MM-DD */
export function toDateString(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** Waktu sekarang dalam format DATETIME MySQL (YYYY-MM-DD HH:mm:ss) lokal */
export function nowDateTime(d = new Date()): string {
  return `${toDateString(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

export function parseDateOnly(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function isValidDateString(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  return dt.getFullYear() === y && dt.getMonth() === m! - 1 && dt.getDate() === d;
}

export function formatDateID(value: string | null | undefined, opts: { short?: boolean; withDay?: boolean } = {}): string {
  if (!value) return '-';
  const datePart = value.length >= 10 ? value.slice(0, 10) : value;
  const dt = parseDateOnly(datePart);
  if (Number.isNaN(dt.getTime())) return value;
  const monthName = opts.short ? MONTHS_SHORT[dt.getMonth()] : MONTHS_ID[dt.getMonth()];
  const base = `${dt.getDate()} ${monthName} ${dt.getFullYear()}`;
  return opts.withDay ? `${DAYS_ID[dt.getDay()]}, ${base}` : base;
}

export function formatDateTimeID(value: string | null | undefined): string {
  if (!value) return '-';
  const [datePart, timePart] = value.split(' ');
  const date = formatDateID(datePart);
  return timePart ? `${date} ${timePart.slice(0, 5)}` : date;
}

export function monthName(month: number, short = false): string {
  return short ? MONTHS_SHORT[month - 1] ?? '' : MONTHS_ID[month - 1] ?? '';
}

export function periodLabel(month: number, year: number, short = false): string {
  return `${monthName(month, short)} ${year}`;
}

export function dayNameID(dateString: string): string {
  return DAYS_ID[parseDateOnly(dateString).getDay()] ?? '';
}

export function isWeekend(dateString: string): boolean {
  const day = parseDateOnly(dateString).getDay();
  return day === 0 || day === 6;
}

/** Daftar tanggal YYYY-MM-DD untuk bulan tertentu */
export function datesInMonth(year: number, month: number): string[] {
  const last = new Date(year, month, 0).getDate();
  const result: string[] = [];
  for (let d = 1; d <= last; d++) result.push(`${year}-${pad2(month)}-${pad2(d)}`);
  return result;
}

export function daysBetweenInclusive(start: string, end: string): string[] {
  const result: string[] = [];
  const cur = parseDateOnly(start);
  const last = parseDateOnly(end);
  while (cur <= last) {
    result.push(toDateString(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return result;
}

/** Jumlah hari kerja (Senin–Jumat) pada rentang tanggal inklusif */
export function countWeekdays(start: string, end: string): number {
  return daysBetweenInclusive(start, end).filter((d) => !isWeekend(d)).length;
}

/** Batas bulan (YYYY-MM-DD) */
export function monthBounds(year: number, month: number): { start: string; end: string } {
  const last = new Date(year, month, 0).getDate();
  return { start: `${year}-${pad2(month)}-01`, end: `${year}-${pad2(month)}-${pad2(last)}` };
}

/** Tambah bulan ke (year, month), hasilkan {year, month} */
export function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** Ubah "HH:MM" menjadi menit sejak 00:00 */
export function timeToMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(time.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

export function minutesToTime(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined) return '-';
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}

export function normalizeTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const minutes = timeToMinutes(value);
  if (minutes === null) return null;
  return minutesToTime(minutes);
}

/** Format Rupiah: Rp 1.234.567 */
export function formatRupiah(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(Math.round(safe));
  return `${sign}Rp ${abs.toLocaleString('id-ID')}`;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function roundInt(n: number): number {
  return Math.round(n);
}
