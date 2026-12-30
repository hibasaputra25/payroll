import { useCallback, useEffect, useState } from 'react';
import { ScrollText, Search, ChevronLeft, ChevronRight, Globe, Activity } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { AuditLog } from '../lib/types';
import { formatDateTime, formatTimeAgo } from '../lib/format';
import { Avatar, Badge, Button, Card, EmptyState, Input, PageHeader, Select, Spinner } from '../components/ui';

const ACTION_TONE: Record<string, 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'neutral' | 'purple'> = {
  login: 'success',
  'login.failed': 'danger',
  logout: 'neutral',
  'payroll.create': 'brand',
  'payroll.finalize': 'brand',
  'payroll.pay': 'success',
  'payroll.recalculate': 'info',
  'payroll.bonus.add': 'info',
  'settings.update': 'warning',
  'user.create': 'purple',
  'user.update': 'purple',
  'user.delete': 'danger',
  'user.reset_password': 'warning',
  'leave.approve': 'success',
  'leave.reject': 'danger',
};

function actionTone(action: string): 'success' | 'warning' | 'danger' | 'info' | 'brand' | 'neutral' | 'purple' {
  if (ACTION_TONE[action]) return ACTION_TONE[action]!;
  if (action.startsWith('login')) return 'success';
  if (action.startsWith('settings')) return 'warning';
  if (action.startsWith('user')) return 'purple';
  if (action.startsWith('payroll')) return 'brand';
  if (action.includes('delete') || action.includes('reject')) return 'danger';
  return 'neutral';
}

export default function AuditLogsPage() {
  const [items, setItems] = useState<AuditLog[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ items: AuditLog[]; total: number; actions: string[] }>('/audit-logs', {
        query: { search: search.trim() || undefined, action: action || undefined, page, pageSize },
      });
      setItems(res.items);
      setTotal(res.total);
      setActions(res.actions);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [search, action, page]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Audit Log Aktivitas"
        description="Jejak seluruh aktivitas penting pengguna: login, perubahan master data, penggajian, pengaturan, dan lainnya."
        icon={<ScrollText size={20} />}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Card padding="p-4" className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700"><Activity size={18} /></div>
          <div><div className="num text-lg font-extrabold text-ink-900">{total}</div><div className="text-[11px] font-semibold text-ink-500">Total aktivitas tercatat</div></div>
        </Card>
        <Card padding="p-4" className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-violet-50 text-violet-600"><ScrollText size={18} /></div>
          <div><div className="num text-lg font-extrabold text-ink-900">{actions.length}</div><div className="text-[11px] font-semibold text-ink-500">Jenis aksi berbeda</div></div>
        </Card>
        <Card padding="p-4" className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-600"><Globe size={18} /></div>
          <div><div className="num text-lg font-extrabold text-ink-900">Halaman {page}/{totalPages}</div><div className="text-[11px] font-semibold text-ink-500">{pageSize} baris per halaman</div></div>
        </Card>
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari pengguna, deskripsi, entitas..." value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} className="pl-10" />
          </div>
          <Select value={action} onChange={(e) => { setAction(e.target.value); setPage(1); }} className="min-w-[190px]">
            <option value="">Semua Aksi</option>
            {actions.map((a) => <option key={a} value={a}>{a}</option>)}
          </Select>
          <span className="ml-auto text-xs text-ink-500">{total} aktivitas</span>
        </div>

        {loading ? <Spinner /> : items.length === 0 ? (
          <EmptyState icon={<ScrollText size={24} />} title="Tidak ada log aktivitas" description="Aktivitas pengguna akan tercatat secara otomatis di sini." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Entitas</th>
                  <th className="px-4 py-3">Deskripsi</th>
                  <th className="px-4 py-3">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {items.map((l) => (
                  <tr key={l.id} className="transition hover:bg-brand-50/30">
                    <td className="whitespace-nowrap px-4 py-3">
                      <div className="text-xs font-semibold text-ink-900">{formatDateTime(l.createdAt)}</div>
                      <div className="text-[11px] text-ink-400">{formatTimeAgo(l.createdAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={l.userName} size="sm" />
                        <div>
                          <div className="text-xs font-bold text-ink-900">{l.userName}</div>
                          <div className="text-[11px] uppercase text-ink-400">{l.userRole || 'sistem'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><Badge tone={actionTone(l.action)}>{l.action}</Badge></td>
                    <td className="px-4 py-3 text-xs text-ink-500">{l.entity ? `${l.entity}${l.entityId ? ` #${l.entityId}` : ''}` : '-'}</td>
                    <td className="max-w-[340px] px-4 py-3 text-xs text-ink-700"><div className="line-clamp-2">{l.description || '-'}</div></td>
                    <td className="px-4 py-3 font-mono text-[11px] text-ink-400">{l.ipAddress || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {total > pageSize && (
          <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3">
            <span className="text-xs text-ink-500">Menampilkan {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} dari {total}</span>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} icon={<ChevronLeft size={15} />}>Sebelumnya</Button>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Berikutnya <ChevronRight size={15} /></Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
