import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { NextFunction, Request, Response } from 'express';
import { dbConfig, jwtConfig, COOKIE_MAX_AGE_MS } from './config.js';
import { queryOne, type RowDataPacket } from './db.js';
import { forbidden, unauthorized } from './http.js';

export type Role = 'admin' | 'hrd' | 'karyawan';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: Role;
  employeeId: number | null;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

interface UserRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  role: Role;
  is_active: number;
  employee_id: number | null;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function signToken(user: AuthUser): string {
  return jwt.sign({ sub: String(user.id), role: user.role }, jwtConfig.secret, {
    expiresIn: jwtConfig.expiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): { sub: string; role: Role } | null {
  try {
    const payload = jwt.verify(token, jwtConfig.secret) as jwt.JwtPayload;
    if (!payload.sub) return null;
    return { sub: String(payload.sub), role: payload.role as Role };
  } catch {
    return null;
  }
}

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: jwtConfig.cookieSecure,
    path: '/',
  };
}

/** Middleware: wajib login. Memuat ulang user dari DB agar status aktif & role selalu terbaru. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.cookies?.[jwtConfig.cookieName] as string | undefined;
    if (!token) throw unauthorized();
    const payload = verifyToken(token);
    if (!payload) throw unauthorized('Sesi Anda telah berakhir, silakan login kembali');

    const row = await queryOne<UserRow>(
      'SELECT id, name, email, role, is_active, employee_id FROM users WHERE id = ?',
      [Number(payload.sub)],
    );
    if (!row) throw unauthorized('Akun tidak ditemukan');
    if (!row.is_active) throw forbidden('Akun Anda sedang dinonaktifkan');

    req.user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      employeeId: row.employee_id,
    };
    next();
  } catch (err) {
    next(err);
  }
}

/** Middleware: batasi berdasarkan role */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(unauthorized());
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(forbidden('Anda tidak memiliki hak akses untuk fitur ini'));
      return;
    }
    next();
  };
}

/** Pastikan user login (helper untuk handler yang membutuhkan req.user) */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
