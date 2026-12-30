import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays, CalendarPlus, ChevronLeft, ChevronRight, Pencil, Trash2, Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type {
  CalendarDay, CalendarRecord, CalendarResponse, Employee, Holiday, HolidayType,
} from '../lib/types';
import {
  currentPeriod, formatDate, lateLabel, monthOptions, overtimeLabel, STATUS_LABEL,
} from '../lib/format';
import { Avatar, Badge, Button, EmptyState, Field, Input, Modal, Select, Skeleton, statusTone, Textarea } from '../components/ui';

const DAY_LABELS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
const STATUS_SHORT: Record<string, string> = { hadir: 'H', terlambat: 'T', izin: 'I', sakit: 'S', cuti: 'C', alpha: 'A' };
const STATUS_CHIP: Record<string, string> = {
  hadir: 'bg-emerald-100 text-emerald-700 ring-emerald-200',
  terlambat: 'bg-amber-100 text-amber-800 ring-amber-200',
  izin: 'bg-sky-100 text-sky-700 ring-sky-200',
  sakit: 'bg-violet-100 text-violet-700 ring-violet-200',
  cuti: 'bg-indigo-100 text-indigo-700 ring-indigo-200',
  alpha: 'bg-red-100 text-red-700 ring-red-200',
};
const STATUS_ORDER = ['hadir', 'terlambat', 'izin', 'sakit', 'cuti', 'alpha'] as const;

