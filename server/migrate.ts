import { readFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { dbConfig } from './config.js';
import { getPool, execute } from './db.js';

/**
 * Membuat database jika belum ada (memakai koneksi tanpa `database`).
 */
export async function ensureDatabaseExists(database = dbConfig.database): Promise<void> {
  const conn = await mysql.createConnection({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
  });
  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
    );
  } finally {
    await conn.end();
  }
}

/**
 * Membaca file SQL di folder `sql/` (schema.sql lalu migration tambahan berurutan).
 * File migration: `sql/migrations/001-xxx.sql` dan seterusnya.
 */
function readSchemaFiles(): string[] {
  const sqlDir = path.join(dbConfig.rootDir, 'server', 'sql');
  const files: string[] = [];
  const schemaFile = path.join(sqlDir, 'schema.sql');
  if (existsSync(schemaFile)) files.push(schemaFile);
  const migrationsDir = path.join(sqlDir, 'migrations');
  if (existsSync(migrationsDir)) {
    for (const f of readdirSync(migrationsDir).filter((f) => f.endsWith('.sql')).sort()) {
      files.push(path.join(migrationsDir, f));
    }
  }
  return files;
}

function splitStatements(sql: string): string[] {
  // Hilangkan komentar baris `-- ...` lalu pecah per titik koma.
  const cleaned = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n');
  return cleaned
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Menjalankan seluruh DDL (idempoten dengan IF NOT EXISTS).
 * Panggil setelah database ada.
 */
export async function migrate(): Promise<void> {
  for (const file of readSchemaFiles()) {
    const content = readFileSync(file, 'utf8');
    for (const stmt of splitStatements(content)) {
      await execute(stmt);
    }
  }
}

export async function ensureDir(dir: string): Promise<void> {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

export { getPool };
