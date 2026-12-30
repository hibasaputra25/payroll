import { z } from 'zod';
import { execute, query, queryOne, withTransaction, type RowDataPacket } from '../db.js';
import { badRequest } from '../http.js';
import { formatRupiah, nowDateTime } from '../utils/date.js';

export interface AppSettings {
  // Aturan absensi & jam kerja
  workStartTime: string; // HH:MM
  workEndTime: string; // HH:MM
  lateToleranceMinutes: number;
  workingDaysPerMonth: number;
  // Lembur
  overtimeDivisor: number;
  overtimeMultiplier1: number;
  overtimeMultiplier2: number;
  overtimeFirstHourMinutes: number;
  // Potongan
  lateDeductionPerDay: number;
  alphaDeductionPerDay: number; // jumlah gaji pokok dibagi angka ini
  // Cuti
  annualLeaveQuota: number;
  // PPh 21
  pphBiayaJabatanPercent: number;
  pphBiayaJabatanMaxAnnual: number;
  pphTariffBrackets: number[]; // batas atas PKP tahunan (bracket terakhir = Infinity)
  pphRates: number[]; // tarif untuk tiap bracket (0.05 = 5%)
  // Perusahaan (header slip & laporan)
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  companyLogoText: string;
  signerName: string;
  signerTitle: string;
}

export type SettingKey = keyof AppSettings;

interface SettingMeta {
  key: SettingKey;
  dbKey: string;
  label: string;
  group: 'absensi' | 'lembur' | 'potongan' | 'cuti' | 'pph21' | 'perusahaan';
  unit: 'text' | 'time' | 'number' | 'money' | 'percent' | 'json';
  hint: string;
}

export const SETTING_META: SettingMeta[] = [
  { key: 'workStartTime', dbKey: 'work_start_time', label: 'Jam Masuk Kerja', group: 'absensi', unit: 'time', hint: 'Jam masuk normal karyawan (format HH:MM)' },
  // (dbKey di bawah dipakai langsung sebagai primary key tabel settings)
  { key: 'workEndTime', dbKey: 'work_end_time', label: 'Jam Pulang Kerja', group: 'absensi', unit: 'time', hint: 'Jam pulang normal; kelebihan jam dihitung lembur' },
  { key: 'lateToleranceMinutes', dbKey: 'late_tolerance_minutes', label: 'Toleransi Keterlambatan', group: 'absensi', unit: 'number', hint: 'Menit keterlambatan yang masih dianggap hadir' },
  { key: 'workingDaysPerMonth', dbKey: 'working_days_per_month', label: 'Hari Kerja per Bulan', group: 'absensi', unit: 'number', hint: 'Jumlah hari kerja rata-rata untuk pembagi prorata gaji pokok karyawan baru' },
  { key: 'overtimeDivisor', dbKey: 'overtime_divisor', label: 'Pembagi Upah Sejam', group: 'lembur', unit: 'number', hint: 'Rumus: gaji pokok / pembagi (standar 173)' },
  { key: 'overtimeMultiplier1', dbKey: 'overtime_multiplier1', label: 'Pengali Lembur Jam Pertama', group: 'lembur', unit: 'number', hint: 'Pengali upah sejam untuk jam lembur pertama' },
  { key: 'overtimeMultiplier2', dbKey: 'overtime_multiplier2', label: 'Pengali Lembur Berikutnya', group: 'lembur', unit: 'number', hint: 'Pengali upah sejam untuk jam lembur setelahnya' },
  { key: 'overtimeFirstHourMinutes', dbKey: 'overtime_first_hour_minutes', label: 'Batas Jam Pertama (menit)', group: 'lembur', unit: 'number', hint: 'Menit lembur yang memakai pengali pertama' },
  { key: 'lateDeductionPerDay', dbKey: 'late_deduction_per_day', label: 'Denda Keterlambatan per Hari', group: 'potongan', unit: 'money', hint: 'Potongan sekali per hari bila datang terlambat' },
  { key: 'alphaDeductionPerDay', dbKey: 'alpha_deduction_per_day', label: 'Pembagi Potongan Alpha', group: 'potongan', unit: 'number', hint: 'Potongan alpha = gaji pokok / angka ini per hari' },
  { key: 'annualLeaveQuota', dbKey: 'annual_leave_quota', label: 'Kuota Cuti Tahunan', group: 'cuti', unit: 'number', hint: 'Jumlah hari cuti per karyawan per tahun' },
  { key: 'pphBiayaJabatanPercent', dbKey: 'pph_biaya_jabatan_percent', label: 'Biaya Jabatan (%)', group: 'pph21', unit: 'percent', hint: 'Persentase biaya jabatan dari penghasilan bruto' },
  { key: 'pphBiayaJabatanMaxAnnual', dbKey: 'pph_biaya_jabatan_max_annual', label: 'Maksimal Biaya Jabatan/Tahun', group: 'pph21', unit: 'money', hint: 'Batas maksimal biaya jabatan dalam setahun' },
  { key: 'pphTariffBrackets', dbKey: 'pph_tariff_brackets', label: 'Batas Lapisan PKP Tahun', group: 'pph21', unit: 'json', hint: 'Array batas atas PKP tahunan (angka terakhir 0 = tak terhingga)' },
  { key: 'pphRates', dbKey: 'pph_rates', label: 'Tarif PPh per Lapisan', group: 'pph21', unit: 'json', hint: 'Array tarif desimal sesuai lapisan PKP (0.05 = 5%)' },
  { key: 'companyName', dbKey: 'company_name', label: 'Nama Perusahaan', group: 'perusahaan', unit: 'text', hint: 'Tampil pada header slip gaji & laporan' },
  { key: 'companyAddress', dbKey: 'company_address', label: 'Alamat Perusahaan', group: 'perusahaan', unit: 'text', hint: 'Alamat lengkap' },
  { key: 'companyPhone', dbKey: 'company_phone', label: 'Telepon Perusahaan', group: 'perusahaan', unit: 'text', hint: 'Nomor telepon' },
  { key: 'companyEmail', dbKey: 'company_email', label: 'Email Perusahaan', group: 'perusahaan', unit: 'text', hint: 'Email resmi' },
  { key: 'companyLogoText', dbKey: 'company_logo_text', label: 'Inisial Logo', group: 'perusahaan', unit: 'text', hint: '2–4 huruf untuk logo teks' },
  { key: 'signerName', dbKey: 'signer_name', label: 'Nama Penandatangan Slip', group: 'perusahaan', unit: 'text', hint: 'Nama yang tanda tangan di slip gaji' },
  { key: 'signerTitle', dbKey: 'signer_title', label: 'Jabatan Penandatangan', group: 'perusahaan', unit: 'text', hint: 'Jabatan penandatangan slip' },
];

