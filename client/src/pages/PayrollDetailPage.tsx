import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle, ArrowLeft, CalendarDays, Calculator, CheckCircle2, ChevronRight, Clock4, Eye, FileText, Gift, Plus, RefreshCw, Trash2, Wallet2, Printer, BadgeCheck, X,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadUrl } from '../lib/api';
import type { PayrollDetailResponse, PayrollItem } from '../lib/types';
import { formatDate, formatDateTime, formatRupiah, overtimeLabel, STATUS_LABEL } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, Modal, Skeleton, statusTone } from '../components/ui';

export default function PayrollDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<PayrollDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [detailItem, setDetailItem] = useState<PayrollItem | null>(null);
  const [bonusItem, setBonusItem] = useState<PayrollItem | null>(null);
  const [bonusDesc, setBonusDesc] = useState('');
  const [bonusAmount, setBonusAmount] = useState('');
  const [savingBonus, setSavingBonus] = useState(false);
  const [confirm, setConfirm] = useState<null | 'calculate' | 'finalize' | 'pay' | 'delete'>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api<PayrollDetailResponse>(`/payrolls/${id}`));
    } catch (err) {
      toast.error((err as Error).message);
      navigate('/payrolls', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, navigate]);

  useEffect(() => { void load(); }, [load]);

  const items = data?.items ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => !q || `${i.employee_name} ${i.employee_code} ${i.department_name} ${i.position_name}`.toLowerCase().includes(q));
  }, [items, search]);
  const unrecordedByEmp = useMemo(
    () => new Map((data?.unrecordedAttendance?.employees ?? []).map((e) => [e.employeeId, e])),
    [data?.unrecordedAttendance],
  );

  async function runAction(action: 'calculate' | 'finalize' | 'pay' | 'delete') {
    setBusy(action);
    try {
      if (action === 'calculate') {
        const res = await api<PayrollDetailResponse>(`/payrolls/${id}/calculate`, { method: 'POST' });
        setData(res);
        toast.success('Penggajian berhasil dihitung ulang');
      } else if (action === 'finalize') {
        const res = await api<PayrollDetailResponse>(`/payrolls/${id}/finalize`, { method: 'POST' });
        setData(res);
        toast.success('Penggajian difinalisasi. Slip gaji kini tersedia.');
      } else if (action === 'pay') {
        const res = await api<PayrollDetailResponse>(`/payrolls/${id}/pay`, { method: 'POST' });
        setData(res);
        toast.success('Penggajian ditandai sudah dibayar');
      } else {
        await api(`/payrolls/${id}`, { method: 'DELETE' });
        toast.success('Draft penggajian dihapus');
        navigate('/payrolls', { replace: true });
      }
      setConfirm(null);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function submitBonus(e: React.FormEvent) {
    e.preventDefault();
    if (!bonusItem) return;
    const amount = Number(bonusAmount);
    if (!bonusDesc.trim()) return toast.error('Keterangan bonus wajib diisi');
    if (!Number.isFinite(amount) || amount <= 0) return toast.error('Nominal bonus harus lebih dari 0');
    setSavingBonus(true);
    try {
      const res = await api<PayrollDetailResponse>(`/payrolls/${id}/bonuses`, { method: 'POST', body: { employeeId: bonusItem.employee_id, description: bonusDesc.trim(), amount } });
      setData(res);
      toast.success('Bonus ditambahkan & gaji dihitung ulang');
      setBonusDesc('');
      setBonusAmount('');
      const updated = res.items.find((i) => i.employee_id === bonusItem.employee_id) ?? null;
      setBonusItem(updated);
      if (detailItem) setDetailItem(updated);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingBonus(false);
    }
  }

  async function removeBonus(item: PayrollItem, bonusId: number) {
    setBusy(`bonus-${bonusId}`);
    try {
      const res = await api<PayrollDetailResponse>(`/payrolls/${id}/bonuses/${bonusId}`, { method: 'DELETE' });
      setData(res);
      toast.success('Bonus dihapus & gaji dihitung ulang');
      const updated = res.items.find((i) => i.employee_id === item.employee_id) ?? null;
      if (bonusItem) setBonusItem(updated);
      if (detailItem) setDetailItem(updated);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (loading || !data) {
    return (
      <div>
        <Skeleton className="mb-4 h-8 w-48" />
        <Skeleton className="mb-4 h-40" />
        <Skeleton className="h-96" />
      </div>
    );
  }

  const { payroll, totals } = data;
  const isDraft = payroll.status === 'draft';
  const isFinal = payroll.status === 'final';
  const isPaid = payroll.status === 'paid';
  const unrecorded = data.unrecordedAttendance ?? { today: '', totalDays: 0, employeeCount: 0, employees: [] };
  const hasUnrecorded = isDraft && unrecorded.totalDays > 0;
  const attendanceLink = `/attendance?month=${payroll.period_month}&year=${payroll.period_year}`;

  const steps = [
    { key: 'draft', label: 'Draft', desc: 'Hitung & tambah bonus', icon: FileText, done: true },
    { key: 'final', label: 'Final', desc: 'Kunci & terbitkan slip', icon: CheckCircle2, done: isFinal || isPaid },
    { key: 'paid', label: 'Dibayar', desc: 'Gaji sudah dibayarkan', icon: BadgeCheck, done: isPaid },
  ];
  const currentStepIndex = isPaid ? 2 : isFinal ? 1 : 0;

  return (
    <div className="animate-fade-up">
      <Link to="/payrolls" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-brand-700">
        <ArrowLeft size={16} /> Kembali ke Daftar Penggajian
      </Link>

      {/* Header */}
      <div className="relative mb-4 overflow-hidden rounded-3xl bg-brand-950 p-6 text-white shadow-pop sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-brand-300">Periode Penggajian</div>
            <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight sm:text-3xl">{payroll.periodLabel}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-brand-200">
              <Badge tone={statusTone(payroll.status)} className="bg-white/10 text-white ring-white/20">{STATUS_LABEL[payroll.status]}</Badge>
              <span>Dibuat {formatDateTime(payroll.created_at)}</span>
              {payroll.finalized_at && <span>· Final {formatDateTime(payroll.finalized_at)}</span>}
              {payroll.paid_at && <span>· Dibayar {formatDateTime(payroll.paid_at)}</span>}
            </div>
            {payroll.notes && <div className="mt-2 text-xs italic text-brand-200">“{payroll.notes}”</div>}
          </div>
          <div className="flex flex-wrap gap-2">
            {isDraft && (
              <>
                <Button variant="secondary" className="bg-white/10 text-white hover:bg-white/20" icon={<RefreshCw size={15} />} loading={busy === 'calculate'} onClick={() => setConfirm('calculate')}>Hitung Ulang</Button>
                <Button variant="secondary" className="bg-white/10 text-white hover:bg-white/20" icon={<Trash2 size={15} />} onClick={() => setConfirm('delete')}>Hapus Draft</Button>
                <Button variant="accent" icon={<CheckCircle2 size={16} />} onClick={() => setConfirm('finalize')}>Finalisasi</Button>
              </>
            )}
            {isFinal && (
              <Button variant="accent" icon={<BadgeCheck size={16} />} onClick={() => setConfirm('pay')}>Tandai Sudah Dibayar</Button>
            )}
            {isPaid && (
              <Link to="/payslips">
                <Button variant="secondary" className="bg-white/10 text-white hover:bg-white/20" icon={<FileText size={15} />}>Lihat Slip Gaji</Button>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* Peringatan hari kerja belum tercatat (auto-alpha) */}
      {hasUnrecorded && (
        <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-600">
              <AlertTriangle size={20} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-bold text-amber-900">
                {unrecorded.totalDays} hari kerja belum tercatat pada {unrecorded.employeeCount} karyawan
              </div>
              <p className="mt-1 text-xs leading-relaxed text-amber-800">
                Per {formatDate(unrecorded.today)}, hari kerja (Senin–Jumat) yang sudah terlewat dan belum punya catatan absensi
                <b> dihitung otomatis sebagai Alpha</b> saat <b>Hitung Ulang</b>, sehingga gaji karyawan terkait terpotong.
                Bila karyawan sebenarnya hadir, izin, sakit, atau cuti, isi absensinya lalu klik Hitung Ulang. Hari ini dan tanggal mendatang tidak dihitung alpha.
              </p>
              <details className="group mt-2">
                <summary className="cursor-pointer text-xs font-semibold text-amber-900 hover:underline">
                  Lihat rincian per karyawan ({unrecorded.employees.length})
                </summary>
                <ul className="mt-2 space-y-1.5">
                  {unrecorded.employees.map((e) => (
                    <li key={e.employeeId} className="rounded-lg bg-white/80 px-3 py-2 text-xs text-ink-700 ring-1 ring-amber-100">
                      <span className="font-semibold text-ink-900">{e.employeeName}</span>
                      <span className="text-ink-500"> ({e.employeeCode}) — {e.count} hari: </span>
                      <span>{e.dates.map((d) => formatDate(d, { short: true })).join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
            <Link to={attendanceLink} className="shrink-0">
              <Button variant="outline" className="border-amber-300 bg-white text-amber-900 hover:bg-amber-100" icon={<CalendarDays size={15} />}>
                Isi Absensi
              </Button>
            </Link>
          </div>
        </div>
      )}

      {/* Stepper */}
      <Card className="mb-4" padding="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          {steps.map((s, i) => (
            <div key={s.key} className="flex flex-1 items-center gap-3">
              <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${i <= currentStepIndex ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-400'}`}>
                <s.icon size={17} />
              </div>
              <div className="min-w-0 flex-1">
                <div className={`text-sm font-bold ${i <= currentStepIndex ? 'text-ink-900' : 'text-ink-400'}`}>{s.label}</div>
                <div className="text-[11px] text-ink-400">{s.desc}</div>
              </div>
              {i < steps.length - 1 && <ChevronRight size={18} className={`hidden shrink-0 sm:block ${i < currentStepIndex ? 'text-brand-500' : 'text-ink-200'}`} />}
            </div>
          ))}
        </div>
      </Card>

      {/* Summary */}
      <div className="mb-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card padding="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Karyawan</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-50 text-brand-700"><Wallet2 size={17} /></div>
          </div>
          <div className="num mt-2 text-2xl font-extrabold text-ink-900">{totals.employeeCount}</div>
          <div className="mt-1 text-xs text-ink-500">Total gaji pokok {formatRupiah(totals.baseSalaryTotal, { compact: true })}</div>
        </Card>
        <Card padding="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Total Pendapatan</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Plus size={17} /></div>
          </div>
          <div className="num mt-2 text-2xl font-extrabold text-ink-900">{formatRupiah(totals.grossTotal)}</div>
          <div className="mt-1 text-xs text-ink-500">Tunjangan {formatRupiah(totals.allowanceTotal, { compact: true })} · Bonus {formatRupiah(totals.bonusTotal, { compact: true })} · Lembur {formatRupiah(totals.overtimeTotal, { compact: true })}</div>
        </Card>
        <Card padding="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-400">Total Potongan</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-600"><Trash2 size={17} /></div>
          </div>
          <div className="num mt-2 text-2xl font-extrabold text-ink-900">{formatRupiah(totals.deductionTotal)}</div>
          <div className="mt-1 text-xs text-ink-500">Tetap {formatRupiah(totals.fixedDeductionTotal, { compact: true })} · Alpha {formatRupiah(totals.alphaDeductionTotal, { compact: true })} · Telat {formatRupiah(totals.lateDeductionTotal, { compact: true })} · PPh 21 {formatRupiah(totals.pph21Total, { compact: true })}</div>
        </Card>
        <Card padding="p-5" className="border-brand-300 bg-gradient-to-br from-brand-600 to-brand-800 text-white">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-brand-100">Gaji Bersih</span>
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-white"><Calculator size={17} /></div>
          </div>
          <div className="num mt-2 text-2xl font-extrabold">{formatRupiah(totals.netTotal)}</div>
          <div className="mt-1 text-xs text-brand-100">Take home pay seluruh karyawan</div>
        </Card>
      </div>

      {/* Tabel item */}
      <Card padding="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-ink-100 p-4">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-ink-900">Rincian Gaji per Karyawan</h3>
            <p className="text-xs text-ink-500">{isDraft ? 'Klik baris untuk melihat rincian, menambah bonus, atau menghapus bonus.' : 'Klik baris untuk melihat rincian perhitungan lengkap.'}</p>
          </div>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari karyawan..."
            className="ml-auto h-9 w-full max-w-xs rounded-xl border border-ink-200 bg-white px-3.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/15 sm:w-auto"
          />
        </div>

        {filtered.length === 0 ? (
          <EmptyState icon={<Wallet2 size={24} />} title="Tidak ada karyawan" description="Tidak ada karyawan yang cocok dengan pencarian." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Karyawan</th>
                  <th className="px-4 py-3 text-right">Gaji Pokok</th>
                  <th className="px-4 py-3 text-right">Tunjangan</th>
                  <th className="px-4 py-3 text-right">Lembur</th>
                  <th className="px-4 py-3 text-right">Bonus</th>
                  <th className="px-4 py-3 text-right">Pendapatan</th>
                  <th className="px-4 py-3 text-right">Potongan</th>
                  <th className="px-4 py-3 text-right">Gaji Bersih</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {filtered.map((i) => (
                  <tr key={i.id} className="cursor-pointer transition hover:bg-brand-50/30" onClick={() => setDetailItem(i)}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={i.employee_name} size="sm" />
                        <div>
                          <div className="font-semibold text-ink-900">{i.employee_name}</div>
                          <div className="text-[11px] text-ink-400">{i.employee_code} · {i.department_name}</div>
                          {isDraft && unrecordedByEmp.get(i.employee_id) && (
                            <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700 ring-1 ring-amber-200">
                              <AlertTriangle size={10} /> {unrecordedByEmp.get(i.employee_id)!.count} hari belum tercatat
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="num px-4 py-3 text-right">{formatRupiah(i.base_salary)}</td>
                    <td className="num px-4 py-3 text-right">{formatRupiah(i.fixed_allowance_total)}</td>
                    <td className="num px-4 py-3 text-right">{i.overtime_pay > 0 ? formatRupiah(i.overtime_pay) : '-'}</td>
                    <td className="num px-4 py-3 text-right">{i.bonus_total > 0 ? formatRupiah(i.bonus_total) : '-'}</td>
                    <td className="num px-4 py-3 text-right font-semibold text-emerald-700">{formatRupiah(i.gross_salary)}</td>
                    <td className="num px-4 py-3 text-right font-semibold text-red-600">−{formatRupiah(i.total_deductions)}</td>
                    <td className="num px-4 py-3 text-right font-extrabold text-ink-900">{formatRupiah(i.net_salary)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {isDraft && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setBonusItem(i); setBonusDesc(''); setBonusAmount(''); }}
                            className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-amber-50 hover:text-amber-600"
                            title="Kelola bonus"
                          >
                            <Gift size={16} />
                          </button>
                        )}
                        <button className="grid h-8 w-8 place-items-center rounded-lg text-ink-400 transition hover:bg-ink-100 hover:text-brand-700" title="Lihat rincian">
                          <Eye size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-ink-200 bg-ink-50/70 text-sm font-extrabold text-ink-900">
                  <td className="px-4 py-3">TOTAL ({totals.employeeCount} karyawan)</td>
                  <td className="num px-4 py-3 text-right">{formatRupiah(totals.baseSalaryTotal)}</td>
                  <td className="num px-4 py-3 text-right">{formatRupiah(totals.allowanceTotal)}</td>
                  <td className="num px-4 py-3 text-right">{formatRupiah(totals.overtimeTotal)}</td>
                  <td className="num px-4 py-3 text-right">{formatRupiah(totals.bonusTotal)}</td>
                  <td className="num px-4 py-3 text-right text-emerald-700">{formatRupiah(totals.grossTotal)}</td>
                  <td className="num px-4 py-3 text-right text-red-600">−{formatRupiah(totals.deductionTotal)}</td>
                  <td className="num px-4 py-3 text-right">{formatRupiah(totals.netTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {/* Modal rincian item */}
      <Modal
        open={Boolean(detailItem)}
        onClose={() => setDetailItem(null)}
        title={detailItem ? `Rincian Gaji — ${detailItem.employee_name}` : ''}
        subtitle={detailItem ? `${detailItem.employee_code} · ${detailItem.position_name} · ${detailItem.department_name}` : undefined}
        size="lg"
        footer={
          <>
            {detailItem && !isDraft && (
              <a href={downloadUrl(`/payslips/${detailItem.id}/pdf`)} target="_blank" rel="noreferrer">
                <Button variant="outline" icon={<Printer size={15} />}>Lihat / Cetak Slip</Button>
              </a>
            )}
            {detailItem && isDraft && (
              <Button variant="accent" icon={<Gift size={15} />} onClick={() => { setBonusItem(detailItem); setBonusDesc(''); setBonusAmount(''); }}>Kelola Bonus</Button>
            )}
            <Button variant="outline" onClick={() => setDetailItem(null)}>Tutup</Button>
          </>
        }
      >
        {detailItem && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                { l: 'Hadir', v: detailItem.present_days },
                { l: 'Terlambat', v: detailItem.late_days },
                { l: 'Alpha', v: detailItem.absent_days },
                { l: 'Lembur', v: overtimeLabel(detailItem.overtime_minutes) },
              ].map((s) => (
                <div key={s.l} className="rounded-xl bg-ink-50 px-3.5 py-2.5 text-center">
                  <div className="num text-lg font-extrabold text-ink-900">{s.v}</div>
                  <div className="text-[11px] font-semibold text-ink-500">{s.l}</div>
                </div>
              ))}
            </div>

            {isDraft && unrecordedByEmp.get(detailItem.employee_id) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs leading-relaxed text-amber-800">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  Ada <b>{unrecordedByEmp.get(detailItem.employee_id)!.count} hari kerja</b> yang belum punya catatan absensi
                  ({unrecordedByEmp.get(detailItem.employee_id)!.dates.map((d) => formatDate(d, { short: true })).join(', ')}).
                  Saat Hitung Ulang, hari tersebut otomatis dihitung sebagai <b>Alpha</b>.
                </span>
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-ink-200">
                <div className="rounded-t-xl bg-emerald-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-emerald-700">Pendapatan</div>
                <div className="space-y-1 p-3.5">
                  {detailItem.details.filter((d) => d.amount >= 0).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-ink-600">{d.label}</span>
                      <span className="num shrink-0 font-semibold text-ink-900">{formatRupiah(d.amount)}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2 text-sm font-extrabold">
                    <span>Total Pendapatan</span><span className="num">{formatRupiah(detailItem.gross_salary)}</span>
                  </div>
                  {detailItem.details.some((d) => d.category === 'info') && (
                    <div className="mt-2 space-y-1">
                      {detailItem.details.filter((d) => d.category === 'info').map((d) => (
                        <div key={d.id} className="flex items-start gap-1.5 rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11px] leading-relaxed text-sky-700">
                          <CalendarDays size={12} className="mt-0.5 shrink-0" />
                          <span>{d.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="rounded-xl border border-ink-200">
                <div className="rounded-t-xl bg-red-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-red-700">Potongan</div>
                <div className="space-y-1 p-3.5">
                  {detailItem.details.filter((d) => d.amount < 0).length === 0 && <div className="text-xs text-ink-400">Tidak ada potongan</div>}
                  {detailItem.details.filter((d) => d.amount < 0).map((d) => (
                    <div key={d.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-ink-600">{d.label}</span>
                      <span className="num shrink-0 font-semibold text-red-600">−{formatRupiah(Math.abs(d.amount))}</span>
                    </div>
                  ))}
                  <div className="mt-2 flex items-center justify-between border-t border-ink-100 pt-2 text-sm font-extrabold">
                    <span>Total Potongan</span><span className="num text-red-600">−{formatRupiah(detailItem.total_deductions)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl bg-brand-600 px-4 py-3.5 text-white">
              <span className="text-sm font-bold">Gaji Bersih (Take Home Pay)</span>
              <span className="num text-xl font-extrabold">{formatRupiah(detailItem.net_salary)}</span>
            </div>

            {isDraft && detailItem.bonuses.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-amber-700">Bonus terpasang</div>
                <div className="space-y-1.5">
                  {detailItem.bonuses.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-ink-700">{b.description}</span>
                      <span className="flex items-center gap-2">
                        <span className="num font-semibold text-ink-900">{formatRupiah(b.amount)}</span>
                        <button onClick={() => void removeBonus(detailItem, b.id)} className="grid h-6 w-6 place-items-center rounded-md text-ink-400 hover:bg-red-100 hover:text-red-600" title="Hapus bonus">
                          {busy === `bonus-${b.id}` ? <Clock4 size={13} className="animate-spin" /> : <X size={13} />}
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {detailItem.slip_number && (
              <div className="flex items-center gap-2 text-xs text-ink-500">
                <FileText size={14} /> Nomor slip: <b className="text-ink-900">{detailItem.slip_number}</b>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Modal bonus */}
      <Modal
        open={Boolean(bonusItem)}
        onClose={() => setBonusItem(null)}
        title={bonusItem ? `Kelola Bonus — ${bonusItem.employee_name}` : ''}
        subtitle="Bonus akan langsung menambah pendapatan bruto dan gaji dihitung ulang"
        size="md"
        layer={60}
        footer={<Button variant="outline" onClick={() => setBonusItem(null)}>Tutup</Button>}
      >
        {bonusItem && (
          <div className="space-y-4">
            <form onSubmit={submitBonus} className="space-y-4 rounded-xl border border-ink-200 p-4">
              <div className="text-xs font-bold uppercase tracking-wide text-ink-400">Tambah Bonus Baru</div>
              <div className="grid gap-4 sm:grid-cols-[1.4fr_1fr]">
                <Field label="Keterangan" required>
                  <Input value={bonusDesc} onChange={(e) => setBonusDesc(e.target.value)} placeholder="cth. Bonus Kinerja Q4" required />
                </Field>
                <Field label="Nominal (Rp)" required>
                  <Input type="number" min={1} step={1} value={bonusAmount} onChange={(e) => setBonusAmount(e.target.value)} placeholder="500000" required />
                </Field>
              </div>
              <div className="flex justify-end">
                <Button type="submit" icon={<Plus size={15} />} loading={savingBonus}>Tambah Bonus</Button>
              </div>
            </form>

            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Bonus Terpasang ({bonusItem.bonuses.length})</div>
              {bonusItem.bonuses.length === 0 ? (
                <p className="rounded-xl bg-ink-50 px-4 py-4 text-center text-xs text-ink-500">Belum ada bonus untuk karyawan ini.</p>
              ) : (
                <div className="space-y-2">
                  {bonusItem.bonuses.map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-2 rounded-xl border border-ink-100 px-4 py-2.5 text-sm">
                      <span className="text-ink-700">{b.description}</span>
                      <span className="flex items-center gap-3">
                        <span className="num font-bold text-ink-900">{formatRupiah(b.amount)}</span>
                        <button onClick={() => void removeBonus(bonusItem, b.id)} className="grid h-7 w-7 place-items-center rounded-lg text-ink-400 transition hover:bg-red-50 hover:text-red-600" title="Hapus bonus">
                          {busy === `bonus-${b.id}` ? <Clock4 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        </button>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-xl bg-ink-50 px-4 py-3 text-sm">
              <div><div className="text-[11px] text-ink-500">Pendapatan Bruto</div><div className="num font-bold text-ink-900">{formatRupiah(bonusItem.gross_salary)}</div></div>
              <div><div className="text-[11px] text-ink-500">Gaji Bersih</div><div className="num font-bold text-brand-700">{formatRupiah(bonusItem.net_salary)}</div></div>
            </div>
          </div>
        )}
      </Modal>

      {/* Konfirmasi */}
      <ConfirmDialog
        open={confirm === 'calculate'}
        title="Hitung Ulang Penggajian?"
        tone="primary"
        message={
          <div className="space-y-2.5">
            <p>Sistem akan mengambil ulang data karyawan aktif, absensi, komponen gaji, dan bonus pada periode ini, lalu menghitung ulang seluruh item. Perubahan manual pada draft akan diganti dengan hasil hitung terbaru.</p>
            <p className="text-xs text-ink-500">Gaji pokok karyawan yang bergabung di tengah periode dihitung prorata sesuai hari kerja sejak tanggal masuk.</p>
            {hasUnrecorded ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <b>{unrecorded.totalDays} hari kerja</b> pada <b>{unrecorded.employeeCount} karyawan</b> belum tercatat absensinya dan akan otomatis dihitung sebagai <b>Alpha</b>.
              </p>
            ) : (
              <p className="text-xs text-emerald-700">Tidak ada hari kerja terlewat yang belum tercatat absensinya.</p>
            )}
          </div>
        }
        confirmLabel="Ya, hitung ulang"
        loading={busy === 'calculate'}
        onConfirm={() => void runAction('calculate')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'finalize'}
        title="Finalisasi Penggajian?"
        tone="accent"
        message={
          <div className="space-y-2.5">
            <p>Setelah difinalisasi, penggajian <b>{payroll.periodLabel}</b> terkunci: tidak dapat dihitung ulang, ditambah bonus, atau dihapus. Slip gaji akan terbit untuk seluruh karyawan.</p>
            {hasUnrecorded && (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Masih ada <b>{unrecorded.totalDays} hari kerja</b> pada <b>{unrecorded.employeeCount} karyawan</b> yang belum tercatat absensinya.
                Bila absensi belum lengkap atau penggajian belum dihitung ulang setelahnya, hari tersebut belum dipotong sebagai Alpha — sebaiknya isi absensi lalu <b>Hitung Ulang</b> sebelum finalisasi.
              </p>
            )}
          </div>
        }
        confirmLabel="Ya, finalisasi"
        loading={busy === 'finalize'}
        onConfirm={() => void runAction('finalize')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'pay'}
        title="Tandai Sudah Dibayar?"
        tone="accent"
        message={<span>Penggajian <b>{payroll.periodLabel}</b> akan ditandai <b>Sudah Dibayar</b> dengan tanggal hari ini. Status ini tidak dapat dikembalikan.</span>}
        confirmLabel="Ya, tandai dibayar"
        loading={busy === 'pay'}
        onConfirm={() => void runAction('pay')}
        onClose={() => setConfirm(null)}
      />
      <ConfirmDialog
        open={confirm === 'delete'}
        title="Hapus Draft Penggajian?"
        message={<span>Draft periode <b>{payroll.periodLabel}</b> beserta bonus dan item hitungnya akan dihapus permanen.</span>}
        confirmLabel="Hapus draft"
        loading={busy === 'delete'}
        onConfirm={() => void runAction('delete')}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}
