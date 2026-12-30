import mysql, { type Pool, type PoolConnection, type RowDataPacket, type ResultSetHeader } from 'mysql2/promise';
import { dbConfig, ALL_TABLES } from './config.js';

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: dbConfig.host,
      port: dbConfig.port,
      user: dbConfig.user,
      password: dbConfig.password,
      database: dbConfig.database,
      waitForConnections: true,
      connectionLimit: 10,
      decimalNumbers: true,
      dateStrings: true,
      charset: 'utf8mb4_unicode_ci',
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/** Pool default untuk aplikasi (dapat diganti saat test memakai database terpisah). */
export function setPoolDatabase(database: string): void {
  if (pool) throw new Error('Pool sudah dibuat');
  pool = mysql.createPool({
    host: dbConfig.host,
    port: dbConfig.port,
    user: dbConfig.user,
    password: dbConfig.password,
    database,
    waitForConnections: true,
    connectionLimit: 5,
    decimalNumbers: true,
    dateStrings: true,
    charset: 'utf8mb4_unicode_ci',
  });
}

type Executor = Pick<Pool, 'query' | 'execute'> | Pick<PoolConnection, 'query' | 'execute'>;

export async function query<T extends RowDataPacket = RowDataPacket>(
  sql: string,
  params: unknown[] = [],
  exec?: Executor,
): Promise<T[]> {
  const [rows] = await (exec ?? getPool()).query<T[]>(sql, params);
  return rows;
}

export async function queryOne<T extends RowDataPacket = RowDataPacket>(
  sql: string,
  params: unknown[] = [],
  exec?: Executor,
): Promise<T | null> {
  const rows = await query<T>(sql, params, exec);
  return rows[0] ?? null;
}

export async function execute(
  sql: string,
  params: unknown[] = [],
  exec?: Executor,
): Promise<ResultSetHeader> {
  const [result] = await (exec ?? getPool()).query<ResultSetHeader>(sql, params);
  return result;
}

export async function withTransaction<T>(fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      /* ignore rollback error */
    }
    throw err;
  } finally {
    conn.release();
  }
}

/**
 * Menghapus seluruh tabel di database yang sedang aktif (urutan aman terhadap FK).
 * Dipakai oleh `npm run seed` dan setup database test.
 */
export async function dropAllTables(exec?: Executor): Promise<void> {
  const e = exec ?? getPool();
  await e.query('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of ALL_TABLES) {
    await e.query(`DROP TABLE IF EXISTS \`${table}\``);
  }
  await e.query('SET FOREIGN_KEY_CHECKS = 1');
}

export type { RowDataPacket, ResultSetHeader, PoolConnection };