const META_BY_KEY = new Map<string, SettingMeta>(SETTING_META.map((m) => [m.key, m]));

export const DEFAULT_SETTINGS: AppSettings = {
  workStartTime: '08:00',
  workEndTime: '17:00',
  lateToleranceMinutes: 0,
  workingDaysPerMonth: 22,
  overtimeDivisor: 173,
  overtimeMultiplier1: 1.5,
  overtimeMultiplier2: 2,
  overtimeFirstHourMinutes: 60,
  lateDeductionPerDay: 10000,
  alphaDeductionPerDay: 22,
  annualLeaveQuota: 12,
  pphBiayaJabatanPercent: 5,
  pphBiayaJabatanMaxAnnual: 6000000,
  // Lapisan PKP s.d. 60 jt, 250 jt, 500 jt, 5 M, > 5 M (UU HPP)
  pphTariffBrackets: [60000000, 250000000, 500000000, 5000000000, 0],
  pphRates: [0.05, 0.15, 0.25, 0.3, 0.35],
  companyName: 'PT Nusantara Digital Mandiri',
  companyAddress: 'Jl. Teknologi Raya No. 45, Kawasan Bisnis Sudirman, Jakarta Selatan 12190',
  companyPhone: '(021) 555-0123',
  companyEmail: 'hrd@nusantaradigital.co.id',
  companyLogoText: 'ND',
  signerName: 'Siti Rahmawati',
  signerTitle: 'Manajer Sumber Daya Manusia',
};

/** PTKP tahunan (UU HPP) — disimpan tetap di kode karena bagian standar peraturan pajak. */
export const PTKP_OPTIONS: { code: string; label: string; annual: number }[] = [
  { code: 'TK/0', label: 'Tidak Kawin, 0 Tanggungan', annual: 54000000 },
  { code: 'TK/1', label: 'Tidak Kawin, 1 Tanggungan', annual: 58500000 },
  { code: 'TK/2', label: 'Tidak Kawin, 2 Tanggungan', annual: 63000000 },
  { code: 'TK/3', label: 'Tidak Kawin, 3 Tanggungan', annual: 67500000 },
  { code: 'K/0', label: 'Kawin, 0 Tanggungan', annual: 58500000 },
  { code: 'K/1', label: 'Kawin, 1 Tanggungan', annual: 63000000 },
  { code: 'K/2', label: 'Kawin, 2 Tanggungan', annual: 67500000 },
  { code: 'K/3', label: 'Kawin, 3 Tanggungan', annual: 72000000 },
];

