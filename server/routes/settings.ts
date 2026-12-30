import { Router } from 'express';
import { query, type RowDataPacket } from '../db.js';
import { badRequest } from '../http.js';
import { auditLog } from '../services/audit.js';
import {
  getSettings,
  getSettingsHistory,
  getSettingMeta,
  PTKP_OPTIONS,
  settingsUpdateSchema,
  updateSettings,
} from '../services/settings.js';
import { formatRupiah } from '../utils/date.js';

export function settingsRouter(): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const settings = await getSettings();
    res.json({
      settings,
      meta: getSettingMeta(),
      ptkpOptions: PTKP_OPTIONS,
      defaults: {
        lateDeductionPerDayFormatted: formatRupiah(settings.lateDeductionPerDay),
      },
    });
  });

  router.put('/', async (req, res) => {
    const patch = settingsUpdateSchema.parse(req.body ?? {});
    const updated = await updateSettings(patch, req.user?.id ?? null);
    const changedKeys = Object.keys(patch);
    await auditLog({
      action: 'settings.update',
      entity: 'settings',
      description: `Mengubah pengaturan: ${changedKeys.join(', ').slice(0, 200)}`,
    }, req);
    res.json({ settings: updated, message: 'Pengaturan berhasil disimpan' });
  });

  router.get('/history', async (req, res) => {
    const limit = Math.min(200, Number(req.query.limit) || 50);
    res.json({ items: await getSettingsHistory(limit) });
  });

  router.get('/public', async (_req, res) => {
    const s = await getSettings();
    res.json({
      companyName: s.companyName,
      companyAddress: s.companyAddress,
      companyPhone: s.companyPhone,
      companyEmail: s.companyEmail,
      companyLogoText: s.companyLogoText,
      signerName: s.signerName,
      signerTitle: s.signerTitle,
      workStartTime: s.workStartTime,
      workEndTime: s.workEndTime,
      annualLeaveQuota: s.annualLeaveQuota,
    });
  });

  return router;
}

export function auditRouter(): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(5, Number(req.query.pageSize) || 20));
    const where: string[] = [];
    const params: unknown[] = [];
    const { search, action, userId, from, to } = req.query;

    if (typeof search === 'string' && search.trim()) {
      where.push('(user_name LIKE ? OR description LIKE ? OR entity LIKE ? OR action LIKE ?)');
      const q = `%${search.trim()}%`;
      params.push(q, q, q, q);
    }
    if (typeof action === 'string' && action) {
      where.push('action LIKE ?');
      params.push(`${action}%`);
    }
    if (userId) {
      where.push('user_id = ?');
      params.push(Number(userId));
    }
    if (typeof from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(from)) {
      where.push('created_at >= ?');
      params.push(`${from} 00:00:00`);
    }
    if (typeof to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(to)) {
      where.push('created_at <= ?');
      params.push(`${to} 23:59:59`);
    }

    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const totalRow = await queryOneCount(whereSql, params);
    const rows = await query<RowDataPacket>(
      `SELECT id, user_id, user_name, user_role, action, entity, entity_id, description, ip_address, created_at
       FROM audit_logs ${whereSql} ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, (page - 1) * pageSize],
    );

    const actions = await query<RowDataPacket>('SELECT DISTINCT action FROM audit_logs ORDER BY action ASC');

    res.json({
      items: rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        userName: r.user_name || 'Sistem',
        userRole: r.user_role,
        action: r.action,
        entity: r.entity,
        entityId: r.entity_id,
        description: r.description,
        ipAddress: r.ip_address,
        createdAt: r.created_at,
      })),
      total: totalRow,
      page,
      pageSize,
      actions: actions.map((a) => a.action as string),
    });
  });

  return router;
}

async function queryOneCount(whereSql: string, params: unknown[]): Promise<number> {
  const rows = await query<RowDataPacket>(`SELECT COUNT(*) AS c FROM audit_logs ${whereSql}`, params);
  return Number(rows[0]?.c ?? 0);
}

export { badRequest };
