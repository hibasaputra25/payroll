import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Briefcase, Building2, CalendarDays, Clock3, Mail, MapPin, Pencil, Phone, Receipt, Wallet2, UserRound, BadgeCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '../lib/api';
import type { EmployeeDetail } from '../lib/types';
import { formatDate, formatRupiah, overtimeLabel, STATUS_LABEL } from '../lib/format';
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Skeleton, Spinner, statusTone } from '../components/ui';

export default function EmployeeDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [emp, setEmp] = useState<EmployeeDetail | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    api<EmployeeDetail>(`/employees/${id}`)
      .then(setEmp)
      .catch((err) => {
        toast.error((err as Error).message);
        navigate('/employees', { replace: true });
      })
      .finally(() => setLoading(false));
  }, [id, navigate]);

  if (loading) return <Skeleton className="h-96" />;
  if (!emp) return null;

  const tunjangan = emp.components.filter((c) => c.type === 'tunjangan');
  const potongan = emp.components.filter((c) => c.type === 'potongan');

  return (
    <div className="animate-fade-up">
      <Link to="/employees" className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-500 hover:text-brand-700">
        <ArrowLeft size={16} /> Kembali ke Data Karyawan
      </Link>

      {/* Header kartu */}
      <div className="relative mb-4 overflow-hidden rounded-3xl bg-brand-950 p-6 text-white shadow-pop sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <Avatar name={emp.fullName} size="lg" className="bg-accent-500 text-xl font-black text-brand-950 ring-4 ring-white/10" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-extrabold tracking-tight">{emp.fullName}</h1>
              <Badge tone={emp.status === 'aktif' ? 'success' : 'neutral'} className="bg-white/10 text-white ring-white/20">{STATUS_LABEL[emp.status]}</Badge>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-brand-200">
              <span className="font-semibold">{emp.employeeCode}</span>
              <span className="inline-flex items-center gap-1"><Briefcase size={13} /> {emp.positionName}</span>
              <span className="inline-flex items-center gap-1"><Building2 size={13} /> {emp.departmentName}</span>
              <span className="inline-flex items-center gap-1"><CalendarDays size={13} /> Bergabung {formatDate(emp.joinDate)}</span>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] font-semibold text-brand-300">Gaji Pokok</div>
            <div className="num text-2xl font-extrabold">{formatRupiah(emp.baseSalary)}</div>
            <div className="text-[11px] text-brand-300">PTKP {emp.ptkpStatus}</div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Info pribadi */}
        <Card>
          <CardHeader title="Informasi Pribadi" icon={<UserRound size={17} />} />
          <dl className="space-y-3 text-sm">
            {[
              { icon: Mail, label: 'Email', value: emp.email },
              { icon: Phone, label: 'Telepon', value: emp.phone || '-' },
              { icon: UserRound, label: 'Jenis Kelamin', value: emp.gender === 'P' ? 'Perempuan' : 'Laki-laki' },
              { icon: CalendarDays, label: 'Tanggal Lahir', value: emp.birthDate ? formatDate(emp.birthDate) : '-' },
              { icon: MapPin, label: 'Alamat', value: emp.address || '-' },
            ].map((r) => (
              <div key={r.label} className="flex items-start gap-3">
                <r.icon size={15} className="mt-0.5 shrink-0 text-ink-400" />
                <div className="min-w-0">
                  <dt className="text-[11px] font-semibold uppercase tracking-wide text-ink-400">{r.label}</dt>
                  <dd className="break-words text-ink-900">{r.value}</dd>
                </div>
              </div>
            ))}
          </dl>
        </Card>

        {/* Kepegawaian */}
        <Card>
          <CardHeader title="Data Kepegawaian" icon={<BadgeCheck size={17} />} />
          <dl className="space-y-3 text-sm">
            {[
              { label: 'Kode Karyawan', value: emp.employeeCode },
              { label: 'Departemen', value: emp.departmentName },
              { label: 'Jabatan', value: emp.positionName },
              { label: 'Gaji Pokok', value: formatRupiah(emp.baseSalary) },
              { label: 'Status PTKP', value: emp.ptkpStatus },
              { label: 'Status Karyawan', value: <Badge tone={statusTone(emp.status)}>{STATUS_LABEL[emp.status]}</Badge> },
              { label: 'Akun Pengguna', value: emp.hasUser ? 'Terhubung' : 'Belum ada akun' },
            ].map((r) => (
              <div key={r.label} className="flex items-center justify-between gap-3 border-b border-ink-50 pb-2.5 last:border-0">
                <span className="text-xs text-ink-500">{r.label}</span>
                <span className="text-right text-sm font-semibold text-ink-900">{r.value}</span>
              </div>
            ))}
          </dl>
        </Card>

        {/* Rekap absensi bulan ini */}
        <Card>
          <CardHeader title="Rekap Absensi Bulan Ini" subtitle={new Date().toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })} icon={<Clock3 size={17} />} />
          <div className="grid grid-cols-2 gap-3">
            {[
              { l: 'Hadir', v: emp.attendanceSummary.present, cls: 'bg-emerald-50 text-emerald-700' },
              { l: 'Terlambat', v: emp.attendanceSummary.late, cls: 'bg-amber-50 text-amber-700' },
              { l: 'Izin/Sakit/Cuti', v: emp.attendanceSummary.leaveDays, cls: 'bg-sky-50 text-sky-700' },
              { l: 'Alpha', v: emp.attendanceSummary.alpha, cls: 'bg-red-50 text-red-700' },
            ].map((s) => (
              <div key={s.l} className={`rounded-xl px-4 py-3 ${s.cls}`}>
                <div className="num text-2xl font-extrabold">{s.v}</div>
                <div className="text-[11px] font-semibold opacity-80">{s.l}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between rounded-xl bg-ink-50 px-4 py-3 text-sm">
            <span className="text-ink-500">Total lembur</span>
            <span className="font-bold text-ink-900">{overtimeLabel(emp.attendanceSummary.overtimeMinutes)}</span>
          </div>
        </Card>
      </div>

      {/* Komponen gaji */}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Tunjangan Terpasang" subtitle={`${tunjangan.length} komponen`} icon={<Wallet2 size={17} />} />
          {tunjangan.length === 0 ? (
            <p className="rounded-xl bg-ink-50 px-4 py-5 text-center text-xs text-ink-500">Belum ada tunjangan yang dipasang.</p>
          ) : (
            <div className="space-y-2">
              {tunjangan.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-2.5">
                  <div>
                    <div className="text-sm font-semibold text-ink-900">{c.name}</div>
                    <div className="text-[11px] text-ink-400">{c.calcMethod === 'persentase' ? `${c.amount}% dari gaji pokok` : 'Nominal tetap'}</div>
                  </div>
                  <div className="num text-sm font-bold text-emerald-600">+{c.calcMethod === 'persentase' ? `${c.amount}%` : formatRupiah(c.amount)}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title="Potongan Terpasang" subtitle={`${potongan.length} komponen`} icon={<Wallet2 size={17} />} />
          {potongan.length === 0 ? (
            <p className="rounded-xl bg-ink-50 px-4 py-5 text-center text-xs text-ink-500">Belum ada potongan yang dipasang.</p>
          ) : (
            <div className="space-y-2">
              {potongan.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-xl border border-ink-100 px-4 py-2.5">
                  <div>
                    <div className="text-sm font-semibold text-ink-900">{c.name}</div>
                    <div className="text-[11px] text-ink-400">{c.calcMethod === 'persentase' ? `${c.amount}% dari gaji pokok` : 'Nominal tetap'}</div>
                  </div>
                  <div className="num text-sm font-bold text-red-600">−{c.calcMethod === 'persentase' ? `${c.amount}%` : formatRupiah(c.amount)}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Riwayat penggajian */}
      <Card className="mt-4" padding="p-0">
        <div className="p-5 pb-0">
          <CardHeader title="Riwayat Penggajian" subtitle="12 periode terakhir" icon={<Receipt size={17} />} />
        </div>
        {emp.payrollHistory.length === 0 ? (
          <EmptyState icon={<Receipt size={22} />} title="Belum ada riwayat penggajian" description="Riwayat muncul setelah karyawan ikut periode penggajian." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 bg-ink-50/60 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-4 py-3">Periode</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Pendapatan</th>
                  <th className="px-4 py-3 text-right">Potongan</th>
                  <th className="px-4 py-3 text-right">Gaji Bersih</th>
                  <th className="px-4 py-3">No. Slip</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {emp.payrollHistory.map((h) => (
                  <tr key={h.itemId} className="hover:bg-ink-50/50">
                    <td className="px-4 py-3 font-semibold text-ink-900">{formatDate(`${h.periodYear}-${String(h.periodMonth).padStart(2, '0')}-01`, { short: true }).replace(/^\d+ /, '')}</td>
                    <td className="px-4 py-3"><Badge tone={statusTone(h.status)}>{STATUS_LABEL[h.status]}</Badge></td>
                    <td className="num px-4 py-3 text-right">{formatRupiah(h.grossSalary)}</td>
                    <td className="num px-4 py-3 text-right text-red-600">−{formatRupiah(h.totalDeductions)}</td>
                    <td className="num px-4 py-3 text-right font-bold text-ink-900">{formatRupiah(h.netSalary)}</td>
                    <td className="px-4 py-3 text-xs text-ink-500">{h.slipNumber ?? '-'}</td>
                    <td className="px-4 py-3 text-right">
                      {h.status !== 'draft' && h.slipNumber ? (
                        <Link to={`/payslips/${h.itemId}`} className="text-xs font-semibold text-brand-700 hover:underline">Lihat slip</Link>
                      ) : (
                        <Link to={`/payrolls/${h.payrollId}`} className="text-xs font-semibold text-brand-700 hover:underline">Detail</Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-4 flex justify-end">
        <Link to="/employees"><Button variant="outline" icon={<ArrowLeft size={16} />}>Kembali</Button></Link>
      </div>
    </div>
  );
}
