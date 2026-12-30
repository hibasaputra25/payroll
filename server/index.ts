import { config, dbConfig } from './config.js';
import { createApp } from './app.js';
import { ensureDatabaseExists, migrate } from './migrate.js';
import { seedIfEmpty } from './seed.js';

/**
 * Mencatat nama variabel environment database yang tersedia (bukan nilainya, agar rahasia
 * tidak bocor ke log). Sangat membantu saat mendiagnosis kegagalan koneksi di cloud.
 */
function logDbEnvPresence(): void {
  const keys = [
    'DATABASE_URL', 'MYSQL_URL',
    'DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME',
    'MYSQLHOST', 'MYSQLPORT', 'MYSQLUSER', 'MYSQLPASSWORD', 'MYSQLDATABASE',
  ];
  const present = keys.filter((k) => (process.env[k] ?? '') !== '');
  console.log(`[env] variabel database terdeteksi: ${present.length ? present.join(', ') : '(tidak ada)'}`);
  console.log(`[env] target koneksi: ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
  if (process.env.NODE_ENV === 'production') {
    const ignored = ['DB_HOST', 'DB_PORT', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'].filter(
      (k) => (process.env[k] ?? '') !== '',
    );
    if (ignored.length) {
      console.log(`[env] diabaikan di production (memakai MYSQL*/DATABASE_URL): ${ignored.join(', ')}`);
    }
  }
  if (present.length === 0) {
    console.error(
      '[env] PERINGATAN: tidak ada variabel database sama sekali — aplikasi akan memakai default ' +
        'lokal (127.0.0.1:3306). Di Railway, tambahkan variabel MYSQLHOST/MYSQLPORT/MYSQLUSER/' +
        'MYSQLPASSWORD/MYSQLDATABASE (lihat docs/DEPLOY-RAILWAY.md).',
    );
  }
}

/** Kode error yang berarti database belum siap / belum bisa dijangkau (bisa dicoba ulang). */
const RETRYABLE_DB_ERRORS = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNRESET',
  'EHOSTUNREACH',
  'EPIPE',
]);

function isRetryableDbError(err: unknown): boolean {
  const code = String((err as { code?: string })?.code ?? '');
  if (RETRYABLE_DB_ERRORS.has(code)) return true;
  // MySQL/MariaDB: 1045 = akses ditolak (kredensial salah — tidak perlu diulang),
  // 2002/2003 = tidak bisa konek ke server (layak diulang saat startup).
  return code === '2002' || code === '2003' || /ECONNREFUSED|ETIMEDOUT/.test(String((err as Error)?.message ?? ''));
}

/**
 * Menjalankan tugas yang butuh database, dengan percobaan ulang. Di lingkungan cloud
 * (mis. Railway), service MySQL bisa belum siap saat container aplikasi mulai.
 */
async function withDbRetry<T>(label: string, fn: () => Promise<T>, attempts = 12, delayMs = 5000): Promise<T> {
  let lastErr: unknown;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isRetryableDbError(err) || i === attempts) throw err;
      console.error(`[db] ${label} gagal (percobaan ${i}/${attempts}): ${(err as Error)?.message}`);
      console.error(`[db] menunggu ${Math.round(delayMs / 1000)} detik lalu mencoba lagi...`);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastErr;
}

async function main() {
  logDbEnvPresence();
  await withDbRetry('koneksi database', () => ensureDatabaseExists());
  await withDbRetry('migrasi database', () => migrate());
  const seeded = await withDbRetry('seed data contoh', () => seedIfEmpty());
  if (seeded) console.log('Database kosong terdeteksi — data contoh berhasil di-seed.');

  const app = createApp();
  // Bind ke 0.0.0.0 agar bisa dijangkau dari luar container / platform cloud.
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`SipGaji API berjalan di http://localhost:${config.port}`);
    console.log(`Database: ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
  });
}

main().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  const code = String(err?.code ?? '');
  if (code.includes('ECONNREFUSED') || code === 'ENOTFOUND' || code === 'ETIMEDOUT') {
    console.error(
      '\nDatabase tidak dapat dihubungi.\n' +
        '  • Lokal (XAMPP): buka XAMPP Control Panel lalu Start MySQL.\n' +
        '  • Railway: service aplikasi TIDAK otomatis mewarisi variabel MySQL. Tambahkan di\n' +
        '    tab Variables service aplikasi:\n' +
        '      MYSQLHOST, MYSQLPORT, MYSQLUSER, MYSQLPASSWORD, MYSQLDATABASE\n' +
        '    atau gunakan Reference Variable: klik Variables → New Variable → Add Reference →\n' +
        '    pilih service MySQL → MYSQLHOST (ulangi untuk kelima variabel).\n' +
        '    Lihat docs/DEPLOY-RAILWAY.md.',
    );
  } else if (code === 'ER_ACCESS_DENIED_ERROR' || code === '1045') {
    console.error('\nKredensial database ditolak. Periksa kembali MYSQLUSER/MYSQLPASSWORD yang dipakai.');
  }
  process.exit(1);
});
