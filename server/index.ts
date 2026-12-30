import { config, dbConfig } from './config.js';
import { createApp } from './app.js';
import { ensureDatabaseExists, migrate } from './migrate.js';
import { seedIfEmpty } from './seed.js';

async function main() {
  await ensureDatabaseExists();
  await migrate();
  await seedIfEmpty();

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`SipGaji API berjalan di http://localhost:${config.port}`);
    console.log(`Database: ${dbConfig.user}@${dbConfig.host}:${dbConfig.port}/${dbConfig.database}`);
  });
}

main().catch((err) => {
  console.error('Gagal menjalankan server:', err);
  if (String(err?.code ?? '').includes('ECONNREFUSED')) {
    console.error('\nMySQL/MariaDB belum berjalan. Buka XAMPP Control Panel lalu Start MySQL.');
  }
  process.exit(1);
});
