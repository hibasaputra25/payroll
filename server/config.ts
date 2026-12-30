import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const config = {
  rootDir: path.resolve(__dirname, '..'),
  isProd: process.env.NODE_ENV === 'production',
  port: num(process.env.PORT, 3001),
};

/** Konfigurasi database dibaca dinamis agar perubahan env (mis. database test) selalu terlihat. */
export const dbConfig = {
  rootDir: config.rootDir,
  get host() { return process.env.DB_HOST || '127.0.0.1'; },
  get port() { return num(process.env.DB_PORT, 3306); },
  get user() { return process.env.DB_USER || 'root'; },
  get password() { return process.env.DB_PASSWORD || ''; },
  get database() { return process.env.DB_NAME || 'payroll'; },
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
