import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BarChart3, CalendarDays, Download, FileSpreadsheet, Printer, Wallet2, AlertTriangle, Users, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadUrl } from '../lib/api';
import type { ReportResponse } from '../lib/types';
import { currentPeriod, formatRupiah, monthOptions, STATUS_LABEL } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Select, Spinner, statusTone } from '../components/ui';

const COLORS = ['#118263', '#41bc95', '#f59e0b', '#0ea5e9', '#8b5cf6', '#ef4444', '#14b8a6'];

export default function ReportsPage() {
  const period = currentPeriod();
  const [month, setMonth] = useState(period.month);
  const [year, setYear] = useState(period.year);
  const [initialized, setInitialized] = useState(false);
  const [data, setData] = useState<ReportResponse | null>(null);
  const [loading, setLoading] = useState(true);

  // Pilih periode terbaru yang tersedia (final/paid) sebagai default saat halaman pertama dibuka
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const slips = await api<{ periods: { month: number; year: number }[] }>('/payslips');
        if (!cancelled && slips.periods?.length) {
          const latest = slips.periods[0]!;
          setMonth(latest.month);
          setYear(latest.year);
        }
      } catch {
        /* fallback ke bulan berjalan */
      } finally {
        if (!cancelled) setInitialized(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const load = useCallback(async () => {
    if (!initialized) return;
    setLoading(true);
    try {
      setData(await api<ReportResponse>('/reports/payroll', { query: { month, year } }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [month, year, initialized]);

  useEffect(() => { void load(); }, [load]);

  const deptChart = useMemo(
    () => (data?.byDepartment ?? []).map((d) => ({ name: d.department, net: d.net })),
    [data],
  );

  const years = Array.from({ length: 5 }, (_, i) => period.year - 2 + i);
  const q = { month, year };

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Laporan Rekapitulasi Penggajian"
        description="Rekap bulanan penggajian: total pendapatan, potongan, gaji bersih, serta rincian per departemen dan per karyawan."
        icon={<BarChart3 size={20} />}
        actions={
          data?.available ? (
            <>
              <Button variant="outline" icon={<FileSpreadsheet size={16} />} onClick={() => { window.location.href = downloadUrl('/reports/payroll/export', { ...q, format: 'csv' }); }}>Export CSV</Button>
              <Button variant="outline" icon={<Download size={16} />} onClick={() => { window.location.href = downloadUrl('/reports/payroll/export', q); }}>Export Excel</Button>
              <Button icon={<Printer size={16} />} onClick={() => window.print()}>Cetak</Button>
            </>
          ) : undefined
        }
      />

      <div className="no-print mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-white p-1.5">
          <CalendarDays size={16} className="ml-2 text-ink-400" />
          <Select value={month} onChange={(e) => setMonth(Number(e.target.value))} className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0">
            {monthOptions().map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
          <Select value={year} onChange={(e) => setYear(Number(e.target.value))} className="h-8 w-auto border-0 text-xs font-bold shadow-none focus:ring-0">
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </Select>
        </div>
        <span className="text-xs text-ink-500">Laporan hanya tersedia untuk penggajian berstatus <b>Final</b> atau <b>Sudah Dibayar</b>.</span>
      </div>

      {loading ? (
        <Spinner />
      ) : !data ? null : !data.available ? (
        <Card>
          <EmptyState
            icon={<AlertTriangle size={24} />}
            title={data.reason === 'draft' ? 'Penggajian periode ini masih draft' : 'Belum ada penggajian untuk periode ini'}
            description={
              data.reason === 'draft'
                ? 'Finalisasi penggajian terlebih dahulu agar laporan rekapitulasi dapat ditampilkan.'
                : 'Buat periode penggajian dan finalisasi untuk menghasilkan laporan bulanan.'
            }
            action={
              data.payroll && 'id' in data.payroll ? (
                <Link to={`/payrolls/${(data.payroll as { id: number }).id}`}><Button icon={<ArrowRight size={16} />}>Buka Penggajian Periode Ini</Button></Link>
              ) : (
                <Link to="/payrolls"><Button icon={<Wallet2 size={16} />}>Ke Halaman Penggajian</Button></Link>
              )
            }
          />
        </Card>
      ) : (
        <div className="print-area">
          {/* Header cetak */}
          <div className="mb-4 hidden items-center justify-between border-b-2 border-ink-900 pb-3 print:flex">
            <div>
              <div className="text-lg font-extrabold">LAPORAN REKAPITULASI PENGGAJIAN</div>
              <div className="text-sm">Periode: {data.periodLabel}</div>
            </div>
            <div className="text-right text-xs text-ink-500">
              Status: {STATUS_LABEL[data.payroll?.status ?? '']}<br />
              Dicetak: {new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>

          {/* Summary cards */}
          <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card padding="p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Karyawan</span><div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><Users size={17} /></div></div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">{data.totals!.employeeCount}</div>
              <div className="mt-1 text-xs text-ink-500">Digaji pada {data.periodLabel}</div>
            </Card>
            <Card padding="p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Total Pendapatan</span><div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Wallet2 size={17} /></div></div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">{data.formatted!.grossTotal}</div>
              <div className="mt-1 text-xs text-ink-500">Gaji pokok {formatRupiah(data.totals!.baseSalaryTotal, { compact: true })} · tunjangan {formatRupiah(data.totals!.allowanceTotal, { compact: true })}</div>
            </Card>
            <Card padding="p-5">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Total Potongan</span><div className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-600"><AlertTriangle size={17} /></div></div>
              <div className="num mt-2 text-2xl font-extrabold text-ink-900">{data.formatted!.deductionTotal}</div>
              <div className="mt-1 text-xs text-ink-500">Termasuk PPh 21 {formatRupiah(data.totals!.pph21Total, { compact: true })}</div>
            </Card>
            <Card padding="p-5" className="border-brand-300 bg-gradient-to-br from-brand-600 to-brand-800 text-white">
              <div className="flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-wide text-brand-100">Gaji Bersih</span><div className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-white"><BarChart3 size={17} /></div></div>
              <div className="num mt-2 text-2xl font-extrabold">{data.formatted!.netTotal}</div>
              <div className="mt-1 text-xs text-brand-100">Total take home pay periode ini</div>
            </Card>
          </div>

          <div className="mb-4 grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3 print-shadow-none">
              <CardHeader title="Gaji Bersih per Departemen" subtitle={`Perbandingan pengeluaran gaji ${data.periodLabel}`} icon={<BarChart3 size={17} />} />
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptChart} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#8b9994' }} axisLine={false} tickLine={false} interval={0} tickFormatter={(v: string) => (v.length > 12 ? `${v.slice(0, 12)}…` : v)} />
                    <YAxis tick={{ fontSize: 10, fill: '#8b9994' }} axisLine={false} tickLine={false} width={52} tickFormatter={(v: number) => `${(v / 1_000_000).toFixed(0)} jt`} />
                    <Tooltip formatter={(value) => [formatRupiah(value as number), 'Gaji Bersih']} contentStyle={{ borderRadius: 12, border: '1px solid #dbe4e0', fontSize: 12 }} />
                    <Bar dataKey="net" radius={[8, 8, 0, 0]} maxBarSize={56}>
                      {deptChart.map((entry, i) => <Cell key={entry.name} fill={COLORS[i % COLORS.length]} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="lg:col-span-2 print-shadow-none" padding="p-0">
              <div className="p-5 pb-0"><CardHeader title="Rekap per Departemen" icon={<Users size={17} />} /></div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-ink-100 bg-ink-50/60 text-[10px] font-bold uppercase text-ink-400">
                      <th className="px-4 py-2.5">Departemen</th>
                      <th className="px-4 py-2.5 text-center">Karyawan</th>
                      <th className="px-4 py-2.5 text-right">Gaji Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {(data.byDepartment ?? []).map((d) => (
                      <tr key={d.department}>
                        <td className="px-4 py-2.5 font-semibold text-ink-900">{d.department}</td>
                        <td className="num px-4 py-2.5 text-center">{d.employeeCount}</td>
                        <td className="num px-4 py-2.5 text-right font-bold text-ink-900">{formatRupiah(d.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-ink-200 bg-ink-50/70 text-xs font-extrabold">
                      <td className="px-4 py-2.5">TOTAL</td>
                      <td className="num px-4 py-2.5 text-center">{data.totals!.employeeCount}</td>
                      <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.netTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          </div>

          <Card padding="p-0" className="print-shadow-none">
            <div className="p-5 pb-0">
              <CardHeader title="Rekap per Karyawan" subtitle={`${data.items!.length} karyawan — periode ${data.periodLabel}`} icon={<FileSpreadsheet size={17} />} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-ink-100 bg-ink-50/60 text-[10px] font-bold uppercase tracking-wider text-ink-400">
                    <th className="px-4 py-2.5">No</th>
                    <th className="px-4 py-2.5">NIK</th>
                    <th className="px-4 py-2.5">Nama</th>
                    <th className="px-4 py-2.5">Departemen</th>
                    <th className="px-4 py-2.5">Jabatan</th>
                    <th className="px-4 py-2.5 text-center">Hadir</th>
                    <th className="px-4 py-2.5 text-right">Gaji Pokok</th>
                    <th className="px-4 py-2.5 text-right">Tunjangan</th>
                    <th className="px-4 py-2.5 text-right">Bonus</th>
                    <th className="px-4 py-2.5 text-right">Lembur</th>
                    <th className="px-4 py-2.5 text-right">Pendapatan</th>
                    <th className="px-4 py-2.5 text-right">Potongan</th>
                    <th className="px-4 py-2.5 text-right">Gaji Bersih</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {(data.items ?? []).map((it, idx) => (
                    <tr key={it.itemId} className="hover:bg-ink-50/50">
                      <td className="px-4 py-2.5 text-ink-400">{idx + 1}</td>
                      <td className="px-4 py-2.5 font-mono text-[10px] text-ink-500">{it.employeeCode}</td>
                      <td className="px-4 py-2.5 font-semibold text-ink-900">{it.employeeName}</td>
                      <td className="px-4 py-2.5 text-ink-600">{it.departmentName}</td>
                      <td className="px-4 py-2.5 text-ink-600">{it.positionName}</td>
                      <td className="num px-4 py-2.5 text-center">{it.presentDays}</td>
                      <td className="num px-4 py-2.5 text-right">{formatRupiah(it.baseSalary)}</td>
                      <td className="num px-4 py-2.5 text-right">{formatRupiah(it.allowance)}</td>
                      <td className="num px-4 py-2.5 text-right">{it.bonus > 0 ? formatRupiah(it.bonus) : '-'}</td>
                      <td className="num px-4 py-2.5 text-right">{it.overtime > 0 ? formatRupiah(it.overtime) : '-'}</td>
                      <td className="num px-4 py-2.5 text-right font-semibold text-emerald-700">{formatRupiah(it.gross)}</td>
                      <td className="num px-4 py-2.5 text-right font-semibold text-red-600">−{formatRupiah(it.totalDeductions)}</td>
                      <td className="num px-4 py-2.5 text-right font-extrabold text-ink-900">{formatRupiah(it.netSalary)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-ink-200 bg-ink-50/70 text-xs font-extrabold">
                    <td className="px-4 py-2.5" colSpan={6}>TOTAL</td>
                    <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.baseSalaryTotal)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.allowanceTotal)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.bonusTotal)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.overtimeTotal)}</td>
                    <td className="num px-4 py-2.5 text-right text-emerald-700">{formatRupiah(data.totals!.grossTotal)}</td>
                    <td className="num px-4 py-2.5 text-right text-red-600">−{formatRupiah(data.totals!.deductionTotal)}</td>
                    <td className="num px-4 py-2.5 text-right">{formatRupiah(data.totals!.netTotal)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </Card>

          <div className="mt-4 flex items-center justify-between text-[11px] text-ink-400">
            <span>Status penggajian: <Badge tone={statusTone(data.payroll?.status ?? '')}>{STATUS_LABEL[data.payroll?.status ?? '']}</Badge></span>
            <span>Dicetak oleh SipGaji</span>
          </div>
        </div>
      )}
    </div>
  );
}
