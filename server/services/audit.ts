import type { Request } from 'express';
import { execute } from '../db.js';

export interface AuditInput {
  action: string;
  entity?: string;
  entityId?: string | number | null;
  description?: string;
  userId?: number | null;
  userName?: string;
  userRole?: string;
  ip?: string;
}

/** Catat aktivitas pengguna ke tabel audit_logs (tidak melempar error ke pemanggil). */
export async function auditLog(input: AuditInput, req?: Request): Promise<void> {
  try {
    const user = req?.user;
    const rawIp =
      input.ip ||
      (req?.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
      req?.ip ||
      req?.socket?.remoteAddress ||
      '';
    const ip = rawIp.replace(/^::ffff:/, '');
    await execute(
      `INSERT INTO audit_logs (user_id, user_name, user_role, action, entity, entity_id, description, ip_address)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.userId ?? user?.id ?? null,
        input.userName ?? user?.name ?? '',
        input.userRole ?? user?.role ?? '',
        input.action,
        input.entity ?? '',
        input.entityId !== undefined && input.entityId !== null ? String(input.entityId) : '',
        (input.description ?? '').slice(0, 255),
        ip.slice(0, 45),
      ],
    );
  } catch (err) {
    console.error('[auditLog] gagal mencatat log:', err);
  }
}
