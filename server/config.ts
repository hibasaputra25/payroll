import path from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Muat `.env` lokal HANYA untuk pengembangan/test, dan TANPA menimpa variabel yang sudah
// ada di environment. Di lingkungan cloud (NODE_ENV=production) file `.env` tidak dimuat
// sama sekali, sehingga variabel dari platform (mis. MYSQLHOST/MYSQLPORT/... dari Railway)
// selalu yang dipakai — bukan nilai dev yang tertinggal di file `.env`.
const envFilePath = path.join(rootDir, '.env');
const isProduction = process.env.NODE_ENV === 'production';
if (!isProduction && existsSync(envFilePath)) {
  const fileEnv = dotenv.parse(readFileSync(envFilePath, 'utf8'));
  for (const [key, value] of Object.entries(fileEnv)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  rootDir: path.resolve(__dirname, '..'),
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 3001),
  /**
   * Batas percobaan login per IP sebelum diblokir sementara.
   * Diperlukan karena aplikasi bisa diakses publik.
   */
  loginRateLimit: {
    max: num(process.env.LOGIN_RATE_LIMIT_MAX, 10),
    windowMs: num(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
  },
};

/**
 * Konfigurasi database dibaca dinamis agar perubahan env (mis. database test) selalu terlihat.
 *
 * Urutan prioritas:
 * 1. `DB_*` eksplisit (lokal / test / konfigurasi manual).
 * 2. `MYSQL*` — disediakan otomatis oleh addon MySQL platform cloud (Railway/Heroku-style).
 * 3. Default lokal (XAMPP: root tanpa password, database `payroll`).
 *
 * `MYSQL*` hanya dipakai bila `DB_*` tidak diset — di cloud tidak ada file `.env` yang
 * di-commit, jadi `DB_*` kosong dan variabel dari platform yang dipakai.
 */
export const dbConfig = {
  rootDir: config.rootDir,
  get host() { return process.env.DB_HOST || process.env.MYSQLHOST || '127.0.0.1'; },
  get port() { return num(process.env.DB_PORT || process.env.MYSQLPORT, 3306); },
  get user() { return process.env.DB_USER || process.env.MYSQLUSER || 'root'; },
  get password() { return process.env.DB_PASSWORD ?? process.env.MYSQLPASSWORD ?? ''; },
  get database() { return process.env.DB_NAME || process.env.MYSQLDATABASE || 'payroll'; },
};

export const jwtConfig = {
  get secret() { return process.env.JWT_SECRET || 'sipgaji-dev-secret-change-me'; },
  get expiresIn() { return process.env.JWT_EXPIRES_IN || '8h'; },
  get cookieName() { return process.env.COOKIE_NAME || 'sipgaji_token'; },
  get cookieSecure() { return process.env.COOKIE_SECURE === 'true'; },
};

export const dbTestName = process.env.DB_TEST_NAME || 'payroll_test';

/** @deprecated gunakan dbConfig / jwtConfig; dipertahankan untuk kompatibilitas. */
export const configCompat = {
  db: dbConfig,
  dbTestName,
  jwtSecret: jwtConfig.secret,
  jwtExpiresIn: jwtConfig.expiresIn,
  cookieName: jwtConfig.cookieName,
  cookieSecure: jwtConfig.cookieSecure,
};

export const COOKIE_MAX_AGE_MS = 8 * 60 * 60 * 1000;

/** Daftar semua tabel sesuai skema MySQL (dipakai untuk drop/truncate saat seed & test). */
export const ALL_TABLES = [
  'audit_logs',
  'settings_history',
  'settings',
  'payroll_bonuses',
  'payroll_item_details',
  'payroll_items',
  'payrolls',
  'leave_balances',
  'leave_requests',
  'holidays',
  'attendance',
  'employee_components',
  'components',
  'users',
  'employees',
  'positions',
  'departments',
] as const;
