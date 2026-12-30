import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Wallet2, Search, Clock3, AlertTriangle, TrendingUp, Users, Info } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { Component } from '../lib/types';
import { formatRupiah } from '../lib/format';
import { Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Switch, Textarea } from '../components/ui';

interface FormState {
  name: string;
  type: 'tunjangan' | 'potongan';
  calcMethod: 'nominal' | 'persentase';
  amount: string;
  description: string;
  isActive: boolean;
}

const empty: FormState = { name: '', type: 'tunjangan', calcMethod: 'nominal', amount: '', description: '', isActive: true };

interface Rules {
  overtime: { divisor: number; multiplier1: number; multiplier2: number; firstHourMinutes: number };
  lateDeductionPerDay: number;
  alphaDeductionPerDay: number;
  workingDaysPerMonth: number;
  workStartTime: string;
  workEndTime: string;
}

export default function ComponentsPage() {
  const [items, setItems] = useState<Component[]>([]);
  const [rules, setRules] = useState<Rules | null>(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'tunjangan' | 'potongan'>('all');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Component | null>(null);
  const [form, setForm] = useState<FormState>(empty);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Component | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [comps, r] = await Promise.all([api<Component[]>('/components'), api<Rules>('/components/rules')]);
      setItems(comps);
      setRules(r);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((c) => {
      if (filter !== 'all' && c.type !== filter) return false;
      if (q && !`${c.name} ${c.description}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, filter, search]);

  const stats = useMemo(() => {
    const tunj = items.filter((c) => c.type === 'tunjangan' && c.isActive);
    const pot = items.filter((c) => c.type === 'potongan' && c.isActive);
    return {
      tunjangan: tunj.length,
      potongan: pot.length,
      tunjanganNominal: tunj.filter((c) => c.calcMethod === 'nominal').reduce((a, c) => a + c.amount, 0),
      used: items.filter((c) => c.usageCount > 0).length,
    };
  }, [items]);

  function openCreate(type: 'tunjangan' | 'potongan' = 'tunjangan') {
    setEditing(null);
    setForm({ ...empty, type });
    setModalOpen(true);
  }

  function openEdit(c: Component) {
    setEditing(c);
    setForm({ name: c.name, type: c.type, calcMethod: c.calcMethod, amount: String(c.amount), description: c.description, isActive: c.isActive });
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!form.name.trim()) return toast.error('Nama komponen wajib diisi');
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Nilai harus lebih dari 0');
    if (form.calcMethod === 'persentase' && amount > 100) return toast.error('Persentase maksimal 100%');
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        type: form.type,
        calcMethod: form.calcMethod,
        amount,
        description: form.description.trim(),
        isActive: form.isActive,
      };
      if (editing) {
        await api(`/components/${editing.id}`, { method: 'PUT', body: payload });
        toast.success('Komponen berhasil diperbarui');
      } else {
        await api('/components', { method: 'POST', body: payload });
        toast.success('Komponen berhasil ditambahkan');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      await api(`/components/${deleting.id}`, { method: 'DELETE' });
      toast.success('Komponen berhasil dihapus');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleteLoading(false);
    }
  }

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Komponen Gaji"
        description="Kelola master tunjangan dan potongan, serta lihat aturan perhitungan lembur, bonus, dan denda yang sedang berlaku."
        icon={<Wallet2 size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={() => openCreate('tunjangan')}>Tambah Komponen</Button>}
      />

      {/* Aturan perhitungan */}
      {rules && (
        <div className="mb-4 grid gap-3 lg:grid-cols-3">
          <Card padding="p-4" className="border-l-4 border-l-sky-400">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-sky-50 text-sky-600"><Clock3 size={18} /></div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-ink-400">Lembur (otomatis)</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">
                  Upah sejam = gaji pokok / <b>{rules.overtime.divisor}</b>. Jam pertama (≤{rules.overtime.firstHourMinutes} menit) ×<b>{rules.overtime.multiplier1}</b>, berikutnya ×<b>{rules.overtime.multiplier2}</b>. Dihitung dari selisih jam pulang terhadap jam kerja {rules.workEndTime}.
                </p>
                <div className="mt-1.5 text-[11px] text-ink-400">Ubah di menu Pengaturan</div>
              </div>
            </div>
          </Card>
          <Card padding="p-4" className="border-l-4 border-l-amber-400">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600"><TrendingUp size={18} /></div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-ink-400">Bonus (manual)</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">
                  Bonus ditambahkan per karyawan pada <b>draft penggajian</b>, misalnya bonus kinerja atau proyek. Perhitungan gaji otomatis dihitung ulang setelah bonus ditambahkan.
                </p>
                <div className="mt-1.5 text-[11px] text-ink-400">Menu: Penggajian → Detail periode</div>
              </div>
            </div>
          </Card>
          <Card padding="p-4" className="border-l-4 border-l-red-400">
            <div className="flex items-start gap-3">
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-red-50 text-red-600"><AlertTriangle size={18} /></div>
              <div className="min-w-0">
                <div className="text-xs font-bold uppercase tracking-wide text-ink-400">Keterlambatan & Alpha</div>
                <p className="mt-1 text-xs leading-relaxed text-ink-600">
                  Denda terlambat <b>{formatRupiah(rules.lateDeductionPerDay)}</b>/hari. Potongan alpha = gaji pokok / <b>{rules.alphaDeductionPerDay}</b> per hari. Jam kerja {rules.workStartTime}–{rules.workEndTime}.
                </p>
                <div className="mt-1.5 text-[11px] text-ink-400">Ubah di menu Pengaturan</div>
              </div>
            </div>
          </Card>
        </div>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Komponen Tunjangan', v: stats.tunjangan, sub: 'aktif', icon: Wallet2, tone: 'bg-emerald-50 text-emerald-600' },
          { l: 'Komponen Potongan', v: stats.potongan, sub: 'aktif', icon: AlertTriangle, tone: 'bg-red-50 text-red-600' },
          { l: 'Total Tunjangan Nominal', v: formatRupiah(stats.tunjanganNominal, { compact: true }), sub: 'jika semua terpasang', icon: TrendingUp, tone: 'bg-sky-50 text-sky-600' },
          { l: 'Dipakai Karyawan', v: stats.used, sub: 'komponen terpasang', icon: Users, tone: 'bg-violet-50 text-violet-600' },
        ].map((s) => (
          <Card key={s.l} padding="p-4" className="flex items-center gap-3">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.tone}`}><s.icon size={18} /></div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{s.l}</div>
              <div className="num truncate text-lg font-extrabold text-ink-900">{s.v}</div>
              <div className="text-[11px] text-ink-400">{s.sub}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="flex rounded-xl bg-ink-100 p-1">
            {([['all', 'Semua'], ['tunjangan', 'Tunjangan'], ['potongan', 'Potongan']] as const).map(([val, label]) => (
              <button
                key={val}
                onClick={() => setFilter(val)}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${filter === val ? 'bg-white text-brand-700 shadow-sm' : 'text-ink-500 hover:text-ink-900'}`}
              >
                {label}
                <span className="ml-1.5 text-[10px] opacity-60">
                  {val === 'all' ? items.length : items.filter((c) => c.type === val).length}
                </span>
              </button>
            ))}
          </div>
          <div className="relative min-w-[200px] flex-1 max-w-sm">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari komponen..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" icon={<Plus size={14} />} onClick={() => openCreate('tunjangan')}>Tunjangan</Button>
            <Button variant="outline" size="sm" icon={<Plus size={14} />} onClick={() => openCreate('potongan')}>Potongan</Button>
          </div>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<Wallet2 size={24} />} title="Belum ada komponen" description="Tambahkan komponen tunjangan atau potongan." action={<Button icon={<Plus size={16} />} onClick={() => openCreate('tunjangan')}>Tambah Komponen</Button>} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Nama Komponen</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Metode</th>
                  <th className="px-4 py-3 text-right">Nilai</th>
                  <th className="px-4 py-3 text-center">Dipakai</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((c) => (
                  <tr key={c.id} className="transition hover:bg-brand-50/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink-900">{c.name}</div>
                      {c.description && <div className="text-xs text-ink-400">{c.description}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={c.type === 'tunjangan' ? 'success' : 'danger'} dot>{c.type === 'tunjangan' ? 'Tunjangan' : 'Potongan'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-600">{c.calcMethod === 'nominal' ? 'Nominal tetap' : 'Persentase gaji pokok'}</td>
                    <td className={`num px-4 py-3 text-right font-bold ${c.type === 'tunjangan' ? 'text-emerald-600' : 'text-red-600'}`}>
                      {c.type === 'tunjangan' ? '+' : '−'}{c.amountDisplay}
                    </td>
                    <td className="px-4 py-3 text-center"><Badge tone={c.usageCount > 0 ? 'brand' : 'neutral'}>{c.usageCount} karyawan</Badge></td>
                    <td className="px-4 py-3"><Badge tone={c.isActive ? 'success' : 'neutral'}>{c.isActive ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(c)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Ubah"><Pencil size={15} /></button>
                        <button onClick={() => setDeleting(c)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-ink-200 bg-white px-4 py-3 text-xs text-ink-500">
        <Info size={16} className="mt-0.5 shrink-0 text-brand-600" />
        <span>
          Untuk memasang komponen ke karyawan, buka menu <b>Data Karyawan</b> → pilih <b>Ubah</b> pada karyawan → centang komponen pada bagian <b>Komponen Gaji</b>.
          Perubahan komponen hanya memengaruhi draft penggajian; periode yang sudah final tidak berubah (snapshot).
        </span>
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Ubah Komponen ${editing.name}` : 'Tambah Komponen Gaji'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="component-form" loading={saving}>{editing ? 'Simpan Perubahan' : 'Tambah'}</Button>
          </>
        }
      >
        <form id="component-form" onSubmit={submit} className="space-y-4">
          <Field label="Nama Komponen" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="cth. Tunjangan Transport" required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Tipe" required>
              <Select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as FormState['type'] })}>
                <option value="tunjangan">Tunjangan (menambah pendapatan)</option>
                <option value="potongan">Potongan (mengurangi pendapatan)</option>
              </Select>
            </Field>
            <Field label="Metode Perhitungan" required>
              <Select value={form.calcMethod} onChange={(e) => setForm({ ...form, calcMethod: e.target.value as FormState['calcMethod'] })}>
                <option value="nominal">Nominal tetap (Rupiah)</option>
                <option value="persentase">Persentase gaji pokok (%)</option>
              </Select>
            </Field>
          </div>
          <Field
            label={form.calcMethod === 'nominal' ? 'Nilai (Rupiah)' : 'Nilai (%)'}
            required
            hint={form.calcMethod === 'nominal' ? 'Contoh: 600000 untuk Rp 600.000' : 'Contoh: 1 untuk 1% dari gaji pokok. Untuk karyawan bergaji pokok Rp 6.000.000 → Rp 60.000'}
          >
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">
                {form.calcMethod === 'nominal' ? 'Rp' : '%'}
              </span>
              <Input
                type="number"
                min={0}
                step={form.calcMethod === 'nominal' ? 1 : 0.01}
                max={form.calcMethod === 'persentase' ? 100 : undefined}
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                className="pl-10"
                placeholder={form.calcMethod === 'nominal' ? '600000' : '1'}
                required
              />
            </div>
          </Field>
          <Field label="Deskripsi">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Keterangan singkat (opsional)" />
          </Field>
          <Switch checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label={form.isActive ? 'Komponen aktif (dipakai saat hitung gaji)' : 'Komponen nonaktif'} />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Komponen?"
        message={<span>Komponen <b>{deleting?.name}</b> akan dihapus. Komponen yang masih terpasang ke karyawan tidak dapat dihapus.</span>}
        confirmLabel="Hapus"
        loading={deleteLoading}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