const TYPE_LABEL: Record<HolidayType, string> = {
  libur_nasional: 'Libur Nasional',
  cuti_bersama: 'Cuti Bersama',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

interface HolidayForm {
  mode: 'single' | 'range';
  editingId: number | null;
  name: string;
  type: HolidayType;
  date: string;
  startDate: string;
  endDate: string;
  notes: string;
}

function defaultHolidayForm(month: number, year: number): HolidayForm {
  const first = `${year}-${pad2(month)}-01`;
  return {
    mode: 'single',
    editingId: null,
    name: '',
    type: 'libur_nasional',
    date: first,
    startDate: first,
    endDate: first,
    notes: '',
  };
}

export default function CalendarPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'admin' || user?.role === 'hrd';
  const period = currentPeriod();

  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [data, setData] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [employeeFilter, setEmployeeFilter] = useState('');

  const [holidayOpen, setHolidayOpen] = useState(false);
  const [holidayForm, setHolidayForm] = useState<HolidayForm>(() => defaultHolidayForm(period.month, period.year));
  const [savingHoliday, setSavingHoliday] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<number | null>(null);
  const [deletingHoliday, setDeletingHoliday] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<CalendarResponse>('/calendar', {
        query: { month, year, ...(employeeFilter ? { employeeId: employeeFilter } : {}) },
      });
      setData(res);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month, year, employeeFilter]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!isStaff) return;
    api<Employee[]>('/employees')
      .then((rows) => setEmployees(rows.filter((e) => e.status === 'aktif')))
      .catch(() => { /* abaikan */ });
  }, [isStaff]);

  const moveMonth = (delta: number) => {
    const total = year * 12 + (month - 1) + delta;
    const nextYear = Math.floor(total / 12);
    const nextMonth = ((total % 12) + 12) % 12 + 1;
    setYear(nextYear);
    setMonth(nextMonth);
    setSelectedDate(null);
  };

  const goToday = () => {
    setMonth(period.month);
    setYear(period.year);
    setSelectedDate(null);
  };

  const years = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < 5; i++) set.add(period.year - 2 + i);
    set.add(year);
    return [...set].sort((a, b) => a - b);
  }, [period.year, year]);

  const weeks = useMemo(() => {
    if (!data) return [] as (CalendarDay | null)[][];
    const first = new Date(year, month - 1, 1);
    const lead = (first.getDay() + 6) % 7; // Senin = 0
    const cells: (CalendarDay | null)[] = [...Array<null>(lead).fill(null), ...data.days];
    while (cells.length % 7 !== 0) cells.push(null);
    const rows: (CalendarDay | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
    return rows;
  }, [data, month, year]);

  const selectedDay = selectedDate ? data?.days.find((d) => d.date === selectedDate) ?? null : null;

  // ---- Kelola hari libur ----
  function openHolidayModal() {
    setHolidayForm(defaultHolidayForm(month, year));
    setDeleteTarget(null);
    setHolidayOpen(true);
  }

  function startEditHoliday(h: Holiday) {
    setHolidayForm({
      mode: 'single',
      editingId: h.id,
      name: h.name,
      type: h.type,
      date: h.date,
      startDate: h.date,
      endDate: h.date,
      notes: h.notes,
    });
    setDeleteTarget(null);
  }

  async function submitHoliday(e: React.FormEvent) {
    e.preventDefault();
    if (!holidayForm.name.trim()) {
      toast.error('Nama hari libur wajib diisi');
      return;
    }
    setSavingHoliday(true);
    try {
      if (holidayForm.editingId) {
        await api(`/holidays/${holidayForm.editingId}`, {
          method: 'PUT',
          body: {
            date: holidayForm.date,
            name: holidayForm.name.trim(),
            type: holidayForm.type,
            notes: holidayForm.notes.trim(),
          },
        });
        toast.success('Hari libur berhasil diperbarui');
      } else if (holidayForm.mode === 'range') {
        await api('/holidays', {
          method: 'POST',
          body: {
            startDate: holidayForm.startDate,
            endDate: holidayForm.endDate,
            name: holidayForm.name.trim(),
            type: holidayForm.type,
            notes: holidayForm.notes.trim(),
          },
        });
        toast.success('Rentang hari libur berhasil ditambahkan');
      } else {
        await api('/holidays', {
          method: 'POST',
          body: {
            date: holidayForm.date,
            name: holidayForm.name.trim(),
            type: holidayForm.type,
            notes: holidayForm.notes.trim(),
          },
        });
        toast.success('Hari libur berhasil ditambahkan');
      }
      setHolidayForm(defaultHolidayForm(month, year));
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingHoliday(false);
    }
  }

  async function confirmDeleteHoliday(id: number) {
    setDeletingHoliday(true);
    try {
      await api(`/holidays/${id}`, { method: 'DELETE' });
      toast.success('Hari libur berhasil dihapus');
      setDeleteTarget(null);
      if (holidayForm.editingId === id) setHolidayForm(defaultHolidayForm(month, year));
      await load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setDeletingHoliday(false);
    }
  }

  const holidayList = data?.holidays ?? [];

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100vh-4rem)] min-h-[620px] flex-col bg-white sm:-mx-6 lg:-mx-8">
      {/* Bar atas kalender */}
      <div className="flex flex-wrap items-center gap-2 border-b border-ink-200/80 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => moveMonth(-1)}
            className="grid h-9 w-9 place-items-center rounded-xl border border-ink-200 text-ink-500 transition hover:bg-ink-50 hover:text-ink-900"
            aria-label="Bulan sebelumnya"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            onClick={() => moveMonth(1)}
            className="grid h-9 w-9 place-items-center rounded-xl border border-ink-200 text-ink-500 transition hover:bg-ink-50 hover:text-ink-900"
            aria-label="Bulan berikutnya"
          >
            <ChevronRight size={18} />
          </button>
        </div>
        <div className="ml-1 flex items-center gap-2">
          <CalendarDays size={18} className="text-brand-600" />
          <h1 className="text-lg font-extrabold tracking-tight text-ink-900">{data?.period.label ?? `${monthOptions()[month - 1]?.label} ${year}`}</h1>
        </div>
        <Button variant="outline" size="sm" onClick={goToday} className="ml-1">Hari Ini</Button>
        <div className="ml-1 flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white p-1">
          <Select
            value={month}
            onChange={(e) => { setMonth(Number(e.target.value)); setSelectedDate(null); }}
            className="h-7 w-auto border-0 text-xs font-bold shadow-none focus:ring-0"
            aria-label="Bulan"
          >
            {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <Select
            value={year}
            onChange={(e) => { setYear(Number(e.target.value)); setSelectedDate(null); }}
            className="h-7 w-auto border-0 text-xs font-bold shadow-none focus:ring-0"
            aria-label="Tahun"
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          {isStaff && (
            <>
              <div className="flex items-center gap-1.5">
                <Users size={15} className="text-ink-400" />
                <Select
                  value={employeeFilter}
                  onChange={(e) => { setEmployeeFilter(e.target.value); setSelectedDate(null); }}
                  className="h-9 w-auto text-xs font-semibold"
                  aria-label="Filter karyawan"
                >
                  <option value="">Semua karyawan</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.fullName}</option>
                  ))}
                </Select>
              </div>
              <Button size="sm" icon={<CalendarPlus size={15} />} onClick={openHolidayModal}>
                Kelola Hari Libur
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Legenda */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-ink-100 px-4 py-2 text-[11px] text-ink-500 sm:px-5">
        {STATUS_ORDER.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-md px-1 text-[10px] font-bold ring-1 ring-inset ${STATUS_CHIP[s]}`}>{STATUS_SHORT[s]}</span>
            {STATUS_LABEL[s]}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded border border-red-200 bg-red-50" /> Libur Nasional / Cuti Bersama
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-3.5 w-3.5 rounded border border-ink-200 bg-ink-50" /> Akhir Pekan
        </span>
        <span className="ml-auto hidden text-ink-400 sm:block">Klik tanggal untuk melihat rincian absensi</span>
      </div>

      {/* Grid kalender */}
      {loading && !data ? (
        <div className="flex-1 p-5">
          <Skeleton className="h-full min-h-[400px] w-full rounded-2xl" />
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col px-3 pb-3 pt-2 sm:px-4 sm:pb-4">
          <div className="grid grid-cols-7 border-b border-ink-100 pb-1.5">
            {DAY_LABELS.map((label, i) => (
              <div key={label} className={`px-2 text-center text-[11px] font-bold uppercase tracking-wide ${i >= 5 ? 'text-red-400' : 'text-ink-400'}`}>
                {label}
              </div>
            ))}
          </div>
          <div
            className="grid min-h-0 flex-1 grid-cols-7 gap-1.5 pt-1.5"
            style={{ gridTemplateRows: `repeat(${Math.max(weeks.length, 5)}, minmax(0, 1fr))` }}
          >
            {weeks.flatMap((row, ri) =>
              row.map((day, ci) => {
                if (!day) {
                  return <div key={`empty-${ri}-${ci}`} className="rounded-xl bg-ink-50/40" />;
                }
                const isToday = day.date === data?.today;
                const isPast = day.date < (data?.today ?? '');
                const names = day.records.slice(0, 2).map((r) => r.employeeName.split(' ')[0]).join(', ');
                const holiday = day.holiday;
                const cellClass = `group relative flex min-h-0 flex-col overflow-hidden rounded-xl border p-1.5 text-left transition sm:p-2 ${
                  holiday
                    ? holiday.type === 'libur_nasional'
                      ? 'border-red-200 bg-red-50/70 hover:bg-red-50'
                      : 'border-amber-200 bg-amber-50/70 hover:bg-amber-50'
                    : day.isWeekend
                      ? 'border-ink-100 bg-ink-50/60 hover:bg-ink-100/60'
                      : 'border-ink-200/70 bg-white hover:border-brand-300 hover:bg-brand-50/30'
                } ${isToday ? 'ring-2 ring-brand-500 ring-offset-1' : ''}`;
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(day.date)}
                    className={cellClass}
                    aria-label={`Tanggal ${day.day}${holiday ? `, ${holiday.name}` : ''}`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span className={`grid h-6 min-w-6 place-items-center rounded-lg px-1 text-xs font-extrabold ${
                        isToday ? 'bg-brand-600 text-white' : holiday ? 'text-red-700' : day.isWeekend ? 'text-red-400' : 'text-ink-800'
                      }`}>
                        {day.day}
                      </span>
                      {holiday && (
                        <span className={`hidden truncate rounded-md px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide sm:inline ${
                          holiday.type === 'libur_nasional' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                        }`}>
                          {holiday.type === 'libur_nasional' ? 'Libur' : 'Cuti Bersama'}
                        </span>
                      )}
                    </div>

                    {holiday && (
                      <div className={`mt-0.5 truncate text-[10px] font-semibold leading-tight ${holiday.type === 'libur_nasional' ? 'text-red-700' : 'text-amber-800'}`} title={holiday.name}>
                        {holiday.name}
                      </div>
                    )}

                    {day.records.length > 0 ? (
                      <>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {STATUS_ORDER.filter((s) => day.counts[s] > 0).map((s) => (
                            <span
                              key={s}
                              title={`${STATUS_LABEL[s]}: ${day.counts[s]}`}
                              className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold ring-1 ring-inset ${STATUS_CHIP[s]}`}
                            >
                              {STATUS_SHORT[s]} {day.counts[s]}
                            </span>
                          ))}
                        </div>
                        {!isStaff ? (
                          <div className="mt-1 truncate text-[10px] text-ink-500">
                            {day.records[0]!.checkIn ? `${day.records[0]!.checkIn}${day.records[0]!.checkOut ? `–${day.records[0]!.checkOut}` : ''}` : STATUS_LABEL[day.records[0]!.status]}
                          </div>
                        ) : (
                          <div className="mt-1 truncate text-[10px] text-ink-400 group-hover:text-ink-600">
                            {names}{day.records.length > 2 ? ` +${day.records.length - 2}` : ''}
                          </div>
                        )}
                      </>
                    ) : (
                      !holiday && !day.isWeekend && isPast && (
                        <div className="mt-1 text-[10px] italic text-ink-300">Belum tercatat</div>
                      )
                    )}
                  </button>
                );
              }),
            )}
          </div>
          {!isStaff && data && (
            <div className="mt-2 text-center text-[11px] text-ink-400">
              Menampilkan kalender kehadiran Anda. Data cuti/izin yang disetujui tampil pada tanggal terkait.
            </div>
          )}
        </div>
      )}

      {/* Modal rincian tanggal */}
      <Modal
        open={Boolean(selectedDate)}
        onClose={() => setSelectedDate(null)}
        title={selectedDate ? formatDate(selectedDate, { withDay: true }) : ''}
        subtitle={selectedDay?.holiday
          ? `${TYPE_LABEL[selectedDay.holiday.type]} — ${selectedDay.holiday.name}`
          : selectedDay
            ? `${selectedDay.counts.total} catatan absensi`
            : undefined}
        size="lg"
        footer={<Button variant="outline" onClick={() => setSelectedDate(null)}>Tutup</Button>}
      >
        {selectedDate && (
          <div className="space-y-4">
            {selectedDay?.holiday && (
              <div className={`flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${
                selectedDay.holiday.type === 'libur_nasional'
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}>
                <CalendarDays size={16} />
                <span>{selectedDay.holiday.name}</span>
                <Badge tone={selectedDay.holiday.type === 'libur_nasional' ? 'danger' : 'warning'} className="ml-auto">
                  {TYPE_LABEL[selectedDay.holiday.type]}
                </Badge>
              </div>
            )}

            {!selectedDay || selectedDay.records.length === 0 ? (
              <EmptyState
                icon={<CalendarDays size={24} />}
                title="Belum ada catatan absensi"
                description={
                  selectedDay?.holiday
                    ? 'Tanggal ini ditandai sebagai hari libur, sehingga tidak dihitung alpha.'
                    : selectedDay?.isWeekend
                      ? 'Tanggal ini adalah akhir pekan.'
                      : 'Tidak ada karyawan yang tercatat absensinya pada tanggal ini.'
                }
              />
            ) : (
              <div className="overflow-hidden rounded-xl border border-ink-200">
                <div className="max-h-[52vh] overflow-y-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 z-10 bg-ink-50 text-[11px] font-bold uppercase tracking-wide text-ink-400">
                      <tr>
                        <th className="px-3.5 py-2.5">Karyawan</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Masuk</th>
                        <th className="px-3 py-2.5">Pulang</th>
                        <th className="px-3 py-2.5">Terlambat / Lembur</th>
                        <th className="px-3 py-2.5">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-ink-100">
                      {selectedDay.records.map((r) => (
                        <RecordRow key={`${r.employeeId}-${r.status}`} record={r} />
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal kelola hari libur */}
      <Modal
        open={holidayOpen}
        onClose={() => { setHolidayOpen(false); setDeleteTarget(null); }}
        title="Kelola Hari Libur"
        subtitle={`Hari libur pada ${data?.period.label ?? ''} — tidak dihitung sebagai hari kerja efektif & tidak dihitung alpha.`}
        size="lg"
        footer={<Button variant="outline" onClick={() => { setHolidayOpen(false); setDeleteTarget(null); }}>Tutup</Button>}
      >
        <div className="space-y-5">
          {/* Daftar libur bulan ini */}
          <div>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">
              Hari Libur Bulan Ini ({holidayList.length})
            </div>
            {holidayList.length === 0 ? (
              <div className="rounded-xl bg-ink-50 px-4 py-4 text-center text-xs text-ink-500">
                Belum ada hari libur pada {data?.period.label}. Tambahkan lewat formulir di bawah.
              </div>
            ) : (
              <div className="space-y-2">
                {holidayList.map((h) => (
                  <div key={h.id} className="rounded-xl border border-ink-200 px-3.5 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-xs font-extrabold ${
                        h.type === 'libur_nasional' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800'
                      }`}>
                        {formatDate(h.date, { short: true }).split(' ').slice(0, 1)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-ink-900">{h.name}</div>
                        <div className="text-[11px] text-ink-500">
                          {formatDate(h.date, { withDay: true })} · {TYPE_LABEL[h.type]}
                          {h.notes ? ` · ${h.notes}` : ''}
                        </div>
                      </div>
                      {deleteTarget === h.id ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button size="sm" variant="danger" loading={deletingHoliday} onClick={() => void confirmDeleteHoliday(h.id)}>Hapus</Button>
                          <Button size="sm" variant="outline" onClick={() => setDeleteTarget(null)}>Batal</Button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEditHoliday(h)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700"
                            title="Ubah"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(h.id)}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600"
                            title="Hapus"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
            <p className="mt-2 text-[11px] text-ink-400">
              Setelah menambah atau menghapus hari libur, klik <b>Hitung Ulang</b> pada draft penggajian periode terkait agar angka prorata & auto-alpha ikut menyesuaikan.
            </p>
          </div>

          {/* Form tambah / ubah */}
          <form onSubmit={submitHoliday} className="space-y-4 rounded-xl border border-ink-200 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-wide text-ink-400">
                {holidayForm.editingId ? 'Ubah Hari Libur' : 'Tambah Hari Libur Baru'}
              </div>
              {!holidayForm.editingId && (
                <div className="flex rounded-lg bg-ink-100 p-1 text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => setHolidayForm((f) => ({ ...f, mode: 'single' }))}
                    className={`rounded-md px-3 py-1 transition ${holidayForm.mode === 'single' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800'}`}
                  >
                    Satu tanggal
                  </button>
                  <button
                    type="button"
                    onClick={() => setHolidayForm((f) => ({ ...f, mode: 'range' }))}
                    className={`rounded-md px-3 py-1 transition ${holidayForm.mode === 'range' ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800'}`}
                  >
                    Rentang tanggal
                  </button>
                </div>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Nama Hari Libur" required>
                <Input
                  value={holidayForm.name}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="cth. Tahun Baru 2027 / Cuti Bersama Idul Fitri"
                  maxLength={120}
                  required
                />
              </Field>
              <Field label="Jenis" required>
                <Select
                  value={holidayForm.type}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, type: e.target.value as HolidayType }))}
                  aria-label="Jenis hari libur"
                >
                  <option value="libur_nasional">Libur Nasional</option>
                  <option value="cuti_bersama">Cuti Bersama</option>
                </Select>
              </Field>

              {holidayForm.editingId || holidayForm.mode === 'single' ? (
                <Field label="Tanggal" required>
                  <Input
                    type="date"
                    value={holidayForm.date}
                    onChange={(e) => setHolidayForm((f) => ({ ...f, date: e.target.value }))}
                    required
                  />
                </Field>
              ) : (
                <>
                  <Field label="Tanggal Mulai" required>
                    <Input
                      type="date"
                      value={holidayForm.startDate}
                      onChange={(e) => setHolidayForm((f) => ({ ...f, startDate: e.target.value }))}
                      required
                    />
                  </Field>
                  <Field label="Tanggal Selesai" required>
                    <Input
                      type="date"
                      value={holidayForm.endDate}
                      onChange={(e) => setHolidayForm((f) => ({ ...f, endDate: e.target.value }))}
                      required
                    />
                  </Field>
                </>
              )}

              <Field label="Keterangan" className={holidayForm.editingId || holidayForm.mode === 'single' ? 'sm:col-span-1' : 'sm:col-span-2'}>
                <Textarea
                  value={holidayForm.notes}
                  onChange={(e) => setHolidayForm((f) => ({ ...f, notes: e.target.value }))}
                  placeholder="Opsional"
                  rows={2}
                  maxLength={255}
                />
              </Field>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              {holidayForm.editingId && (
                <Button type="button" variant="outline" onClick={() => setHolidayForm(defaultHolidayForm(month, year))}>
                  Batal Ubah
                </Button>
              )}
              <Button type="submit" loading={savingHoliday} icon={<CalendarPlus size={15} />}>
                {holidayForm.editingId ? 'Simpan Perubahan' : holidayForm.mode === 'range' ? 'Tambah Rentang Libur' : 'Tambah Hari Libur'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}

function RecordRow({ record: r }: { record: CalendarRecord }) {
  const late = r.lateMinutes > 0 ? lateLabel(r.lateMinutes) : '';
  const overtime = r.overtimeMinutes > 0 ? overtimeLabel(r.overtimeMinutes) : '';
  const timing = [late, overtime].filter(Boolean).join(' · ') || '—';
  return (
    <tr className="align-top">
      <td className="px-3.5 py-2.5">
        <div className="flex items-center gap-2.5">
          <Avatar name={r.employeeName} size="sm" />
          <div>
            <div className="text-sm font-semibold text-ink-900">{r.employeeName}</div>
            <div className="text-[11px] text-ink-400">{r.employeeCode} · {r.departmentName}</div>
          </div>
        </div>
      </td>
      <td className="px-3 py-2.5">
        <Badge tone={statusTone(r.status)}>{STATUS_LABEL[r.status]}</Badge>
      </td>
      <td className="num px-3 py-2.5 text-ink-700">{r.checkIn ?? '—'}</td>
      <td className="num px-3 py-2.5 text-ink-700">{r.checkOut ?? '—'}</td>
      <td className="px-3 py-2.5 text-xs text-ink-500">{timing}</td>
      <td className="max-w-[180px] px-3 py-2.5 text-xs text-ink-500">{r.notes || '—'}</td>
    </tr>
  );
}