export function getPtkpAnnual(code: string): number {
  return PTKP_OPTIONS.find((p) => p.code === code)?.annual ?? PTKP_OPTIONS[0]!.annual;
}

function serialize(value: unknown, unit: SettingMeta['unit']): string {
  if (unit === 'json') return JSON.stringify(value);
  return String(value ?? '');
}

function deserialize(raw: string, meta: SettingMeta): unknown {
  switch (meta.unit) {
    case 'number':
    case 'money':
    case 'percent':
      return Number(raw);
    case 'json':
      try {
        return JSON.parse(raw);
      } catch {
        return [];
      }
    default:
      return raw;
  }
}

interface SettingRow extends RowDataPacket {
  setting_key: string;
  setting_value: string;
}

/** Pemetaan dbKey (snake_case) → key (camelCase) untuk membaca pengaturan */
const META_BY_DB_KEY = new Map<string, SettingMeta>(SETTING_META.map((m) => [m.dbKey, m]));

/** Ambil seluruh pengaturan aplikasi (merge dengan default). */
export async function getSettings(exec?: Parameters<typeof query>[2]): Promise<AppSettings> {
  const rows = await query<SettingRow>('SELECT setting_key, setting_value FROM settings', [], exec);
  const result: AppSettings = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    const meta = META_BY_DB_KEY.get(row.setting_key);
    if (!meta) continue;
    (result as unknown as Record<string, unknown>)[meta.key] = deserialize(row.setting_value, meta);
  }
  return result;
}

export const settingsUpdateSchema = z
  .object({
    workStartTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam masuk HH:MM'),
    workEndTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Format jam pulang HH:MM'),
    lateToleranceMinutes: z.number().int().min(0).max(240),
    workingDaysPerMonth: z.number().int().min(1).max(31),
    overtimeDivisor: z.number().gt(0).max(500),
    overtimeMultiplier1: z.number().min(0).max(10),
    overtimeMultiplier2: z.number().min(0).max(10),
    overtimeFirstHourMinutes: z.number().int().min(1).max(600),
    lateDeductionPerDay: z.number().min(0).max(100000000),
    alphaDeductionPerDay: z.number().gt(0).max(31),
    annualLeaveQuota: z.number().int().min(0).max(365),
    pphBiayaJabatanPercent: z.number().min(0).max(100),
    pphBiayaJabatanMaxAnnual: z.number().min(0).max(1000000000),
    pphTariffBrackets: z.array(z.number().min(0)).min(1).max(10),
    pphRates: z.array(z.number().min(0).max(1)).min(1).max(10),
    companyName: z.string().trim().min(1, 'Nama perusahaan wajib diisi').max(150),
    companyAddress: z.string().trim().max(300),
    companyPhone: z.string().trim().max(50),
    companyEmail: z.string().trim().max(150),
    companyLogoText: z.string().trim().min(1).max(4, 'Maksimal 4 huruf'),
    signerName: z.string().trim().min(1, 'Nama penandatangan wajib diisi').max(150),
    signerTitle: z.string().trim().max(150),
  })
  .partial();

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;

/** Validasi lintas field untuk aturan perhitungan */
export function validateSettings(s: AppSettings): void {
  if (s.workStartTime >= s.workEndTime) {
    throw badRequest('Jam pulang harus lebih besar dari jam masuk');
  }
  if (s.pphTariffBrackets.length !== s.pphRates.length) {
    throw badRequest('Jumlah lapisan batas PKP harus sama dengan jumlah tarif PPh');
  }
  // Batas lapisan harus menaik; nilai 0 hanya boleh di lapisan terakhir (tak terhingga)
  for (let i = 0; i < s.pphTariffBrackets.length; i++) {
    const b = s.pphTariffBrackets[i]!;
    if (i < s.pphTariffBrackets.length - 1) {
      if (b <= 0) throw badRequest('Hanya lapisan terakhir yang boleh bernilai 0 (tak terhingga)');
      if (i > 0 && b <= s.pphTariffBrackets[i - 1]!) throw badRequest('Batas lapisan PKP harus menaik');
    }
  }
}

