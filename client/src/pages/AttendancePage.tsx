import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck2, Plus, Search, Pencil, Trash2, Clock3, CalendarDays, UserCheck, Timer, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { AttendanceRecord, AttendanceResponse, Employee } from '../lib/types';
import { currentPeriod, dayName, formatDate, formatDateTime, lateLabel, monthName, monthOptions, overtimeLabel, STATUS_LABEL, todayInput } from '../lib/format';
import { Badge, Button, Card, ConfirmDialog, EmptyState, Field, Input, Modal, PageHeader, Select, Spinner, Textarea, statusTone } from '../components/ui';

interface FormState {
  employeeId: string;
  date: string;
  month: number;
  year: number;
  status: 'hadir' | 'izin' | 'sakit' | 'cuti' | 'alpha';
  checkIn: string;
  checkOut: string;
  notes: string;
}

const emptyForm = (): FormState => ({
  employeeId: '',
  date: todayInput(),
  month: currentPeriod().month,
  year: currentPeriod().year,
  status: 'hadir',
  checkIn: '08:00',
  checkOut: '17:00',
  notes: '',
});

/** Tanggal awal yang masuk akal untuk periode yang sedang dibuka. */
function defaultDateForPeriod(month: number, year: number): string {
  const today = new Date();
  const todayStr = todayInput();
  if (today.getFullYear() === year && today.getMonth() + 1 === month) return todayStr;
  // Periode lain → pakai tanggal 1 periode tersebut agar data tersimpan di periode itu.
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

export default function AttendancePage() {
  const period = currentPeriod();
  const [searchParams] = useSearchParams();
  const queryMonth = Number(searchParams.get('month'));
  const queryYear = Number(searchParams.get('year'));
  const initialMonth = Number.isInteger(queryMonth) && queryMonth >= 1 && queryMonth <= 12 ? queryMonth : period.month;
  const initialYear = Number.isInteger(queryYear) && queryYear >= 2000 && queryYear <= 2100 ? queryYear : period.year;
  const [month, setMonth] = useState(initialMonth);
  const [year, setYear] = useState(initialYear);
  const [data, setData] = useState<AttendanceResponse | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AttendanceRecord | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<AttendanceRecord | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [att, emps] = await Promise.all([
        api<AttendanceResponse>('/attendance', { query: { month, year } }),
        api<Employee[]>('/employees'),
      ]);
      setData(att);
      setEmployees(emps);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => { void load(); }, [load]);

  const records = data?.records ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (dateFilter && r.date !== dateFilter) return false;
      if (q && !`${r.employeeName} ${r.employeeCode} ${r.departmentName} ${r.notes}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [records, search, statusFilter, dateFilter]);

  const summary = data?.summary;

  function openCreate() {
    setEditing(null);
    const active = employees.filter((e) => e.status === 'aktif');
    setForm({
      ...emptyForm(),
      month,
      year,
      date: defaultDateForPeriod(month, year),
      employeeId: active[0] ? String(active[0].id) : '',
    });
    setModalOpen(true);
  }

  function openEdit(r: AttendanceRecord) {
    setEditing(r);
    setForm({
      employeeId: String(r.employeeId),
      date: r.date,
      month: Number(r.date.slice(5, 7)) || month,
      year: Number(r.date.slice(0, 4)) || year,
      status: r.status === 'terlambat' ? 'hadir' : (r.status as FormState['status']),
      checkIn: r.checkIn ?? '08:00',
      checkOut: r.checkOut ?? '',
      notes: r.notes,
    });
    setModalOpen(true);
  }

  /** Saat tanggal diubah, ikutkan periode yang sedang dibuka agar data langsung terlihat. */
  function handleDateChange(value: string) {
    const m = Number(value.slice(5, 7));
    const y = Number(value.slice(0, 4));
    setForm({ ...form, date: value });
    if (m && y && (m !== month || y !== year)) {
      setMonth(m);
      setYear(y);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.employeeId) return toast.error('Pilih karyawan');
    if (!form.date) return toast.error('Tanggal wajib diisi');
    if (form.status === 'hadir' && !form.checkIn) return toast.error('Jam masuk wajib diisi untuk status hadir');
    if (form.status === 'hadir' && form.checkOut && form.checkOut <= form.checkIn) return toast.error('Jam keluar harus lebih besar dari jam masuk');
    setSaving(true);
    try {
      const payload = {
        employeeId: Number(form.employeeId),
        date: form.date,
        status: form.status,
        checkIn: form.status === 'hadir' ? form.checkIn : null,
        checkOut: form.status === 'hadir' ? form.checkOut || null : null,
        notes: form.notes.trim(),
      };
      if (editing) {
        await api(`/attendance/${editing.id}`, { method: 'PUT', body: payload });
        toast.success('Data absensi berhasil diperbarui');
      } else {
        await api('/attendance', { method: 'POST', body: payload });
        toast.success('Data absensi berhasil dicatat');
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
      await api(`/attendance/${deleting.id}`, { method: 'DELETE' });
      toast.success('Data absensi dihapus');
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeleteLoading(false);
    }
  }

  const years = Array.from({ length: 5 }, (_, i) => period.year - 2 + i);
  const activeEmployees = employees.filter((e) => e.status === 'aktif');

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Absensi"
        description="Catat kehadiran, keterlambatan, ketidakhadiran, dan lembur karyawan. Keterlambatan & lembur dihitung otomatis."
        icon={<CalendarCheck2 size={20} />}
        actions={<Button icon={<Plus size={16} />} onClick={openCreate}>Catat Absensi</Button>}
      />

      {/* Periode + summary */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white p-1.5">
          <CalendarDays size={16} className="ml-2 text-ink-400" />
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0">
            {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
        <span className="text-xs text-ink-500">Menampilkan data periode <b className="text-ink-900">{monthName(month)} {year}</b></span>
      </div>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[
          { l: 'Hadir', v: summary?.present ?? 0, icon: UserCheck, tone: 'bg-emerald-50 text-emerald-700' },
          { l: 'Terlambat', v: summary?.late ?? 0, icon: Clock3, tone: 'bg-amber-50 text-amber-700' },
          { l: 'Izin/Sakit/Cuti', v: summary?.leaveDays ?? 0, icon: CalendarDays, tone: 'bg-sky-50 text-sky-700' },
          { l: 'Alpha', v: summary?.alpha ?? 0, icon: AlertCircle, tone: 'bg-red-50 text-red-700' },
          { l: 'Total Lembur', v: overtimeLabel(summary?.overtimeMinutes ?? 0), icon: Timer, tone: 'bg-violet-50 text-violet-700' },
        ].map((s) => (
          <Card key={s.l} padding="p-4" className="flex items-center gap-3">
            <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${s.tone}`}><s.icon size={18} /></div>
            <div>
              <div className="num text-lg font-extrabold text-ink-900">{s.v}</div>
              <div className="text-[11px] font-semibold text-ink-500">{s.l}</div>
            </div>
          </Card>
        ))}
      </div>

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
            <Input placeholder="Cari karyawan atau catatan..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <Input type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)} className="" title="Filter tanggal" />
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="min-w-[140px]">
            <option value="">Semua Status</option>
            {['hadir', 'terlambat', 'izin', 'sakit', 'cuti', 'alpha'].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </Select>
          {(search || statusFilter || dateFilter) && (
            <Button variant="ghost" size="sm" onClick={() => { setSearch(''); setStatusFilter(''); setDateFilter(''); }}>Reset filter</Button>
          )}
          <span className="ml-auto text-xs text-ink-500">{filtered.length} dari {records.length} catatan</span>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck2 size={24} />}
            title="Belum ada data absensi"
            description={`Tidak ada catatan absensi untuk periode ${monthName(month)} ${year}.`}
            action={<Button icon={<Plus size={16} />} onClick={openCreate}>Catat Absensi</Button>}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-center">Jam Masuk</th>
                  <th className="px-4 py-3 text-center">Jam Keluar</th>
                  <th className="px-4 py-3">Terlambat</th>
                  <th className="px-4 py-3">Lembur</th>
                  <th className="px-4 py-3">Catatan</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((r) => (
                  <tr key={r.id} className="transition hover:bg-brand-50/30">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink-900">{formatDate(r.date, { short: true })}</div>
                      <div className="text-[11px] text-ink-400">{dayName(r.date)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink-900">{r.employeeName}</div>
                      <div className="text-[11px] text-ink-400">{r.employeeCode} · {r.departmentName}</div>
                    </td>
                    <td className="px-4 py-3"><Badge tone={statusTone(r.status)} dot>{STATUS_LABEL[r.status]}</Badge></td>
                    <td className="num px-4 py-3 text-center">{r.checkIn ?? '-'}</td>
                    <td className="num px-4 py-3 text-center">{r.checkOut ?? '-'}</td>
                    <td className="px-4 py-3">
                      {r.lateMinutes > 0 ? <span className="font-semibold text-amber-600">{lateLabel(r.lateMinutes)}</span> : <span className="text-ink-300">-</span>}
                    </td>
                    <td className="px-4 py-3">
                      {r.overtimeMinutes > 0 ? <span className="font-semibold text-violet-600">{overtimeLabel(r.overtimeMinutes)}</span> : <span className="text-ink-300">-</span>}
                    </td>
                    <td className="max-w-[180px] truncate px-4 py-3 text-xs text-ink-500" title={r.notes}>{r.notes || '-'}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(r)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Ubah"><Pencil size={15} /></button>
                        <button onClick={() => setDeleting(r)} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600" title="Hapus"><Trash2 size={15} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Ubah Data Absensi' : 'Catat Absensi'}
        subtitle={editing ? `${editing.employeeName} — ${formatDate(editing.date)}` : 'Satu catatan per karyawan per tanggal'}
        size="md"
        footer={
          <>
            <Button variant="outline" onClick={() => setModalOpen(false)} disabled={saving}>Batal</Button>
            <Button type="submit" form="attendance-form" loading={saving}>{editing ? 'Simpan Perubahan' : 'Simpan Absensi'}</Button>
          </>
        }
      >
        <form id="attendance-form" onSubmit={submit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Karyawan" required>
              <Select value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} required disabled={Boolean(editing)}>
                <option value="">Pilih karyawan</option>
                {activeEmployees.map((e) => <option key={e.id} value={e.id}>{e.employeeCode} — {e.fullName}</option>)}
              </Select>
            </Field>
            <Field label="Tanggal" required hint={`Periode aktif: ${monthName(month)} ${year}`}>
              <Input type="date" value={form.date} onChange={(e) => handleDateChange(e.target.value)} required />
            </Field>
          </div>

          <Field label="Status Kehadiran" required hint="Pilih Hadir lalu isi jam masuk/keluar — status Terlambat dan lembur dihitung otomatis dari jam kerja.">
            <Select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as FormState['status'] })}>
              <option value="hadir">Hadir (isi jam masuk & keluar)</option>
              <option value="izin">Izin</option>
              <option value="sakit">Sakit</option>
              <option value="cuti">Cuti</option>
              <option value="alpha">Alpha (tanpa keterangan)</option>
            </Select>
          </Field>

          {form.status === 'hadir' && (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Jam Masuk" required hint="Jam kerja normal 08:00">
                  <Input type="time" value={form.checkIn} onChange={(e) => setForm({ ...form, checkIn: e.target.value })} required />
                </Field>
                <Field label="Jam Keluar" hint="Kelebihan dari 17:00 dihitung lembur">
                  <Input type="time" value={form.checkOut} onChange={(e) => setForm({ ...form, checkOut: e.target.value })} />
                </Field>
              </div>
              {(form.checkIn || form.checkOut) && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl bg-brand-50 px-4 py-3 text-xs text-brand-800">
                  <Clock3 size={14} />
                  <span>
                    {form.checkIn && form.checkIn > '08:00' ? <>Terlambat <b>{lateLabel((Number(form.checkIn.slice(0, 2)) * 60 + Number(form.checkIn.slice(3))) - 480)}</b> · </> : 'Tepat waktu · '}
                    {form.checkOut && form.checkOut > '17:00' ? <>Lembur <b>{overtimeLabel((Number(form.checkOut.slice(0, 2)) * 60 + Number(form.checkOut.slice(3))) - 1020)}</b></> : 'Tanpa lembur'}
                  </span>
                </div>
              )}
            </>
          )}

          <Field label="Catatan">
            <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Keterangan tambahan (opsional)" />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Hapus Data Absensi?"
        message={<span>Data absensi <b>{deleting?.employeeName}</b> tanggal <b>{deleting ? formatDate(deleting.date) : ''}</b> akan dihapus permanen.</span>}
        confirmLabel="Hapus"
        loading={deleteLoading}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleting(null)}
      />
      <div className="mt-3 text-[11px] text-ink-400">Terakhir dimuat {formatDateTime(new Date().toISOString().slice(0, 19).replace('T', ' '))}</div>
    </div>
  );
}
