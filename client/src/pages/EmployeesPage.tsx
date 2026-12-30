import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Plus, Search, Pencil, Trash2, Users, Upload, Download, FileSpreadsheet, Eye, UserPlus, RefreshCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadFile } from '../lib/api';
import type { Component, Department, Employee, Position } from '../lib/types';
import { formatDate, formatRupiah, initials } from '../lib/format';
import {
  Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Switch, Textarea, statusTone,
} from '../components/ui';
import { PTKP_LIST } from '../lib/ptkp';

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  gender: 'L' | 'P';
  birthDate: string;
  address: string;
  departmentId: string;
  positionId: string;
  joinDate: string;
  status: 'aktif' | 'nonaktif';
  ptkpStatus: string;
  componentIds: number[];
}

const emptyForm: FormState = {
  fullName: '', email: '', phone: '', gender: 'L', birthDate: '', address: '',
  departmentId: '', positionId: '', joinDate: '', status: 'aktif', ptkpStatus: 'TK/0', componentIds: [],
};

export default function EmployeesPage() {
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [components, setComponents] = useState<Component[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; failed: number; total: number; results: { row: number; fullName: string; status: string; message: string }[] } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [emps, depts, pos, comps] = await Promise.all([
        api<Employee[]>('/employees'),
        api<Department[]>('/departments'),
        api<Position[]>('/positions'),
        api<Component[]>('/components'),
      ]);
      setEmployees(emps);
      setDepartments(depts);
      setPositions(pos);
      setComponents(comps);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter && e.status !== statusFilter) return false;
      if (deptFilter && String(e.departmentId) !== deptFilter) return false;
      if (q && !`${e.fullName} ${e.employeeCode} ${e.email} ${e.positionName}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [employees, search, statusFilter, deptFilter]);

  const stats = useMemo(() => ({
    total: employees.length,
    aktif: employees.filter((e) => e.status === 'aktif').length,
    nonaktif: employees.filter((e) => e.status === 'nonaktif').length,
    payrollTotal: employees.filter((e) => e.status === 'aktif').reduce((a, e) => a + e.baseSalary, 0),
  }), [employees]);

  function openCreate() {
    setEditing(null);
    setForm({ ...emptyForm, departmentId: departments[0] ? String(departments[0].id) : '', positionId: positions[0] ? String(positions[0].id) : '' });
    setModalOpen(true);
  }

  async function openEdit(emp: Employee) {
    setEditing(emp);
    // ambil komponen terpasang dari detail
    try {
      const detail = await api<{ components: { id: number }[] }>(`/employees/${emp.id}`);
      setForm({
        fullName: emp.fullName,
        email: emp.email,
        phone: emp.phone,
        gender: emp.gender,
        birthDate: emp.birthDate ?? '',
        address: emp.address,
        departmentId: String(emp.departmentId),
        positionId: String(emp.positionId),
        joinDate: emp.joinDate,
        status: emp.status,
        ptkpStatus: emp.ptkpStatus,
        componentIds: detail.components.map((c) => c.id),
      });
    } catch {
      setForm({ ...emptyForm, fullName: emp.fullName, email: emp.email });
    }
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.fullName.trim() || !form.email.trim()) return toast.error('Nama dan email wajib diisi');
    if (!form.departmentId || !form.positionId) return toast.error('Departemen dan jabatan wajib dipilih');
    if (!form.joinDate) return toast.error('Tanggal bergabung wajib diisi');
    setSaving(true);
    const payload = {
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      gender: form.gender,
      birthDate: form.birthDate || null,
      address: form.address.trim(),
      departmentId: Number(form.departmentId),
      positionId: Number(form.positionId),
      joinDate: form.joinDate,
      status: form.status,
      ptkpStatus: form.ptkpStatus,
      componentIds: form.componentIds,
    };
    try {
      if (editing) {
        await api(`/employees/${editing.id}`, { method: 'PUT', body: payload });
        toast.success('Data karyawan berhasil diperbarui');
      } else {
        await api('/employees', { method: 'POST', body: payload });
        toast.success('Karyawan baru berhasil ditambahkan');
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
      await api(`/employees/${deleting.id}`, { method: 'DELETE' });
      toast.success('Karyawan berhasil dihapus');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleteLoading(false);
    }
  }

  async function handleImport() {
    if (!importFile) return toast.error('Pilih file Excel terlebih dahulu');
    setImporting(true);
    setImportResult(null);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const res = await api<{ imported: number; failed: number; total: number; results: { row: number; fullName: string; status: string; message: string }[] }>('/employees/import', { method: 'POST', formData: fd });
      setImportResult(res);
      if (res.imported > 0) {
        toast.success(`${res.imported} karyawan berhasil diimpor`);
        await load();
      }
      if (res.failed > 0) toast.warning(`${res.failed} baris gagal diimpor`);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setImporting(false);
    }
  }

  function toggleComponent(id: number) {
    setForm((f) => ({ ...f, componentIds: f.componentIds.includes(id) ? f.componentIds.filter((c) => c !== id) : [...f.componentIds, id] }));
  }

  const selectedPosition = positions.find((p) => String(p.id) === form.positionId);
  const earnings = components.filter((c) => c.type === 'tunjangan');
  const deductions = components.filter((c) => c.type === 'potongan');

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Data Karyawan"
        description="Kelola identitas, jabatan, departemen, status, dan komponen gaji karyawan."
        icon={<Users size={20} />}
        actions={
          <>
            <Button variant="outline" icon={<FileSpreadsheet size={16} />} onClick={() => setImportOpen(true)}>Import Excel</Button>
            <Button variant="outline" icon={<Download size={16} />} onClick={() => downloadFile('/employees/export')}>Export</Button>
            <Button icon={<Plus size={16} />} onClick={openCreate}>Tambah Karyawan</Button>
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Total Karyawan', v: stats.total, c: 'text-ink-900' },
          { l: 'Aktif', v: stats.aktif, c: 'text-emerald-600' },
          { l: 'Nonaktif', v: stats.nonaktif, c: 'text-ink-400' },
          { l: 'Total Gaji Pokok Aktif', v: formatRupiah(stats.payrollTotal, { compact: true }), c: 'text-brand-700' },
        ].map((s) => (
          <Card key={s.l} padding="px-4 py-3.5" className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink-500">{s.l}</span>
            <span className={`num text-lg font-extrabold ${s.c}`}>{s.v}</span>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari nama, NIK, email, jabatan..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[140px]">
            <option value="">Semua Status</option>
            <option value="aktif">Aktif</option>
            <option value="nonaktif">Nonaktif</option>
          </Select>
          <Select value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)} className="min-w-[180px]">
            <option value="">Semua Departemen</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </Select>
          <Button variant="ghost" size="sm" icon={<RefreshCw size={14} />} onClick={() => void load()}>Muat ulang</Button>
        </div>

        {loading ? (
          <Spinner />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title="Tidak ada karyawan ditemukan"
            description={employees.length === 0 ? 'Tambahkan karyawan pertama Anda untuk memulai.' : 'Coba ubah kata kunci pencarian atau filter.'}
            action={employees.length === 0 ? <Button icon={<UserPlus size={16} />} onClick={openCreate}>Tambah Karyawan</Button> : undefined}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Departemen</th>
                  <th className="px-4 py-3">Jabatan</th>
                  <th className="px-4 py-3 text-right">Gaji Pokok</th>
                  <th className="px-4 py-3 text-center">Komponen</th>
                  <th className="px-4 py-3">Bergabung</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((e) => (
                  <tr key={e.id} className="group transition hover:bg-brand-50/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={e.fullName} />
                        <div>
                          <Link to={`/employees/${e.id}`} className="font-bold text-ink-900 hover:text-brand-700 hover:underline">{e.fullName}</Link>
                          <div className="text-xs text-ink-400">{e.employeeCode} · {e.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-600">{e.departmentName}</td>
                    <td className="px-4 py-3 text-ink-600">{e.positionName}</td>
                    <td className="num px-4 py-3 text-right font-semibold text-ink-900">{formatRupiah(e.baseSalary)}</td>
                    <td className="px-4 py-3 text-center">
                      <Badge tone={e.componentCount > 0 ? 'brand' : 'neutral'}>{e.componentCount} komponen</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-500">{formatDate(e.joinDate, { short: true })}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(e.status)} dot>{e.status === 'aktif' ? 'Aktif' : 'Nonaktif'}</Badge></td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/employees/${e.id}`} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Lihat detail">
                          <Eye size={16} />
                        </Link>
                        <button onClick={() => void openEdit(e)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Ubah">
                          <Pencil size={15} />
                        </button>
                        <button onClick={() => setDeleting(e)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600" title="Hapus">
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center justify-between border-t border-ink-100 px-4 py-3 text-xs text-ink-500">
              <span>Menampilkan {filtered.length} dari {employees.length} karyawan</span>
            </div>
          </div>
        )}
      </Card>

      {/* Modal tambah/ubah */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Ubah Data ${editing.fullName}` : 'Tambah Karyawan Baru'}
        subtitle={editing ? `Kode karyawan: ${editing.employeeCode}` : 'Kode karyawan dibuat otomatis (EMP-XXX)'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="employee-form" loading={saving}>{editing ? 'Simpan Perubahan' : 'Tambah Karyawan'}</Button>
          </>
        }
      >
        <form id="employee-form" onSubmit={submit} className="space-y-5">
          <div>
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-400">Identitas</h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nama Lengkap" required>
                <Input value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} placeholder="cth. Budi Santoso" required />
              </Field>
              <Field label="Email" required>
                <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="nama@perusahaan.co.id" required />
              </Field>
              <Field label="No. Telepon">
                <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="08xxxxxxxxxx" />
              </Field>
              <div className="grid grid-cols-2 gap-4">
                <Field label="Jenis Kelamin" required>
                  <Select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value as 'L' | 'P' })}>
                    <option value="L">Laki-laki</option>
                    <option value="P">Perempuan</option>
                  </Select>
                </Field>
                <Field label="Tanggal Lahir">
                  <Input type="date" value={form.birthDate} onChange={(e) => setForm({ ...form, birthDate: e.target.value })} />
                </Field>
              </div>
              <Field label="Alamat" className="sm:col-span-2">
                <Textarea value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Alamat tempat tinggal" />
              </Field>
            </div>
          </div>

          <div>
            <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-400">Kepegawaian</h4>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Departemen" required>
                <Select value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })} required>
                  <option value="">Pilih departemen</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </Select>
              </Field>
              <Field label="Jabatan" required hint={selectedPosition ? `Gaji pokok: ${formatRupiah(selectedPosition.baseSalary)}` : undefined}>
                <Select value={form.positionId} onChange={(e) => setForm({ ...form, positionId: e.target.value })} required>
                  <option value="">Pilih jabatan</option>
                  {positions.map((p) => <option key={p.id} value={p.id}>{p.name} — {formatRupiah(p.baseSalary, { compact: true })}</option>)}
                </Select>
              </Field>
              <Field label="Tanggal Bergabung" required>
                <Input type="date" value={form.joinDate} onChange={(e) => setForm({ ...form, joinDate: e.target.value })} required />
              </Field>
              <Field label="Status PTKP" hint="Dipakai untuk perhitungan PPh 21">
                <Select value={form.ptkpStatus} onChange={(e) => setForm({ ...form, ptkpStatus: e.target.value })}>
                  {PTKP_LIST.map((p) => <option key={p.code} value={p.code}>{p.code} — {p.label}</option>)}
                </Select>
              </Field>
              <div className="sm:col-span-2">
                <Switch checked={form.status === 'aktif'} onChange={(v) => setForm({ ...form, status: v ? 'aktif' : 'nonaktif' })} label={form.status === 'aktif' ? 'Status: Aktif (ikut penggajian)' : 'Status: Nonaktif (tidak ikut penggajian)'} />
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-1 text-xs font-bold uppercase tracking-wider text-ink-400">Komponen Gaji</h4>
            <p className="mb-3 text-xs text-ink-500">Pilih tunjangan dan potongan rutin yang berlaku untuk karyawan ini. Komponen dapat diubah kapan saja.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-ink-200 p-3.5">
                <div className="mb-2 text-xs font-bold text-emerald-700">Tunjangan</div>
                {earnings.length === 0 ? <p className="text-xs text-ink-400">Belum ada komponen tunjangan.</p> : (
                  <div className="space-y-2">
                    {earnings.map((c) => (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2.5 text-sm">
                        <input type="checkbox" checked={form.componentIds.includes(c.id)} onChange={() => toggleComponent(c.id)} className="h-4 w-4 accent-brand-600" />
                        <span className="flex-1 text-ink-700">{c.name}</span>
                        <span className="num text-xs text-ink-400">{c.amountDisplay}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <div className="rounded-xl border border-ink-200 p-3.5">
                <div className="mb-2 text-xs font-bold text-red-600">Potongan</div>
                {deductions.length === 0 ? <p className="text-xs text-ink-400">Belum ada komponen potongan.</p> : (
                  <div className="space-y-2">
                    {deductions.map((c) => (
                      <label key={c.id} className="flex cursor-pointer items-center gap-2.5 text-sm">
                        <input type="checkbox" checked={form.componentIds.includes(c.id)} onChange={() => toggleComponent(c.id)} className="h-4 w-4 accent-brand-600" />
                        <span className="flex-1 text-ink-700">{c.name}</span>
                        <span className="num text-xs text-ink-400">{c.amountDisplay}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Modal import Excel */}
      <Modal
        open={importOpen}
        onClose={() => { setImportOpen(false); setImportResult(null); setImportFile(null); }}
        title="Import Data Karyawan dari Excel"
        subtitle="Gunakan template agar kolom sesuai"
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => { setImportOpen(false); setImportResult(null); setImportFile(null); }}>Tutup</Button>
            <Button icon={<Upload size={16} />} loading={importing} onClick={() => void handleImport()} disabled={!importFile}>Import Sekarang</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4 text-sm text-brand-900">
            <div className="font-bold">Langkah import:</div>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-xs leading-relaxed text-brand-800">
              <li>Unduh template Excel terlebih dahulu.</li>
              <li>Isi data karyawan sesuai kolom. Lihat sheet <b>Referensi</b> untuk daftar departemen/jabatan/komponen yang valid.</li>
              <li>Simpan sebagai .xlsx, lalu unggah di bawah ini.</li>
            </ol>
            <Button variant="secondary" size="sm" className="mt-3 bg-white" icon={<Download size={14} />} onClick={() => downloadFile('/employees/template')}>Unduh Template</Button>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-700">File Excel (.xlsx)</label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx"
              onChange={(e) => { setImportFile(e.target.files?.[0] ?? null); setImportResult(null); }}
              className="block w-full cursor-pointer rounded-xl border border-dashed border-ink-200 bg-ink-50/50 px-4 py-6 text-sm text-ink-500 file:mr-4 file:rounded-lg file:border-0 file:bg-brand-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:border-brand-300"
            />
            {importFile && <p className="mt-2 text-xs text-ink-500">Terpilih: <span className="font-semibold text-ink-900">{importFile.name}</span> ({(importFile.size / 1024).toFixed(0)} KB)</p>}
          </div>

          {importResult && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-emerald-50 px-4 py-3"><div className="num text-xl font-extrabold text-emerald-700">{importResult.imported}</div><div className="text-[11px] font-semibold text-emerald-700">Berhasil</div></div>
                <div className="rounded-xl bg-red-50 px-4 py-3"><div className="num text-xl font-extrabold text-red-700">{importResult.failed}</div><div className="text-[11px] font-semibold text-red-700">Gagal</div></div>
                <div className="rounded-xl bg-ink-100 px-4 py-3"><div className="num text-xl font-extrabold text-ink-700">{importResult.total}</div><div className="text-[11px] font-semibold text-ink-500">Total Baris</div></div>
              </div>
              {importResult.results.length > 0 && (
                <div className="max-h-56 overflow-y-auto rounded-xl border border-ink-200">
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-ink-50 text-[10px] font-bold uppercase text-ink-400">
                      <tr><th className="px-3 py-2">Baris</th><th className="px-3 py-2">Nama</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Keterangan</th></tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {importResult.results.map((r) => (
                        <tr key={r.row}>
                          <td className="px-3 py-2 text-ink-500">{r.row}</td>
                          <td className="px-3 py-2 font-semibold text-ink-900">{r.fullName}</td>
                          <td className="px-3 py-2"><Badge tone={r.status === 'ok' ? 'success' : 'danger'}>{r.status === 'ok' ? 'Berhasil' : 'Gagal'}</Badge></td>
                          <td className="px-3 py-2 text-ink-600">{r.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Karyawan?"
        message={
          <span>
            Karyawan <b>{deleting?.fullName}</b> ({deleting?.employeeCode}) akan dihapus permanen. Karyawan yang sudah memiliki riwayat absensi/penggajian tidak dapat dihapus — ubah statusnya menjadi nonaktif.
          </span>
        }
        confirmLabel="Hapus"
        loading={deleteLoading}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

export { initials };
