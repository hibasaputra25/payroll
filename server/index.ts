import { config, dbConfig } from './config.js';
import { createApp } from './app.js';
import { ensureDatabaseExists, migrate } from './migrate.js';
import { seedIfEmpty } from './seed.js';

async function main() {
  await ensureDatabaseExists();
  await migrate();
  const seeded = await seedIfEmpty();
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
  if (String(err?.code ?? '').includes('ECONNREFUSED')) {
    console.error(
      '\nDatabase tidak dapat dihubungi. Periksa DB_HOST/DB_PORT/DB_USER/DB_PASSWORD ' +
        '(atau variabel MYSQLHOST/MYSQLPORT/MYSQLUSER/MYSQLPASSWORD/MYSQLDATABASE bila memakai addon MySQL).\n' +
        'Untuk lokal: buka XAMPP Control Panel lalu Start MySQL.',
    );
  }
  process.exit(1);
});
