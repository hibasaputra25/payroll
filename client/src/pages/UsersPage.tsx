import { useCallback, useEffect, useMemo, useState } from 'react';
import { ShieldCheck, Plus, Search, Pencil, Trash2, KeyRound, UserCog, Users, UserCheck, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { Employee, ManagedUser } from '../lib/types';
import { formatDateTime, formatTimeAgo } from '../lib/format';
import { Avatar, Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Switch } from '../components/ui';
import { useAuth } from '../context/AuthContext';

interface FormState {
  name: string;
  email: string;
  role: 'admin' | 'hrd' | 'karyawan';
  employeeId: string;
  password: string;
  isActive: boolean;
}

const empty: FormState = { name: '', email: '', role: 'karyawan', employeeId: '', password: '', isActive: true };

const ROLE_TONE: Record<string, 'brand' | 'info' | 'neutral'> = { admin: 'brand', hrd: 'info', karyawan: 'neutral' };
const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', hrd: 'HRD', karyawan: 'Karyawan' };

export default function UsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ManagedUser | null>(null);
  const [form, setForm] = useState<FormState>(empty);
  const [saving, setSaving] = useState(false);

  const [resetTarget, setResetTarget] = useState<ManagedUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const [deleting, setDeleting] = useState<ManagedUser | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [u, e] = await Promise.all([api<ManagedUser[]>('/users'), api<Employee[]>('/employees')]);
      setUsers(u);
      setEmployees(e);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter && u.role !== roleFilter) return false;
      if (q && !`${u.name} ${u.email} ${u.employeeName ?? ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [users, search, roleFilter]);

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.isActive).length,
    admin: users.filter((u) => u.role === 'admin').length,
    hrd: users.filter((u) => u.role === 'hrd').length,
    karyawan: users.filter((u) => u.role === 'karyawan').length,
  }), [users]);

  function openCreate() {
    setEditing(null);
    setForm(empty);
    setModalOpen(true);
  }

  function openEdit(u: ManagedUser) {
    setEditing(u);
    setForm({ name: u.name, email: u.email, role: u.role, employeeId: u.employeeId ? String(u.employeeId) : '', password: '', isActive: u.isActive });
    setModalOpen(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) return toast.error('Nama wajib diisi');
    if (!form.email.trim()) return toast.error('Email wajib diisi');
    if (form.role === 'karyawan' && !form.employeeId) return toast.error('Role karyawan wajib terhubung dengan data karyawan');
    if (!editing && form.password.length < 6) return toast.error('Password minimal 6 karakter');
    if (editing && form.password && form.password.length < 6) return toast.error('Password baru minimal 6 karakter');
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        name: form.name.trim(),
        email: form.email.trim(),
        role: form.role,
        employeeId: form.employeeId ? Number(form.employeeId) : null,
        isActive: form.isActive,
      };
      if (form.password) body.password = form.password;
      if (editing) {
        await api(`/users/${editing.id}`, { method: 'PUT', body });
        toast.success('Akun berhasil diperbarui');
      } else {
        await api('/users', { method: 'POST', body });
        toast.success('Akun berhasil dibuat');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function submitReset() {
    if (!resetTarget) return;
    if (newPassword.length < 6) return toast.error('Password minimal 6 karakter');
    setResetting(true);
    try {
      await api(`/users/${resetTarget.id}/reset-password`, { method: 'POST', body: { password: newPassword } });
      toast.success('Password berhasil direset');
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setResetting(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setDeleteLoading(true);
    try {
      await api(`/users/${deleting.id}`, { method: 'DELETE' });
      toast.success('Akun berhasil dihapus');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleteLoading(false);
    }
  }

  const availableEmployees = useMemo(() => {
    return employees.filter((e) => {
      const linked = users.find((u) => u.employeeId === e.id && u.id !== editing?.id);
      return !linked;
    });
  }, [employees, users, editing]);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Manajemen Pengguna"
        description="Kelola akun, role, hak akses, dan reset password pengguna sistem."
        icon={<ShieldCheck size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={openCreate}>Tambah Pengguna</Button>}
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { l: 'Total Akun', v: stats.total, sub: `${stats.active} aktif`, icon: Users, tone: 'bg-brand-50 text-brand-700' },
          { l: 'Administrator', v: stats.admin, sub: 'akses penuh', icon: ShieldCheck, tone: 'bg-violet-50 text-violet-600' },
          { l: 'HRD', v: stats.hrd, sub: 'kelola payroll', icon: UserCog, tone: 'bg-sky-50 text-sky-600' },
          { l: 'Karyawan', v: stats.karyawan, sub: 'slip & cuti', icon: UserCheck, tone: 'bg-emerald-50 text-emerald-600' },
        ].map((s) => (
          <Card key={s.l} padding="p-4" className="flex items-center gap-3">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.tone}`}><s.icon size={18} /></div>
            <div><div className="num text-lg font-extrabold text-ink-900">{s.v}</div><div className="text-[11px] font-semibold text-ink-500">{s.l}</div><div className="text-[11px] text-ink-400">{s.sub}</div></div>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari nama atau email..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="min-w-[150px]">
            <option value="">Semua Role</option>
            <option value="admin">Administrator</option>
            <option value="hrd">HRD</option>
            <option value="karyawan">Karyawan</option>
          </Select>
          <span className="ml-auto text-xs text-ink-500">{filtered.length} pengguna</span>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState icon={<ShieldCheck size={24} />} title="Tidak ada pengguna" description="Coba ubah filter pencarian." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Karyawan Terkait</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Terakhir Login</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((u) => (
                  <tr key={u.id} className="transition hover:bg-brand-50/30">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} size="sm" />
                        <div>
                          <div className="font-semibold text-ink-900">
                            {u.name}
                            {u.id === me?.id && <span className="ml-1.5 text-[10px] font-bold text-brand-600">(Anda)</span>}
                          </div>
                          <div className="text-xs text-ink-400">{u.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3"><Badge tone={ROLE_TONE[u.role]}>{ROLE_LABEL[u.role]}</Badge></td>
                    <td className="px-4 py-3 text-xs text-ink-600">
                      {u.employeeName ? <>{u.employeeName}<div className="text-[11px] text-ink-400">{u.employeeCode}</div></> : <span className="text-ink-300">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? 'success' : 'danger'} dot>{u.isActive ? 'Aktif' : 'Nonaktif'}</Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-ink-500" title={u.lastLoginAt ?? undefined}>{u.lastLoginAt ? formatTimeAgo(u.lastLoginAt) : 'Belum pernah'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => { setResetTarget(u); setNewPassword(''); }} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-amber-50 hover:text-amber-600" title="Reset password"><KeyRound size={15} /></button>
                        <button onClick={() => openEdit(u)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Ubah"><Pencil size={15} /></button>
                        <button onClick={() => setDeleting(u)} disabled={u.id === me?.id} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Modal user */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Ubah Pengguna ${editing.name}` : 'Tambah Pengguna Baru'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="user-form" loading={saving}>{editing ? 'Simpan Perubahan' : 'Tambah Pengguna'}</Button>
          </>
        }
      >
        <form id="user-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nama Lengkap" required>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
            </Field>
            <Field label="Email" required>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
            </Field>
            <Field label="Role" required hint={editing?.id === me?.id ? 'Anda tidak dapat mengubah role akun sendiri' : undefined}>
              <Select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as FormState['role'] })} disabled={editing?.id === me?.id}>
                <option value="admin">Administrator — akses penuh</option>
                <option value="hrd">HRD — kelola karyawan & payroll</option>
                <option value="karyawan">Karyawan — slip & cuti sendiri</option>
              </Select>
            </Field>
            <Field label={form.role === 'karyawan' ? 'Karyawan Terkait' : 'Karyawan Terkait (opsional)'} required={form.role === 'karyawan'} hint="Satu karyawan hanya dapat terhubung ke satu akun">
              <Select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} required={form.role === 'karyawan'}>
                <option value="">— Tidak ada —</option>
                {availableEmployees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>)}
              </Select>
            </Field>
          </div>
          <Field
            label={editing ? 'Password Baru (opsional)' : 'Password'}
            required={!editing}
            hint={editing ? 'Kosongkan jika tidak ingin mengubah password' : 'Minimal 6 karakter'}
          >
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={editing ? '••••••••' : 'Password awal'} autoComplete="new-password" />
          </Field>
          <div className="flex items-center justify-between rounded-xl border border-ink-200 px-4 py-3">
            <div>
              <div className="text-sm font-semibold text-ink-900">Status Akun</div>
              <div className="text-[11px] text-ink-500">{form.isActive ? 'Akun dapat login ke sistem' : 'Akun tidak dapat login'}</div>
            </div>
            <Switch checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} />
          </div>
          {form.role !== 'karyawan' && form.employeeId && (
            <p className="text-[11px] text-ink-400">Karyawan terkait bersifat opsional untuk role {ROLE_LABEL[form.role]}; diisi jika akun ini milik karyawan tersebut.</p>
          )}
        </form>
      </Modal>

      {/* Modal reset password */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Password"
        subtitle={resetTarget ? `Akun: ${resetTarget.email}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setResetTarget(null)} disabled={resetting}>Batal</Button>
            <Button loading={resetting} onClick={() => void submitReset()} icon={<KeyRound size={15} />}>Reset Password</Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
            Password akan langsung diganti. Beritahu pengguna password baru ini melalui jalur aman.
          </div>
          <Field label="Password Baru" required hint="Minimal 6 karakter">
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Password baru" autoComplete="new-password" />
          </Field>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Pengguna?"
        message={<span>Akun <b>{deleting?.name}</b> ({deleting?.email}) akan dihapus permanen. Riwayat aktivitas tetap tersimpan di audit log.</span>}
        confirmLabel="Hapus"
        loading={deleteLoading}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

export { UserX };
