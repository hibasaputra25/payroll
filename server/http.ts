import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const badRequest = (message: string, details?: unknown) => new ApiError(400, message, details);
export const unauthorized = (message = 'Anda harus login terlebih dahulu') => new ApiError(401, message);
export const forbidden = (message = 'Anda tidak memiliki akses untuk aksi ini') => new ApiError(403, message);
export const notFound = (message = 'Data tidak ditemukan') => new ApiError(404, message);
export const conflict = (message: string) => new ApiError(409, message);
export const tooManyRequests = (message = 'Terlalu banyak percobaan. Silakan coba lagi beberapa saat lagi.') =>
  new ApiError(429, message);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ message: err.message, details: err.details });
    return;
  }
  if (err instanceof ZodError) {
    const issues = err.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    res.status(422).json({ message: issues[0]?.message || 'Data yang dikirim tidak valid', details: issues });
    return;
  }
  // Duplikat entri MySQL
  const anyErr = err as { code?: string; sqlMessage?: string; message?: string };
  if (anyErr?.code === 'ER_DUP_ENTRY') {
    res.status(409).json({ message: 'Data sudah ada (duplikat)', details: anyErr.sqlMessage });
    return;
  }
  if (anyErr?.code === 'ER_ROW_IS_REFERENCED_2' || anyErr?.code === 'ER_ROW_IS_REFERENCED') {
    res.status(409).json({ message: 'Data masih digunakan oleh data lain sehingga tidak dapat dihapus' });
    return;
  }
  if (anyErr?.code === 'ER_NO_REFERENCED_ROW_2') {
    res.status(400).json({ message: 'Data referensi tidak ditemukan' });
    return;
  }
  console.error('[ERROR]', err);
  res.status(500).json({ message: 'Terjadi kesalahan pada server' });
}

export function parseId(raw: string | undefined, label = 'ID'): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${label} tidak valid`);
  return n;
}

export function paginate<T>(rows: T[], page: number, pageSize: number): { data: T[]; total: number } {
  const start = (page - 1) * pageSize;
  return { data: rows.slice(start, start + pageSize), total: rows.length };
}
