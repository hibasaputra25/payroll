import { useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, Plus, Pencil, Trash2, Users, TrendingUp, Search } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { Position } from '../lib/types';
import { formatRupiah } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Spinner, Switch, Textarea } from '../components/ui';

interface FormState {
  name: string;
  baseSalary: string;
  description: string;
  isActive: boolean;
}

const empty: FormState = { name: '', baseSalary: '', description: '', isActive: true };

export default function PositionsPage() {
  const [items, setItems] = useState<Position[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Position | null>(null);
  const [form, setForm] = useState<FormState>(empty);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Position | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await api<Position[]>('/positions'));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((p) => !q || `${p.name} ${p.description}`.toLowerCase().includes(q));
  }, [items, search]);

  const stats = useMemo(() => {
    const active = items.filter((p) => p.isActive);
    const salaries = active.map((p) => p.baseSalary);
    return {
      total: items.length,
      active: active.length,
      min: salaries.length ? Math.min(...salaries) : 0,
      max: salaries.length ? Math.max(...salaries) : 0,
      avg: salaries.length ? salaries.reduce((a, b) => a + b, 0) / salaries.length : 0,
      employees: items.reduce((a, b) => a + b.employeeCount, 0),
    };
  }, [items]);

  function openCreate() {
    setEditing(null);
    setForm(empty);
    setModalOpen(true);
  }

  function openEdit(p: Position) {
    setEditing(p);
    setForm({ name: p.name, baseSalary: String(p.baseSalary), description: p.description, isActive: p.isActive });
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const salary = Number(form.baseSalary);
    if (!form.name.trim()) return toast.error('Nama jabatan wajib diisi');
    if (!Number.isFinite(salary) || salary < 0) return toast.error('Gaji pokok harus berupa angka ≥ 0');
    setSaving(true);
    try {
      const payload = { name: form.name.trim(), baseSalary: salary, description: form.description.trim(), isActive: form.isActive };
      if (editing) {
        await api(`/positions/${editing.id}`, { method: 'PUT', body: payload });
        toast.success('Jabatan berhasil diperbarui');
      } else {
        await api('/positions', { method: 'POST', body: payload });
        toast.success('Jabatan berhasil ditambahkan');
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
      await api(`/positions/${deleting.id}`, { method: 'DELETE' });
      toast.success('Jabatan berhasil dihapus');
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
        title="Data Jabatan"
        description="Atur jabatan beserta gaji pokok yang menjadi dasar perhitungan penggajian."
        icon={<Briefcase size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={openCreate}>Tambah Jabatan</Button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Total Jabatan', v: stats.total, sub: `${stats.active} aktif`, icon: Briefcase, tone: 'bg-brand-50 text-brand-700' },
          { l: 'Karyawan Terdaftar', v: stats.employees, sub: 'semua jabatan', icon: Users, tone: 'bg-sky-50 text-sky-600' },
          { l: 'Gaji Pokok Terendah', v: formatRupiah(stats.min, { compact: true }), sub: 'jabatan aktif', icon: TrendingUp, tone: 'bg-amber-50 text-amber-600' },
          { l: 'Gaji Pokok Tertinggi', v: formatRupiah(stats.max, { compact: true }), sub: `rata-rata ${formatRupiah(stats.avg, { compact: true })}`, icon: TrendingUp, tone: 'bg-violet-50 text-violet-600' },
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
        <div className="flex items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[220px] flex-1 max-w-md">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari jabatan..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<Briefcase size={24} />} title="Belum ada jabatan" description="Tambahkan jabatan dan gaji pokoknya." action={<Button icon={<Plus size={16} />} onClick={openCreate}>Tambah Jabatan</Button>} />
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((p) => (
              <div key={p.id} className={`group relative rounded-2xl border p-4 transition ${p.isActive ? 'border-ink-200 bg-white hover:border-brand-300 hover:shadow-card' : 'border-ink-100 bg-ink-50/60'}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className={`grid h-10 w-10 place-items-center rounded-xl ${p.isActive ? 'bg-brand-50 text-brand-700' : 'bg-ink-100 text-ink-400'}`}>
                      <Briefcase size={18} />
                    </div>
                    <div>
                      <div className="font-bold text-ink-900">{p.name}</div>
                      <div className="text-[11px] text-ink-400">{p.employeeCount} karyawan</div>
                    </div>
                  </div>
                  <Badge tone={p.isActive ? 'success' : 'neutral'} dot>{p.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                </div>
                <div className="mt-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Gaji Pokok</div>
                  <div className="num text-xl font-extrabold text-brand-700">{formatRupiah(p.baseSalary)}</div>
                </div>
                <p className="mt-2 line-clamp-2 min-h-[2.25rem] text-xs text-ink-500">{p.description || 'Tanpa deskripsi'}</p>
                <div className="mt-3 flex items-center justify-end gap-1 border-t border-ink-100 pt-3">
                  <button onClick={() => openEdit(p)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-500 transition hover:bg-ink-100 hover:text-brand-700">
                    <Pencil size={14} /> Ubah
                  </button>
                  <button onClick={() => setDeleting(p)} className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-ink-500 transition hover:bg-red-50 hover:text-red-600">
                    <Trash2 size={14} /> Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Ubah Jabatan ${editing.name}` : 'Tambah Jabatan'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="position-form" loading={saving}>{editing ? 'Simpan Perubahan' : 'Tambah'}</Button>
          </>
        }
      >
        <form id="position-form" onSubmit={submit} className="space-y-4">
          <Field label="Nama Jabatan" required>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="cth. Supervisor" required />
          </Field>
          <Field label="Gaji Pokok" required hint="Nilai dalam Rupiah, dipakai sebagai dasar perhitungan tunjangan persentase, lembur, dan potongan">
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-ink-400">Rp</span>
              <Input
                type="number"
                min={0}
                step={1}
                value={form.baseSalary}
                onChange={(e) => setForm({ ...form, baseSalary: e.target.value })}
                className="pl-10"
                placeholder="6500000"
                required
              />
            </div>
            {form.baseSalary && Number(form.baseSalary) > 0 && (
              <p className="mt-1 text-xs font-semibold text-brand-700">{formatRupiah(Number(form.baseSalary))}</p>
            )}
          </Field>
          <Field label="Deskripsi">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Tugas singkat jabatan (opsional)" />
          </Field>
          <Switch checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label={form.isActive ? 'Jabatan aktif' : 'Jabatan nonaktif'} />
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Jabatan?"
        message={<span>Jabatan <b>{deleting?.name}</b> akan dihapus. Jabatan yang masih dipakai karyawan tidak dapat dihapus.</span>}
        confirmLabel="Hapus"
        loading={deleteLoading}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}
