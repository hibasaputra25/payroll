const MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function formatRupiah(value: number | string | null | undefined, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const n = Number(value ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const abs = Math.abs(safe);
  if (opts.compact) {
    const sign = safe < 0 ? '-' : opts.sign && safe > 0 ? '+' : '';
    if (abs >= 1_000_000_000) return `${sign}Rp ${(abs / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} M`;
    if (abs >= 1_000_000) return `${sign}Rp ${(abs / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
    if (abs >= 1_000) return `${sign}Rp ${(abs / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  }
  const sign = safe < 0 ? '-' : opts.sign && safe > 0 ? '+' : '';
  return `${sign}Rp ${Math.round(abs).toLocaleString('id-ID')}`;
}

export function formatNumber(n: number | string | null | undefined): string {
  return Number(n ?? 0).toLocaleString('id-ID');
}

export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const datePart = value.length >= 10 ? value.slice(0, 10) : value;
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function formatDate(value: string | null | undefined, opts: { short?: boolean; withDay?: boolean } = {}): string {
  const dt = parseDate(value);
  if (!dt) return '-';
  const month = opts.short ? MONTHS_SHORT[dt.getMonth()] : MONTHS_ID[dt.getMonth()];
  const base = `${dt.getDate()} ${month} ${dt.getFullYear()}`;
  return opts.withDay ? `${DAYS_ID[dt.getDay()]}, ${base}` : base;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const [datePart, timePart] = value.split(' ');
  const d = formatDate(datePart);
  return timePart ? `${d}, ${timePart.slice(0, 5)}` : d;
}

export function formatTimeAgo(value: string | null | undefined): string {
  if (!value) return '-';
  const dt = new Date(value.replace(' ', 'T'));
  if (Number.isNaN(dt.getTime())) return formatDateTime(value);
  const diff = Date.now() - dt.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return formatDate(value);
}

export function monthName(month: number, short = false): string {
  return short ? MONTHS_SHORT[month - 1] ?? '' : MONTHS_ID[month - 1] ?? '';
}

export function periodLabel(month: number, year: number, short = false): string {
  return `${monthName(month, short)} ${year}`;
}

export function dayName(value: string): string {
  const dt = parseDate(value);
  return dt ? DAYS_ID[dt.getDay()] ?? '' : '';
}

export function todayInput(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function currentPeriod(): { month: number; year: number } {
  const d = new Date();
  return { month: d.getMonth() + 1, year: d.getFullYear() };
}

export function monthOptions(): { value: number; label: string }[] {
  return MONTHS_ID.map((label, i) => ({ value: i + 1, label }));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

export function overtimeLabel(minutes: number | null | undefined): string {
  const m = Number(minutes ?? 0);
  if (!m) return '-';
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest} menit`;
  return rest === 0 ? `${h} jam` : `${h} jam ${rest} menit`;
}

export function lateLabel(minutes: number | null | undefined): string {
  const m = Number(minutes ?? 0);
  return m > 0 ? `${m} menit` : '-';
}

export const STATUS_LABEL: Record<string, string> = {
  hadir: 'Hadir',
  terlambat: 'Terlambat',
  izin: 'Izin',
  sakit: 'Sakit',
  cuti: 'Cuti',
  alpha: 'Alpha',
  draft: 'Draft',
  final: 'Final',
  paid: 'Sudah Dibayar',
  pending: 'Menunggu',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
  aktif: 'Aktif',
  nonaktif: 'Nonaktif',
};