/**
 * Simpan perubahan pengaturan. Mencatat riwayat ke settings_history untuk nilai yang berubah.
 */
export async function updateSettings(
  patch: SettingsUpdateInput,
  userId: number | null,
): Promise<AppSettings> {
  const current = await getSettings();
  const next: AppSettings = { ...current };

  for (const meta of SETTING_META) {
    const incoming = (patch as Record<string, unknown>)[meta.key];
    if (incoming === undefined) continue;
    (next as unknown as Record<string, unknown>)[meta.key] = incoming;
  }
  validateSettings(next);

  await withTransaction(async (conn) => {
    for (const meta of SETTING_META) {
      const incoming = (patch as Record<string, unknown>)[meta.key];
      if (incoming === undefined) continue;
      const oldRaw = serialize(current[meta.key], meta.unit);
      const newRaw = serialize(incoming, meta.unit);
      if (oldRaw === newRaw) continue;

      await execute(
        `INSERT INTO settings (setting_key, setting_value, updated_by, updated_at)
         VALUES (?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by), updated_at = VALUES(updated_at)`,
        [meta.dbKey, newRaw, userId, nowDateTime()],
        conn,
      );
      await execute(
        `INSERT INTO settings_history (setting_key, old_value, new_value, changed_by) VALUES (?, ?, ?, ?)`,
        [meta.dbKey, oldRaw, newRaw, userId],
        conn,
      );
    }
  });

  return getSettings();
}

interface HistoryRow extends RowDataPacket {
  id: number;
  setting_key: string;
  old_value: string | null;
  new_value: string | null;
  changed_by: number | null;
  changed_by_name: string | null;
  changed_at: string;
}

export interface SettingHistoryItem {
  id: number;
  key: string;
  label: string;
  oldValue: string;
  newValue: string;
  oldDisplay: string;
  newDisplay: string;
  changedBy: string;
  changedAt: string;
}

function displayValue(meta: SettingMeta, raw: string | null): string {
  if (raw === null) return '-';
  if (meta.unit === 'money') return formatRupiah(Number(raw));
  if (meta.unit === 'percent') return `${raw}%`;
  if (meta.unit === 'json') {
    try {
      const arr = JSON.parse(raw) as number[];
      return arr.map((n) => (meta.key === 'pphRates' ? `${n * 100}%` : formatRupiah(n).replace('Rp ', ''))).join(', ');
    } catch {
      return raw;
    }
  }
  return raw;
}

export async function getSettingsHistory(limit = 50): Promise<SettingHistoryItem[]> {
  const rows = await query<HistoryRow>(
    `SELECT h.id, h.setting_key, h.old_value, h.new_value, h.changed_by, u.name AS changed_by_name, h.changed_at
     FROM settings_history h
     LEFT JOIN users u ON u.id = h.changed_by
     ORDER BY h.id DESC
     LIMIT ?`,
    [limit],
  );
  return rows.map((r) => {
    const meta = META_BY_DB_KEY.get(r.setting_key);
    const label = meta?.label ?? r.setting_key;
    return {
      id: r.id,
      key: r.setting_key,
      label,
      oldValue: r.old_value ?? '',
      newValue: r.new_value ?? '',
      oldDisplay: meta ? displayValue(meta, r.old_value) : (r.old_value ?? '-'),
      newDisplay: meta ? displayValue(meta, r.new_value) : (r.new_value ?? '-'),
      changedBy: r.changed_by_name || 'Sistem',
      changedAt: r.changed_at,
    };
  });
}

/** Inisialisasi pengaturan default bila tabel kosong (dipanggil seed / start). */
export async function seedDefaultSettings(userId: number | null = null): Promise<void> {
  const existing = await queryOne<RowDataPacket>('SELECT COUNT(*) AS c FROM settings');
  if (existing && Number(existing.c) > 0) {
    // lengkapi key yang belum ada
  }
  for (const meta of SETTING_META) {
    const row = await queryOne<SettingRow>('SELECT setting_key FROM settings WHERE setting_key = ?', [meta.dbKey]);
    if (row) continue;
    await execute('INSERT INTO settings (setting_key, setting_value, updated_by) VALUES (?, ?, ?)', [
      meta.dbKey,
      serialize(DEFAULT_SETTINGS[meta.key], meta.unit),
      userId,
    ]);
  }
}

export function getSettingMeta(): SettingMeta[] {
  return SETTING_META;
}
