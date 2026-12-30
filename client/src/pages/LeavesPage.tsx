import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, Plus, Check, X, Trash2, Search, Clock3, CheckCircle2, CircleSlash, CalendarOff, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { Employee, LeaveRequest } from '../lib/types';
import { formatDate, formatDateTime, monthOptions, STATUS_LABEL } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';

interface LeavesResponse {
  items: LeaveRequest[];
  summary: { pending: number; approved: number; rejected: number; cancelled: number };
  balance: { year: number; quota: number; used: number; remaining: number } | null;
}

const TYPE_LABEL: Record<string, string> = { cuti: 'Cuti Tahunan', izin: 'Izin', sakit: 'Sakit' };

export default function LeavesPage() {
  const { user } = useAuth();
  const isEmployee = user?.role === 'karyawan';
  const [data, setData] = useState<LeavesResponse | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const now = new Date();
  const [createOpen, setCreateOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [leaveType, setLeaveType] = useState<'cuti' | 'izin' | 'sakit'>('cuti');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const [reviewTarget, setReviewTarget] = useState<{ leave: LeaveRequest; action: 'approve' | 'reject' } | null>(null);
  const [reviewNotes, setReviewNotes] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<LeaveRequest | null>(null);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [leaves, emps] = await Promise.all([
        api<LeavesResponse>('/leaves', { query: { status: statusFilter || undefined } }),
        isEmployee ? Promise.resolve([]) : api<Employee[]>('/employees?status=aktif'),
      ]);
      setData(leaves);
      setEmployees(emps);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, isEmployee]);

  useEffect(() => { void load(); }, [load]);

  const items = data?.items ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((l) => !q || `${l.employeeName} ${l.employeeCode} ${l.reason} ${l.departmentName}`.toLowerCase().includes(q));
  }, [items, search]);

  function openCreate() {
    setEmployeeId(employees[0] ? String(employees[0].id) : '');
    setLeaveType('cuti');
    setStartDate('');
    setEndDate('');
    setReason('');
    setCreateOpen(true);
  }

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!isEmployee && !employeeId) return toast.error('Pilih karyawan');
    if (!startDate || !endDate) return toast.error('Tanggal mulai dan selesai wajib diisi');
    if (endDate < startDate) return toast.error('Tanggal selesai tidak boleh lebih awal');
    if (reason.trim().length < 3) return toast.error('Alasan minimal 3 karakter');
    setSaving(true);
    try {
      const body: Record<string, unknown> = { leaveType, startDate, endDate, reason: reason.trim() };
      if (!isEmployee) body.employeeId = Number(employeeId);
      await api('/leaves', { method: 'POST', body });
      toast.success('Pengajuan berhasil dikirim dan menunggu persetujuan');
      setCreateOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function submitReview() {
    if (!reviewTarget) return;
    setReviewing(true);
    try {
      await api(`/leaves/${reviewTarget.leave.id}/review`, {
        method: 'POST',
        body: { action: reviewTarget.action, reviewNotes: reviewNotes.trim() },
      });
      toast.success(reviewTarget.action === 'approve' ? 'Pengajuan disetujui & absensi otomatis tercatat' : 'Pengajuan ditolak');
      setReviewTarget(null);
      setReviewNotes('');
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setReviewing(false);
    }
  }

  async function submitCancel() {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await api(`/leaves/${cancelTarget.id}/cancel`, { method: 'POST' });
      toast.success('Pengajuan dibatalkan');
      setCancelTarget(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCancelling(false);
    }
  }

  const summary = data?.summary;
  const bal = data?.balance;

  // hitung khusus info (bukan validasi final)
  const balUsed = bal?.used ?? 0;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Cuti & Izin"
        description={isEmployee ? 'Ajukan cuti tahunan, izin, atau sakit. Pengajuan yang disetujui otomatis tercatat sebagai absensi.' : 'Tinjau dan setujui pengajuan cuti/izin karyawan. Pengajuan yang disetujui otomatis membuat data absensi.'}
        icon={<CalendarDays size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={openCreate}>Ajukan Cuti / Izin</Button>}
      />

      {isEmployee && bal && (
        <Card className="mb-4" padding="p-5">
          <div className="flex flex-wrap items-center gap-6">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><CalendarOff size={22} /></div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Sisa Kuota Cuti {bal.year}</div>
              <div className="num text-2xl font-extrabold text-ink-900">{bal.remaining} <span className="text-sm font-semibold text-ink-400">/ {bal.quota} hari</span></div>
            </div>
            <div className="flex-1">
              <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${bal.quota ? (balUsed / bal.quota) * 100 : 0}%` }} />
              </div>
              <div className="mt-1.5 text-[11px] text-ink-500">Terpakai {balUsed} hari dari kuota {bal.quota} hari. Cuti yang disetujui otomatis mengurangi kuota; izin/sakit tidak mengurangi kuota cuti.</div>
            </div>
          </div>
        </Card>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Menunggu', v: summary?.pending ?? 0, icon: Clock3, tone: 'bg-amber-50 text-amber-700' },
          { l: 'Disetujui', v: summary?.approved ?? 0, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-700' },
          { l: 'Ditolak', v: summary?.rejected ?? 0, icon: X, tone: 'bg-red-50 text-red-700' },
          { l: 'Dibatalkan', v: summary?.cancelled ?? 0, icon: CircleSlash, tone: 'bg-ink-100 text-ink-500' },
        ].map((s) => (
          <Card key={s.l} padding="p-4" className="flex items-center gap-3">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.tone}`}><s.icon size={18} /></div>
            <div><div className="num text-lg font-extrabold text-ink-900">{s.v}</div><div className="text-[11px] font-semibold text-ink-500">{s.l}</div></div>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          {!isEmployee && (
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <Input placeholder="Cari karyawan atau alasan..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
          )}
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[150px]">
            <option value="">Semua Status</option>
            {['pending', 'approved', 'rejected', 'cancelled'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          <span className="ml-auto text-xs text-ink-500">{filtered.length} pengajuan</span>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState
            icon={<CalendarDays size={24} />}
            title="Belum ada pengajuan"
            description={isEmployee ? 'Ajukan cuti atau izin dengan menekan tombol di kanan atas.' : 'Pengajuan dari karyawan akan muncul di sini.'}
            action={<Button icon={<Plus size={16} />} onClick={openCreate}>Ajukan Cuti / Izin</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  {!isEmployee && <th className="px-4 py-3">Karyawan</th>}
                  <th className="px-4 py-3">Jenis</th>
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3 text-center">Hari Kerja</th>
                  <th className="px-4 py-3">Alasan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Ditinjau</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((l) => (
                  <tr key={l.id} className="transition hover:bg-brand-50/30">
                    {!isEmployee && (
                      <td className="px-4 py-3">
                        <div className="font-semibold text-ink-900">{l.employeeName}</div>
                        <div className="text-[11px] text-ink-400">{l.employeeCode} · {l.departmentName}</div>
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <Badge tone={l.leaveType === 'cuti' ? 'info' : l.leaveType === 'sakit' ? 'purple' : 'brand'}>{TYPE_LABEL[l.leaveType]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-700">
                      {formatDate(l.startDate, { short: true })}
                      {l.startDate !== l.endDate ? ` – ${formatDate(l.endDate, { short: true })}` : ''}
                    </td>
                    <td className="num px-4 py-3 text-center">{l.days}</td>
                    <td className="max-w-[220px] px-4 py-3 text-xs text-ink-600" title={l.reason}><div className="line-clamp-2">{l.reason}</div></td>
                    <td className="px-4 py-3"><Badge tone={statusTone(l.status)} dot>{STATUS_LABEL[l.status]}</Badge></td>
                    <td className="px-4 py-3 text-[11px] text-ink-500">
                      {l.reviewerName ? (
                        <>
                          <div>{l.reviewerName}</div>
                          <div>{formatDateTime(l.reviewedAt)}</div>
                          {l.reviewNotes && <div className="italic text-ink-400">“{l.reviewNotes}”</div>}
                        </>
                      ) : '-'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        {l.status === 'pending' && !isEmployee && (
                          <>
                            <Button size="sm" icon={<Check size={14} />} onClick={() => { setReviewTarget({ leave: l, action: 'approve' }); setReviewNotes(''); }}>Setujui</Button>
                            <Button size="sm" variant="outline" icon={<X size={14} />} onClick={() => { setReviewTarget({ leave: l, action: 'reject' }); setReviewNotes(''); }}>Tolak</Button>
                          </>
                        )}
                        {l.status === 'pending' && isEmployee && (
                          <Button size="sm" variant="outline" icon={<Trash2 size={14} />} onClick={() => setCancelTarget(l)}>Batalkan</Button>
                        )}
                        {l.status !== 'pending' && <span className="px-2 text-xs text-ink-400">—</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal ajukan */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Ajukan Cuti / Izin"
        subtitle={isEmployee ? 'Pengajuan Anda akan ditinjau HRD' : 'Ajukan atas nama karyawan tertentu'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="leave-form" loading={saving}>Kirim Pengajuan</Button>
          </>
        }
      >
        <form id="leave-form" onSubmit={submitCreate} className="space-y-4">
          {!isEmployee && (
            <Field label="Karyawan" required>
              <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required>
                <option value="">Pilih karyawan</option>
                {employees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Jenis Pengajuan" required>
            <Select value={leaveType} onChange={(e) => setLeaveType(e.target.value as typeof leaveType)}>
              <option value="cuti">Cuti Tahunan (mengurangi kuota)</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tanggal Mulai" required>
              <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
            </Field>
            <Field label="Tanggal Selesai" required>
              <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} min={startDate} required />
            </Field>
          </div>
          <Field label="Alasan" required>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Tuliskan alasan pengajuan" required />
          </Field>
          <div className="rounded-xl bg-ink-50 px-4 py-3 text-xs leading-relaxed text-ink-500">
            Jumlah hari dihitung otomatis berdasarkan hari kerja (Senin–Jumat). Pengajuan yang disetujui akan otomatis mengisi data absensi untuk setiap hari kerja tersebut.
            {isEmployee && bal && leaveType === 'cuti' && startDate && endDate && (
              <div className="mt-1.5 font-semibold text-brand-700">
                Sisa kuota cuti Anda saat ini: {bal.remaining} hari ({bal.year})
              </div>
            )}
          </div>
        </form>
      </Modal>

      {/* Modal review */}
      <Modal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        title={reviewTarget?.action === 'approve' ? 'Setujui Pengajuan?' : 'Tolak Pengajuan?'}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setReviewTarget(null)} disabled={reviewing}>Batal</Button>
            <Button variant={reviewTarget?.action === 'approve' ? 'primary' : 'danger'} loading={reviewing} onClick={() => void submitReview()}>
              {reviewTarget?.action === 'approve' ? 'Ya, setujui' : 'Ya, tolak'}
            </Button>
          </>
        }
      >
        {reviewTarget && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl bg-ink-50 p-4">
              <div className="font-bold text-ink-900">{reviewTarget.leave.employeeName}</div>
              <div className="mt-1 text-xs text-ink-500">
                {TYPE_LABEL[reviewTarget.leave.leaveType]} · {formatDate(reviewTarget.leave.startDate)} – {formatDate(reviewTarget.leave.endDate)} · {reviewTarget.leave.days} hari kerja
              </div>
              <div className="mt-2 text-xs italic text-ink-600">“{reviewTarget.leave.reason}”</div>
            </div>
            {reviewTarget.action === 'approve' && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/60 px-4 py-3 text-xs text-brand-800">
                Menyetujui akan otomatis membuat {reviewTarget.leave.days} catatan absensi berstatus <b>{reviewTarget.leave.leaveType}</b>
                {reviewTarget.leave.leaveType === 'cuti' ? ' dan mengurangi kuota cuti karyawan.' : '.'}
              </div>
            )}
            <Field label={reviewTarget.action === 'approve' ? 'Catatan Persetujuan' : 'Alasan Penolakan'} hint="Opsional">
              <Textarea value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} placeholder="Tambahkan catatan..." />
            </Field>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(cancelTarget)}
        title="Batalkan Pengajuan?"
        message={<span>Pengajuan {cancelTarget ? TYPE_LABEL[cancelTarget.leaveType] : ''} tanggal <b>{cancelTarget ? formatDate(cancelTarget.startDate) : ''}</b> akan dibatalkan dan tidak dapat dikembalikan.</span>}
        confirmLabel="Batalkan pengajuan"
        loading={cancelling}
        onConfirm={() => void submitCancel()}
        onClose={() => setCancelTarget(null)}
      />
      <div className="mt-4 flex items-center gap-2 text-[11px] text-ink-400">
        <UserRound size={13} /> Tahun berjalan {now.getFullYear()}
      </div>
    </div>
  );
}

export { monthOptions };
