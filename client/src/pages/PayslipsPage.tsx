import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Receipt, Search, Printer, Download, Eye } from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadUrl } from '../lib/api';
import type { PayslipListResponse } from '../lib/types';
import { currentPeriod, formatDate, formatRupiah, monthOptions, periodLabel, STATUS_LABEL } from '../lib/format';
import { Badge, Button, Card, EmptyState, Input, PageHeader, Select, Spinner, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function PayslipsPage() {
  const { user } = useAuth();
  const isEmployee = user?.role === 'karyawan';
  const [data, setData] = useState<PayslipListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query: Record<string, string | number> = {};
      if (period) {
        const [m, y] = period.split('-').map(Number);
        query.month = m!;
        query.year = y!;
      }
      setData(await api<PayslipListResponse>('/payslips', { query }));
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { void load(); }, [load]);

  const items = data?.items ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => !q || `${i.employeeName ?? ''} ${i.employeeCode ?? ''} ${i.slipNumber ?? ''} ${i.periodLabel}`.toLowerCase().includes(q));
  }, [items, search]);

  const totalNet = useMemo(() => items.reduce((a, b) => a + b.netSalary, 0), [items]);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Slip Gaji"
        description={isEmployee ? 'Daftar slip gaji Anda dari periode penggajian yang telah final.' : 'Slip gaji karyawan dari periode penggajian yang telah final atau sudah dibayar.'}
        icon={<Receipt size={20} />}
        actions={
          isEmployee ? undefined : (
            <Link to="/reports"><Button variant="outline" icon={<FileText size={16} />}>Rekap Bulanan</Button></Link>
          )
        }
      />

      {!isEmployee && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <Card padding="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Total Slip</div>
            <div className="num text-2xl font-extrabold text-ink-900">{items.length}</div>
          </Card>
          <Card padding="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Total Gaji Bersih</div>
            <div className="num text-2xl font-extrabold text-brand-700">{formatRupiah(totalNet, { compact: true })}</div>
          </Card>
          <Card padding="p-4">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">Periode Tersedia</div>
            <div className="num text-2xl font-extrabold text-ink-900">{data?.periods.length ?? 0}</div>
          </Card>
        </div>
      )}

      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          {!isEmployee && (
            <div className="relative min-w-[200px] flex-1 max-w-xs">
              <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
              <Input placeholder="Cari nama, NIK, nomor slip..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
            </div>
          )}
          {!isEmployee && (
            <Select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="min-w-[180px]"
            >
              <option value="">Semua Periode</option>
              {(data?.periods ?? []).map((p) => (
                <option key={`${p.year}-${p.month}`} value={`${p.month}-${p.year}`}>{p.label}</option>
              ))}
            </Select>
          )}
          <span className="ml-auto text-xs text-ink-500">{filtered.length} slip</span>
        </div>

        {loading ? <Spinner /> : filtered.length === 0 ? (
          <EmptyState
            icon={<Receipt size={24} />}
            title="Belum ada slip gaji"
            description={isEmployee ? 'Slip gaji akan tersedia setelah penggajian periode Anda difinalisasi oleh HRD.' : 'Slip gaji terbit otomatis setelah periode penggajian difinalisasi.'}
          />
        ) : isEmployee ? (
          <div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((s) => (
              <div key={s.id} className="group rounded-2xl border border-ink-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-card">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="text-xs font-semibold text-ink-400">{s.periodLabel}</div>
                    <div className="num mt-1 text-xl font-extrabold text-ink-900">{s.netFormatted}</div>
                    <div className="text-[11px] text-ink-500">Gaji bersih</div>
                  </div>
                  <Badge tone={statusTone(s.payrollStatus)}>{STATUS_LABEL[s.payrollStatus]}</Badge>
                </div>
                <div className="mt-2 text-[11px] text-ink-400">{s.slipNumber}</div>
                <div className="mt-4 flex gap-2">
                  <Link to={`/payslips/${s.id}`} className="flex-1">
                    <Button size="sm" className="w-full" icon={<Eye size={14} />}>Lihat Slip</Button>
                  </Link>
                  <a href={downloadUrl(`/payslips/${s.id}/pdf`, { download: 1 })} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline" icon={<Download size={14} />}>PDF</Button>
                  </a>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">No. Slip</th>
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Pendapatan</th>
                  <th className="px-4 py-3 text-right">Potongan</th>
                  <th className="px-4 py-3 text-right">Gaji Bersih</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((s) => (
                  <tr key={s.id} className="transition hover:bg-brand-50/30">
                    <td className="px-4 py-3 font-mono text-xs text-ink-500">{s.slipNumber}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink-900">{s.employeeName}</div>
                      <div className="text-[11px] text-ink-400">{s.employeeCode} · {s.departmentName}</div>
                    </td>
                    <td className="px-4 py-3">{s.periodLabel}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(s.payrollStatus)}>{STATUS_LABEL[s.payrollStatus]}</Badge></td>
                    <td className="num px-4 py-3 text-right">{formatRupiah(s.grossSalary ?? 0)}</td>
                    <td className="num px-4 py-3 text-right text-red-600">−{formatRupiah(s.totalDeductions ?? 0)}</td>
                    <td className="num px-4 py-3 text-right font-extrabold text-ink-900">{s.netFormatted}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <Link to={`/payslips/${s.id}`} className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Lihat & cetak">
                          <Eye size={16} />
                        </Link>
                        <a href={downloadUrl(`/payslips/${s.id}/pdf`, { download: 1 })} target="_blank" rel="noreferrer" className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Unduh PDF">
                          <Download size={16} />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {isEmployee && (
        <p className="mt-3 text-[11px] text-ink-400">
          Slip gaji bersifat rahasia. Jangan bagikan kepada pihak lain tanpa izin. Untuk pertanyaan penggajian hubungi HRD.
        </p>
      )}
      {!isEmployee && data?.periods && data.periods.length > 0 && (
        <div className="mt-3 flex items-center gap-2 text-[11px] text-ink-400">
          <Printer size={13} /> Gunakan tombol cetak di halaman slip untuk mencetak melalui browser, atau unduh versi PDF.
        </div>
      )}
    </div>
  );
}

export { currentPeriod, formatDate, monthOptions, periodLabel };
