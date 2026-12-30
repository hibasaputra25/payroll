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
 * 1. `DATABASE_URL` — satu koneksi utuh (`mysql://user:pass@host:port/db`), bentuk paling umum
 *    di platform cloud.
 * 2. Di production: `MYSQL*` (addon MySQL platform cloud) — `DB_*` DIABAIKAN, agar nilai dev
 *    lokal (`127.0.0.1`) yang tidak sengaja ikut tersalin ke Variables tidak pernah menang.
 * 3. Di lokal/test: `DB_*` eksplisit (DB_HOST/DB_PORT/DB_USER/DB_PASSWORD/DB_NAME).
 * 4. Default lokal (XAMPP: root tanpa password, database `payroll`).
 */
function parseDatabaseUrl(): { host?: string; port?: number; user?: string; password?: string; database?: string } {
  const raw = process.env.DATABASE_URL || process.env.MYSQL_URL;
  if (!raw) return {};
  try {
    const url = new URL(raw);
    if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') return {};
    return {
      host: url.hostname || undefined,
      port: url.port ? Number(url.port) : undefined,
      user: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      database: url.pathname.replace(/^\//, '') || undefined,
    };
  } catch {
    return {};
  }
}

const dbUrl = parseDatabaseUrl();
const isProd = process.env.NODE_ENV === 'production';

/**
 * Ambil nilai dari `DB_*` hanya bila bukan production. Di production `DB_*` diabaikan
 * sepenuhnya supaya setelan pengembangan tidak terbawa ke server publik.
 */
function devDb(value: string | undefined): string | undefined {
  return isProd ? undefined : value;
}

export const dbConfig = {
  rootDir: config.rootDir,
  get host() { return dbUrl.host || devDb(process.env.DB_HOST) || process.env.MYSQLHOST || '127.0.0.1'; },
  get port() { return dbUrl.port ?? num(devDb(process.env.DB_PORT) || process.env.MYSQLPORT, 3306); },
  get user() { return dbUrl.user || devDb(process.env.DB_USER) || process.env.MYSQLUSER || 'root'; },
  get password() { return dbUrl.password ?? devDb(process.env.DB_PASSWORD) ?? process.env.MYSQLPASSWORD ?? ''; },
  get database() { return dbUrl.database || devDb(process.env.DB_NAME) || process.env.MYSQLDATABASE || 'payroll'; },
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
