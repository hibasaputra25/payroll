import 'dotenv/config';
import { ensureDatabaseExists, migrate } from '../migrate.js';
import { reseedDatabase } from '../seed.js';
import { closePool } from '../db.js';
import { dbConfig } from '../config.js';

async function main() {
  console.log(`Menyiapkan database "${dbConfig.database}" di ${dbConfig.host}:${dbConfig.port} ...`);
  await ensureDatabaseExists();
  await migrate();
  console.log('Skema selesai dibuat/diperiksa.');
  console.log('Mengosongkan data lama dan mengisi data contoh ...');
  await reseedDatabase();
  console.log('Seed selesai.');
  console.log('');
  console.log('Akun demo:');
  console.log('  Admin    : admin@sipgaji.id / admin123');
  console.log('  HRD      : hrd@sipgaji.id / hrd123');
  console.log('  Karyawan : karyawan@sipgaji.id / karyawan123');
  await closePool();
}

main().catch(async (err) => {
  console.error('Seed gagal:', err);
  await closePool().catch(() => {});
  process.exit(1);
});
