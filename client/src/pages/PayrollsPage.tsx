import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BadgeDollarSign, CalendarDays, Plus, Search, ChevronRight, Wallet2, CheckCircle2, Clock4, FilePenLine } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { Payroll } from '../lib/types';
import { currentPeriod, formatDate, formatDateTime, formatRupiah, monthName, monthOptions, STATUS_LABEL } from '../lib/format';
import { Badge, Button, Card, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, statusTone } from '../components/ui';

export default function PayrollsPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<Payroll[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [month, setMonth] = useState(currentPeriod().month);
  const [year, setYear] = useState(currentPeriod().year);
  const [notes, setNotes] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api<Payroll[]>('/payrolls'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => !q || `${p.periodLabel} ${p.status}`.toLowerCase().includes(q));
  }, [items, search]);

  const stats = useMemo(() => ({
    total: items.length,
    draft: items.filter((p) => p.status === 'draft').length,
    final: items.filter((p) => p.status === 'final').length,
    paid: items.filter((p) => p.status === 'paid').length,
    lastNet: items.find((p) => p.status !== 'draft')?.totals?.netTotal ?? 0,
  }), [items]);

  async function submitCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await api<{ payroll: Payroll }>('/payrolls', { method: 'POST', body: { month, year, notes: notes.trim() } });
      toast.success(`Periode ${monthName(month)} ${year} berhasil dibuat & dihitung`);
      setCreateOpen(false);
      setNotes('');
      await load();
      navigate(`/payrolls/${created.payroll.id}`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  const years = Array.from({ length: 5 }, (_, i) => currentPeriod().year - 2 + i);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Penggajian"
        description="Buat periode penggajian bulanan, hitung gaji otomatis, lalu finalisasi dan tandai sudah dibayar."
        icon={<BadgeDollarSign size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>Buat Periode Baru</Button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Total Periode', v: stats.total, icon: CalendarDays, tone: 'bg-brand-50 text-brand-700', sub: 'tersimpan' },
          { l: 'Draft', v: stats.draft, icon: FilePenLine, tone: 'bg-sky-50 text-sky-600', sub: 'masih dapat diubah' },
          { l: 'Final', v: stats.final, icon: Clock4, tone: 'bg-amber-50 text-amber-600', sub: 'menunggu pembayaran' },
          { l: 'Sudah Dibayar', v: stats.paid, icon: CheckCircle2, tone: 'bg-emerald-50 text-emerald-600', sub: 'selesai' },
        ].map((s) => (
          <Card key={s.l} padding="p-4" className="flex items-center gap-3">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.tone}`}><s.icon size={18} /></div>
            <div>
              <div className="num text-lg font-extrabold text-ink-900">{s.v}</div>
              <div className="text-[11px] font-semibold text-ink-500">{s.l}</div>
              <div className="text-[11px] text-ink-400">{s.sub}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari periode..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <span className="ml-auto text-xs text-ink-500">{filtered.length} periode</span>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState
            icon={<BadgeDollarSign size={24} />}
            title="Belum ada periode penggajian"
            description="Buat periode penggajian bulanan. Sistem akan menghitung gaji semua karyawan aktif secara otomatis."
            action={<Button icon={<Plus size={16} />} onClick={() => setCreateOpen(true)}>Buat Periode Baru</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Karyawan</th>
                  <th className="px-4 py-3 text-right">Total Pendapatan</th>
                  <th className="px-4 py-3 text-right">Total Potongan</th>
                  <th className="px-4 py-3 text-right">Gaji Bersih</th>
                  <th className="px-4 py-3">Dibuat</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="transition hover:bg-brand-50/30">
                    <td className="px-4 py-3">
                      <Link to={`/payrolls/${p.id}`} className="font-bold text-ink-900 hover:text-brand-700 hover:underline">{p.periodLabel}</Link>
                      {p.notes ? <div className="max-w-[220px] truncate text-xs text-ink-400">{p.notes}</div> : null}
                    </td>
                    <td className="px-4 py-3"><Badge tone={statusTone(p.status)} dot>{STATUS_LABEL[p.status]}</Badge></td>
                    <td className="num px-4 py-3 text-center">{p.totals?.employeeCount ?? '-'}</td>
                    <td className="num px-4 py-3 text-right">{formatRupiah(p.totals?.grossTotal ?? 0)}</td>
                    <td className="num px-4 py-3 text-right text-red-600">−{formatRupiah(p.totals?.deductionTotal ?? 0)}</td>
                    <td className="num px-4 py-3 text-right font-extrabold text-ink-900">{formatRupiah(p.totals?.netTotal ?? 0)}</td>
                    <td className="px-4 py-3 text-xs text-ink-500">{formatDateTime(p.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/payrolls/${p.id}`} className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        Detail <ChevronRight size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Buat Periode Penggajian"
        subtitle="Sistem akan menghitung gaji semua karyawan aktif pada periode ini"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={creating}>Batal</Button>
            <Button type="submit" form="create-payroll-form" loading={creating} icon={<Wallet2 size={16} />}>Buat & Hitung</Button>
          </>
        }
      >
        <form id="create-payroll-form" onSubmit={submitCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Bulan" required>
              <Select value={month} onChange={(e) => setMonth(Number(e.target.value))}>
                {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </Select>
            </Field>
            <Field label="Tahun" required>
              <Select value={year} onChange={(e) => setYear(Number(e.target.value))}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="Catatan" hint="Opsional">
            <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="cth. Penggajian periode akhir tahun" />
          </Field>
          <div className="rounded-xl bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-800">
            Perhitungan mencakup gaji pokok, tunjangan/potongan rutin, lembur & potongan alpha/keterlambatan dari data absensi, bonus (ditambahkan setelah draft dibuat), dan PPh 21.
          </div>
        </form>
      </Modal>
    </div>
  );
}
