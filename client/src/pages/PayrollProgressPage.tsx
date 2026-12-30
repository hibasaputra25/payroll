import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, CalendarCheck2, CalendarDays, Coins, FileSpreadsheet, PiggyBank,
  TrendingUp, Wallet2,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadUrl } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { PayrollProgressReport } from '../lib/types';
import { currentPeriod, formatDate, formatRupiah, monthOptions, overtimeLabel } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Select, Skeleton } from '../components/ui';

const COL = { hiddenSm: 'hidden sm:table-cell', hiddenMd: 'hidden md:table-cell', hiddenLg: 'hidden lg:table-cell' } as const;

export default function PayrollProgressPage() {
  const { user } = useAuth();
  const isStaff = user?.role === 'admin' || user?.role === 'hrd';
  const period = currentPeriod();
  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [data, setData] = useState<PayrollProgressReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<PayrollProgressReport>('/payroll-progress', { query: { month, year } }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month, year]);

  useEffect(() => { void load(); }, [load]);

  const years = useMemo(() => {
    const set = new Set<number>();
    for (let i = 0; i < 5; i++) set.add(period.year - 2 + i);
    set.add(year);
    return [...set].sort((a, b) => a - b);
  }, [period.year, year]);

  const q = { month, year };
  const isCurrentMonth = data?.period.month === period.month && data?.period.year === period.year;
  const hasData = !!data && data.items.length > 0;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Progres Gaji"
        description="Perolehan gaji secara prorata dari awal bulan sampai hari ini — dihitung dari hari kerja & catatan absensi yang sudah masuk."
        icon={<TrendingUp size={20} />}
        actions={
          hasData ? (
            <>
              <Button
                variant="outline"
                icon={<FileSpreadsheet size={16} />}
                onClick={() => { window.location.href = downloadUrl('/payroll-progress/export', q); }}
              >
                Export Excel
              </Button>
              {isStaff && (
                <Link to={`/reports?month=${month}&year=${year}`}>
                  <Button variant="outline" icon={<CalendarCheck2 size={16} />}>Laporan Bulanan</Button>
                </Link>
              )}
            </>
          ) : undefined
        }
      />

      {/* Filter periode */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white p-1.5">
          <CalendarDays size={16} className="ml-2 text-ink-400" />
          <Select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0"
            aria-label="Bulan"
          >
            {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <Select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0"
            aria-label="Tahun"
          >
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
        {data && (
          <span className="text-xs text-ink-500">
            Rentang: <b>{data.range.startLabel}</b> s.d. <b>{data.range.endLabel}</b> · {data.range.workingDays} hari kerja
          </span>
        )}
      </div>

      {loading ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 w-full rounded-2xl" />)}
          </div>
          <Skeleton className="h-72 w-full rounded-2xl" />
        </div>
      ) : !data ? null : !hasData ? (
        <Card>
          <EmptyState
            icon={<Coins size={26} />}
            title={isCurrentMonth ? 'Belum ada karyawan aktif untuk dihitung' : 'Tidak ada data perolehan untuk periode ini'}
            description={
              data.period.year * 12 + data.period.month > period.year * 12 + period.month
                ? `Periode ${data.period.label} belum dimulai. Progres gaji hanya dapat dilihat dari bulan berjalan.`
                : 'Belum ada karyawan aktif yang tanggal masuknya sudah tercapai pada rentang tanggal ini.'
            }
            action={
              isStaff ? (
                <Link to="/attendance">
                  <Button icon={<CalendarCheck2 size={16} />}>Buka Halaman Absensi</Button>
                </Link>
              ) : (
                <Link to="/leaves">
                  <Button icon={<CalendarCheck2 size={16} />}>Ajukan Cuti / Izin</Button>
                </Link>
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* Ringkasan */}
          <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card padding="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Karyawan</span>
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><Coins size={17} /></div>
              </div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">{data.totals.employeeCount}</div>
              <div className="mt-1 text-xs text-ink-500">Aktif s.d. {data.range.endLabel}</div>
            </Card>
            <Card padding="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Gaji Pokok (Prorata)</span>
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-sky-50 text-sky-600"><Wallet2 size={17} /></div>
              </div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">{formatRupiah(data.totals.baseSalaryTotal)}</div>
              <div className="mt-1 text-xs text-ink-500">Tunjangan {formatRupiah(data.totals.allowanceTotal, { compact: true })}</div>
            </Card>
            <Card padding="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Potongan</span>
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-600"><AlertTriangle size={17} /></div>
              </div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">−{formatRupiah(data.totals.deductionTotal)}</div>
              <div className="mt-1 text-xs text-ink-500">Alpha & denda keterlambatan</div>
            </Card>
            <Card padding="p-5" className="border-brand-300 bg-gradient-to-br from-brand-600 to-brand-800 text-white">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-brand-100">Total Perolehan</span>
                <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-white"><PiggyBank size={17} /></div>
              </div>
              <div className="num mt-2 text-2xl font-extrabold">{formatRupiah(data.totals.netTotal)}</div>
              <div className="mt-1 text-xs text-brand-100">Sampai {data.range.endLabel}</div>
            </Card>
          </div>

          {/* Tabel */}
          <Card padding="p-0" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ink-100 p-5">
              <CardHeader
                title="Perolehan Gaji per Karyawan"
                subtitle="Gaji pokok prorata + tunjangan tetap − potongan alpha & denda telat (lembur terpisah)."
                icon={<CalendarCheck2 size={17} />}
              />
              <span className="text-xs text-ink-400">Klik baris untuk melihat rincian absensi</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-50/60 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-400">
                    <th className="px-4 py-3">Karyawan</th>
                    <th className={`num ${COL.hiddenSm} px-3 py-3 text-right`}>Hari Kerja</th>
                    <th className={`num ${COL.hiddenSm} px-3 py-3 text-right`}>Hadir</th>
                    <th className={`num ${COL.hiddenMd} px-3 py-3 text-right`}>Telat</th>
                    <th className={`num ${COL.hiddenMd} px-3 py-3 text-right`}>Alpha</th>
                    <th className={`num ${COL.hiddenLg} px-3 py-3 text-right`}>Belum Tercatat</th>
                    <th className={`num ${COL.hiddenLg} px-3 py-3 text-right`}>Lembur</th>
                    <th className="num px-3 py-3 text-right">Gaji Pokok</th>
                    <th className={`num ${COL.hiddenSm} px-3 py-3 text-right`}>Tunjangan</th>
                    <th className={`num ${COL.hiddenMd} px-3 py-3 text-right`}>Potongan</th>
                    <th className="num px-4 py-3 text-right">Perolehan</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((r) => (
                    <Fragment key={r.employeeId}>
                      <tr
                        onClick={() => setDetail(detail === r.employeeId ? null : r.employeeId)}
                        className="cursor-pointer border-b border-ink-50 transition-colors hover:bg-brand-50/40"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-ink-900">{r.employeeName}</div>
                          <div className="text-[11px] text-ink-400">
                            {r.employeeCode} · {r.departmentName}
                            {r.prorated && <span className="ml-1.5 inline-flex items-center rounded-full bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">Prorata</span>}
                          </div>
                        </td>
                        <td className={`num ${COL.hiddenSm} px-3 py-3 text-right text-ink-600`}>{r.workingDays}</td>
                        <td className={`num ${COL.hiddenSm} px-3 py-3 text-right text-emerald-700`}>{r.presentDays}</td>
                        <td className={`num ${COL.hiddenMd} px-3 py-3 text-right ${r.lateDays > 0 ? 'text-amber-700' : 'text-ink-400'}`}>{r.lateDays}</td>
                        <td className={`num ${COL.hiddenMd} px-3 py-3 text-right ${r.absentDays > 0 ? 'text-red-600' : 'text-ink-400'}`}>{r.absentDays}</td>
                        <td className={`num ${COL.hiddenLg} px-3 py-3 text-right`}>
                          {r.unrecordedDays > 0
                            ? <Badge tone="warning">{r.unrecordedDays} hari</Badge>
                            : <span className="text-ink-300">—</span>}
                        </td>
                        <td className={`num ${COL.hiddenLg} px-3 py-3 text-right text-ink-600`}>{overtimeLabel(r.overtimeMinutes)}</td>
                        <td className="num px-3 py-3 text-right text-ink-700">{formatRupiah(r.baseSalary)}</td>
                        <td className={`num ${COL.hiddenSm} px-3 py-3 text-right text-ink-700`}>{formatRupiah(r.allowanceTotal)}</td>
                        <td className={`num ${COL.hiddenMd} px-3 py-3 text-right ${r.deductionTotal > 0 ? 'text-red-600' : 'text-ink-300'}`}>
                          {r.deductionTotal > 0 ? `−${formatRupiah(r.deductionTotal)}` : '—'}
                        </td>
                        <td className="num px-4 py-3 text-right font-extrabold text-brand-700">{formatRupiah(r.net)}</td>
                      </tr>
                      {detail === r.employeeId && (
                        <tr className="border-b border-ink-100 bg-ink-50/40">
                          <td colSpan={11} className="px-4 py-4">
                            <div className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
                              <div className="rounded-xl bg-white p-3 ring-1 ring-ink-100">
                                <div className="font-semibold text-ink-700">Rincian Perolehan</div>
                                <ul className="mt-1.5 space-y-1 text-ink-500">
                                  <li className="flex justify-between gap-2"><span>Gaji pokok {r.prorated ? '(prorata)' : ''}</span><span className="num font-semibold text-ink-900">{formatRupiah(r.baseSalary)}</span></li>
                                  <li className="flex justify-between gap-2"><span>Tunjangan tetap</span><span className="num font-semibold text-ink-900">{formatRupiah(r.allowanceTotal)}</span></li>
                                  <li className="flex justify-between gap-2"><span>Lembur ({overtimeLabel(r.overtimeMinutes)})</span><span className="num font-semibold text-ink-900">{formatRupiah(r.overtimePay)}</span></li>
                                  <li className="flex justify-between gap-2"><span>Potongan alpha ({r.absentDays} hari)</span><span className="num font-semibold text-red-600">−{formatRupiah(r.alphaDeduction)}</span></li>
                                  <li className="flex justify-between gap-2"><span>Denda telat ({r.lateDays} hari)</span><span className="num font-semibold text-red-600">−{formatRupiah(r.lateDeduction)}</span></li>
                                  <li className="mt-1 flex justify-between gap-2 border-t border-ink-100 pt-1.5"><span className="font-semibold text-ink-700">Perolehan</span><span className="num font-extrabold text-brand-700">{formatRupiah(r.net)}</span></li>
                                </ul>
                              </div>
                              <div className="rounded-xl bg-white p-3 ring-1 ring-ink-100">
                                <div className="font-semibold text-ink-700">Ringkasan Absensi</div>
                                <ul className="mt-1.5 space-y-1 text-ink-500">
                                  <li className="flex justify-between gap-2"><span>Hari kerja dihitung</span><span className="num font-semibold text-ink-900">{r.workingDays}</span></li>
                                  <li className="flex justify-between gap-2"><span>Sudah tercatat</span><span className="num font-semibold text-ink-900">{r.recordedDays}</span></li>
                                  <li className="flex justify-between gap-2"><span>Hadir / terlambat</span><span className="num font-semibold text-ink-900">{r.presentDays} / {r.lateDays}</span></li>
                                  <li className="flex justify-between gap-2"><span>Izin / sakit / cuti</span><span className="num font-semibold text-ink-900">{r.paidLeaveDays}</span></li>
                                  <li className="flex justify-between gap-2"><span>Alpha</span><span className="num font-semibold text-red-600">{r.absentDays}</span></li>
                                  <li className="flex justify-between gap-2"><span>Belum tercatat</span><span className="num font-semibold text-amber-700">{r.unrecordedDays}</span></li>
                                </ul>
                              </div>
                              <div className="rounded-xl bg-white p-3 ring-1 ring-ink-100 lg:col-span-2">
                                <div className="font-semibold text-ink-700">Cara hitung</div>
                                <p className="mt-1.5 leading-relaxed text-ink-500">
                                  <b>Gaji pokok</b> = gaji pokok × {r.workingDays} hari kerja ÷ jumlah hari kerja bulan ini.
                                  Tunjangan tetap dibayar penuh. Potongan alpha & denda telat hanya memakai catatan absensi
                                  yang sudah ada — hari yang belum tercatat <b>tidak</b> otomatis dianggap alpha.
                                  Angka ini adalah perolehan prorata s.d. {formatDate(data.range.end)}, belum termasuk BPJS/PPh 21
                                  dan belum final (gaji final dihitung di menu Penggajian).
                                </p>
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
