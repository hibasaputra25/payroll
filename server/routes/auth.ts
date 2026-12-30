import { Router } from 'express';
import { z } from 'zod';
import { jwtConfig, COOKIE_MAX_AGE_MS } from '../config.js';
import {
  cookieOptions,
  currentUser,
  hashPassword,
  requireAuth,
  signToken,
  verifyPassword,
} from '../auth.js';
import { execute, queryOne, type RowDataPacket } from '../db.js';
import { badRequest, unauthorized } from '../http.js';
import { auditLog } from '../services/audit.js';
import { nowDateTime } from '../utils/date.js';

const loginSchema = z.object({
  email: z.string().trim().email('Format email tidak valid'),
  password: z.string().min(1, 'Password wajib diisi'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Password saat ini wajib diisi'),
  newPassword: z.string().min(6, 'Password baru minimal 6 karakter'),
});

interface UserRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  role: 'admin' | 'hrd' | 'karyawan';
  is_active: number;
  employee_id: number | null;
}

export function authRouter(): Router {
  const router = Router();

  router.post('/login', async (req, res) => {
    const { email, password } = loginSchema.parse(req.body ?? {});
    const row = await queryOne<UserRow>('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    if (!row) {
      await auditLog({ action: 'login.failed', entity: 'user', description: `Email tidak terdaftar: ${email}` }, req);
      throw unauthorized('Email atau password salah');
    }
    if (!row.is_active) {
      await auditLog(
        { action: 'login.failed', entity: 'user', entityId: row.id, description: 'Akun dinonaktifkan' },
        req,
      );
      throw unauthorized('Akun Anda sedang dinonaktifkan. Hubungi administrator.');
    }
    const ok = await verifyPassword(password, row.password_hash);
    if (!ok) {
      await auditLog(
        { action: 'login.failed', entity: 'user', entityId: row.id, userId: row.id, userName: row.name, description: 'Password salah' },
        req,
      );
      throw unauthorized('Email atau password salah');
    }

    const user = {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role,
      employeeId: row.employee_id,
    };
    const token = signToken(user);
    res.cookie(jwtConfig.cookieName, token, { ...cookieOptions(), maxAge: COOKIE_MAX_AGE_MS });
    await execute('UPDATE users SET last_login_at = ? WHERE id = ?', [nowDateTime(), row.id]);
    await auditLog({ action: 'login', entity: 'user', entityId: row.id, userId: row.id, userName: row.name, userRole: row.role, description: `${row.name} berhasil login` }, req);
    res.json({ user });
  });

  router.post('/logout', async (req, res) => {
    if (req.user) {
      await auditLog({ action: 'logout', entity: 'user', entityId: req.user.id, description: `${req.user.name} logout` }, req);
    }
    res.clearCookie(jwtConfig.cookieName, cookieOptions());
    res.json({ message: 'Berhasil logout' });
  });

  router.get('/me', requireAuth, async (req, res) => {
    const user = currentUser(req);
    res.json({ user });
  });

  router.post('/change-password', requireAuth, async (req, res) => {
    const user = currentUser(req);
    const { currentPassword, newPassword } = changePasswordSchema.parse(req.body ?? {});
    const row = await queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [user.id]);
    if (!row) throw unauthorized();
    const ok = await verifyPassword(currentPassword, row.password_hash);
    if (!ok) throw badRequest('Password saat ini tidak sesuai');
    if (currentPassword === newPassword) throw badRequest('Password baru tidak boleh sama dengan password lama');
    await execute('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(newPassword), user.id]);
    await auditLog({ action: 'user.change_password', entity: 'user', entityId: user.id, description: 'Mengubah password sendiri' }, req);
    res.json({ message: 'Password berhasil diubah' });
  });

  return router;
}
