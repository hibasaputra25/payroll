import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, Printer, Building2, CalendarDays, CheckCircle2, Clock3 } from 'lucide-react';
import { toast } from 'sonner';
import { api, downloadUrl } from '../lib/api';
import type { PayslipDetail } from '../lib/types';
import { formatDate, formatDateTime, formatRupiah, overtimeLabel, STATUS_LABEL } from '../lib/format';
import { Avatar, Badge, Button, Skeleton } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function PayslipDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [slip, setSlip] = useState<PayslipDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<{ companyName: string; companyAddress: string; companyPhone: string; companyEmail: string; companyLogoText: string; signerName: string; signerTitle: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    Promise.all([api<PayslipDetail>(`/payslips/${id}`), api<typeof company>('/settings/public').catch(() => null)])
      .then(([s, c]) => { setSlip(s); setCompany(c); })
      .catch((err) => {
        toast.error((err as Error).message);
        navigate('/payslips', { replace: true });
      })
      .finally(() => setLoading(false));
  }, [id, navigate]);

  if (loading) return <Skeleton className="mx-auto h-[600px] max-w-3xl" />;
  if (!slip) return null;

  const att = slip.attendance;
  const companyName = company?.companyName ?? 'PT Nusantara Digital Mandiri';
  const logo = (company?.companyLogoText ?? 'ND').toUpperCase();

  return (
    <div className="print-area mx-auto max-w-4xl animate-fade-up">
      {/* Toolbar (tidak ikut tercetak) */}
      <div className="no-print mb-5 flex flex-wrap items-center gap-2">
        <Link to="/payslips" className="mr-auto inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-brand-700">
          <ArrowLeft size={16} /> Kembali ke Slip Gaji
        </Link>
        <a href={downloadUrl(`/payslips/${slip.id}/pdf`)} target="_blank" rel="noreferrer">
          <Button variant="outline" icon={<Download size={15} />}>Unduh PDF</Button>
        </a>
        <Button icon={<Printer size={15} />} onClick={() => window.print()}>Cetak Slip</Button>
      </div>

      {/* Kertas slip */}
      <div className="print-shadow-none rounded-3xl border border-ink-200 bg-white p-6 shadow-card sm:p-10">
        {/* Header perusahaan */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-4 border-brand-600 pb-5">
          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand-600 text-lg font-black text-white">{logo}</div>
            <div>
              <div className="text-lg font-extrabold tracking-tight text-ink-900">{companyName}</div>
              <div className="max-w-xs text-[11px] leading-relaxed text-ink-500">{company?.companyAddress}</div>
              <div className="text-[11px] text-ink-500">{company?.companyPhone} • {company?.companyEmail}</div>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-2xl font-black tracking-tight text-brand-700">SLIP GAJI</div>
            <div className="text-xs font-semibold text-ink-600">Periode {slip.periodLabel}</div>
            <div className="mt-0.5 font-mono text-[11px] text-ink-400">No. {slip.slipNumber ?? '-'}</div>
          </div>
        </div>

        {/* Info karyawan */}
        <div className="grid gap-x-8 gap-y-4 py-5 sm:grid-cols-2">
          <div className="space-y-2.5">
            <div className="flex items-center gap-3">
              <Avatar name={slip.employee.name} />
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wide text-ink-400">Nama Karyawan</div>
                <div className="font-bold text-ink-900">{slip.employee.name}</div>
              </div>
            </div>
            {[
              ['NIK', slip.employee.code],
              ['Jabatan', slip.employee.positionName],
              ['Departemen', slip.employee.departmentName],
            ].map(([l, v]) => (
              <div key={l} className="grid grid-cols-[110px_1fr] text-sm">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{l}</span>
                <span className="text-ink-900">{v}</span>
              </div>
            ))}
          </div>
          <div className="space-y-2.5">
            {[
              ['Tanggal Bergabung', formatDate(slip.employee.joinDate)],
              ['Status PTKP', slip.employee.ptkpStatus],
              ['Status Penggajian', null],
              ['Kehadiran', `Hadir ${att.presentDays} hari · Terlambat ${att.lateDays} · Alpha ${att.absentDays}`],
              ['Lembur', overtimeLabel(att.overtimeMinutes)],
            ].map(([l, v]) => (
              <div key={l as string} className="grid grid-cols-[130px_1fr] text-sm">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{l}</span>
                {v === null ? (
                  <Badge tone={slip.payrollStatus === 'paid' ? 'success' : 'warning'}>{STATUS_LABEL[slip.payrollStatus]}</Badge>
                ) : (
                  <span className="text-ink-900">{v}</span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Tabel pendapatan & potongan */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="overflow-hidden rounded-2xl border border-ink-200">
            <div className="bg-emerald-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700">Pendapatan</div>
            <div className="space-y-1.5 p-4">
              {slip.earnings.map((e, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-ink-600">{e.label}</span>
                  <span className="num shrink-0 font-semibold text-ink-900">{formatRupiah(e.amount)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-ink-100 pt-2.5 text-sm font-extrabold">
                <span>Total Pendapatan</span>
                <span className="num">{formatRupiah(slip.summary.grossSalary)}</span>
              </div>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-ink-200">
            <div className="bg-red-50 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-red-700">Potongan</div>
            <div className="space-y-1.5 p-4">
              {slip.deductions.length === 0 && <div className="py-4 text-center text-xs text-ink-400">Tidak ada potongan</div>}
              {slip.deductions.map((d, i) => (
                <div key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-ink-600">{d.label}</span>
                  <span className="num shrink-0 font-semibold text-red-600">−{formatRupiah(d.amount)}</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-ink-100 pt-2.5 text-sm font-extrabold">
                <span>Total Potongan</span>
                <span className="num text-red-600">−{formatRupiah(slip.summary.totalDeductions)}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Gaji bersih */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-brand-600 px-5 py-4 text-white">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-brand-100">Gaji Bersih</div>
            <div className="text-xs text-brand-100">Take home pay periode {slip.periodLabel}</div>
          </div>
          <div className="num text-2xl font-black sm:text-3xl">{formatRupiah(slip.summary.netSalary)}</div>
        </div>

        {/* Ringkasan komponen */}
        <div className="mt-4 rounded-xl bg-ink-50 px-4 py-3 text-[11px] leading-relaxed text-ink-500">
          Tunjangan tetap <b className="text-ink-700">{formatRupiah(slip.breakdown.fixedAllowanceTotal)}</b> · Bonus <b className="text-ink-700">{formatRupiah(slip.breakdown.bonusTotal)}</b> · Lembur <b className="text-ink-700">{formatRupiah(slip.breakdown.overtimePay)}</b> · Potongan tetap <b className="text-ink-700">{formatRupiah(slip.breakdown.fixedDeductionTotal)}</b> · Alpha <b className="text-ink-700">{formatRupiah(slip.breakdown.alphaDeduction)}</b> · Keterlambatan <b className="text-ink-700">{formatRupiah(slip.breakdown.lateDeduction)}</b> · PPh 21 <b className="text-ink-700">{formatRupiah(slip.breakdown.pph21Deduction)}</b>
        </div>

        {/* Tanda tangan */}
        <div className="mt-8 grid gap-8 sm:grid-cols-2">
          <div>
            <div className="text-xs text-ink-500">Diterima oleh,</div>
            <div className="mt-14 border-t border-ink-300 pt-1.5 text-sm font-bold text-ink-900">{slip.employee.name}</div>
          </div>
          <div className="sm:text-right">
            <div className="text-xs text-ink-500">Dibuat oleh,</div>
            <div className="mt-14 border-t border-ink-300 pt-1.5 text-sm font-bold text-ink-900 sm:ml-auto sm:max-w-[220px]">{company?.signerName}</div>
            <div className="text-[11px] text-ink-400">{company?.signerTitle}</div>
          </div>
        </div>

        {/* Footer */}
        <div className="mt-8 border-t border-ink-100 pt-3 text-center text-[10px] text-ink-400">
          Dokumen ini dibuat otomatis oleh sistem penggajian {companyName}. Data bersifat rahasia.
          <br />
          {slip.payrollStatus === 'paid' ? (
            <span className="inline-flex items-center gap-1"><CheckCircle2 size={11} /> Sudah dibayarkan {slip.paidAt ? formatDateTime(slip.paidAt) : ''}</span>
          ) : (
            <span className="inline-flex items-center gap-1"><Clock3 size={11} /> Penggajian final{slip.finalizedAt ? ` · ${formatDateTime(slip.finalizedAt)}` : ''}</span>
          )}
        </div>
      </div>

      {user?.role === 'karyawan' && (
        <div className="no-print mt-4 flex items-center gap-2 text-[11px] text-ink-400">
          <Building2 size={13} /> Slip ini sah tanpa tanda tangan basah. Hubungi HRD bila terdapat ketidaksesuaian.
        </div>
      )}
      <div className="no-print mt-6 flex items-center gap-2 text-[11px] text-ink-400">
        <CalendarDays size={13} /> Tips: gunakan tombol Cetak untuk print, atau Unduh PDF untuk arsip.
      </div>
    </div>
  );
}
