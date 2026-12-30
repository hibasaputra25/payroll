import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AlertCircle, ArrowRight, CalendarDays, Clock3, Receipt, Wallet2, UserCheck, CalendarOff } from 'lucide-react';
import { api } from '../lib/api';
import type { EmployeeDashboard } from '../lib/types';
import { formatDate, formatDateTime, formatRupiah, overtimeLabel, STATUS_LABEL, dayName } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton, StatCard, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function DashboardKaryawanPage() {
  const { user } = useAuth();
  const [data, setData] = useState<EmployeeDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<EmployeeDashboard>('/dashboard')
      .then(setData)
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data) {
    return (
      <div>
        <Skeleton className="mb-6 h-20 w-80" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-28" />)}</div>
        <Skeleton className="mt-4 h-72" />
      </div>
    );
  }

  if (!data.linked || !data.profile) {
    return (
      <Card>
        <EmptyState
          icon={<AlertCircle size={24} />}
          title="Akun belum terhubung ke data karyawan"
          description="Hubungi administrator/HRD agar akun Anda ditautkan dengan data karyawan terlebih dahulu."
        />
      </Card>
    );
  }

  const p = data.profile;
  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
  const att = data.monthAttendance!;
  const bal = data.leaveBalance!;
  const latest = data.latestPayslip;
  const trend = data.salaryTrend ?? [];
  const periodName = now.toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

  return (
    <div className="animate-fade-up">
      {/* Header kartu profil */}
      <div className="relative mb-5 overflow-hidden rounded-3xl bg-brand-950 p-6 text-white shadow-pop sm:p-7">
        <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-accent-500/15 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold text-brand-300">{greeting},</div>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{p.fullName}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold ring-1 ring-white/15">{p.employeeCode}</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold ring-1 ring-white/15">{p.positionName}</span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 font-semibold ring-1 ring-white/15">{p.departmentName}</span>
            </div>
            <div className="mt-3 text-xs text-brand-200">
              Bergabung sejak {formatDate(p.joinDate)} · PTKP {p.ptkpStatus}
            </div>
          </div>
          <div className="rounded-2xl bg-white/[0.08] px-4 py-3 text-right ring-1 ring-white/10">
            <div className="text-[11px] font-semibold text-brand-300">Sisa Cuti {bal.year}</div>
            <div className="num mt-0.5 text-2xl font-extrabold">
              {bal.remaining}
              <span className="text-sm font-semibold text-brand-300">/{bal.quota} hari</span>
            </div>
            <Link to="/leaves" className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-accent-300 hover:underline">
              Ajukan cuti <ArrowRight size={12} />
            </Link>
          </div>
        </div>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Kehadiran Bulan Ini" value={att.present} icon={<UserCheck size={20} />} tone="brand" sub={`Tepat waktu ${att.onTime} · Terlambat ${att.late}`} />
        <StatCard label="Ketidakhadiran" value={att.alpha} icon={<CalendarOff size={20} />} tone="rose" sub={`${att.leave} hari izin/sakit/cuti · ${att.alpha} alpha`} />
        <StatCard label="Total Lembur" value={overtimeLabel(att.overtimeMinutes)} icon={<Clock3 size={20} />} tone="sky" sub={periodName} />
        <StatCard
          label="Gaji Bersih Terakhir"
          value={latest ? latest.netFormatted : '-'}
          icon={<Wallet2 size={20} />}
          tone="amber"
          sub={latest ? `Periode ${latest.periodLabel}` : 'Belum ada slip gaji'}
          footer={
            latest ? (
              <Link to={`/payslips/${latest.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                Lihat slip gaji <ArrowRight size={13} />
              </Link>
            ) : undefined
          }
        />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        {/* Tren gaji */}
        <Card className="lg:col-span-2">
          <CardHeader
            title="Tren Gaji Bersih"
            subtitle="Perbandingan gaji bersih yang diterima beberapa periode terakhir"
            icon={<Wallet2 size={17} />}
            action={
              <Link to="/payslips">
                <Button variant="outline" size="sm" icon={<Receipt size={14} />}>Semua Slip</Button>
              </Link>
            }
          />
          {trend.length === 0 ? (
            <EmptyState icon={<Receipt size={22} />} title="Belum ada riwayat gaji" description="Slip gaji akan muncul setelah penggajian difinalisasi." />
          ) : (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gradSalary" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#f59e0b" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#f59e0b" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8b9994' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 10, fill: '#8b9994' }} axisLine={false} tickLine={false} width={54} tickFormatter={(v: number) => `${(v / 1_000_000).toFixed(0)} jt`} />
                  <Tooltip
                    formatter={(value) => [formatRupiah(value as number), 'Gaji Bersih']}
                    labelFormatter={(_, payload) => (payload?.[0]?.payload as { periodLabel?: string })?.periodLabel ?? ''}
                    contentStyle={{ borderRadius: 12, border: '1px solid #dbe4e0', fontSize: 12 }}
                  />
                  <Area type="monotone" dataKey="netSalary" stroke="#f59e0b" strokeWidth={2.5} fill="url(#gradSalary)" dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }} baseValue="dataMin" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        {/* Slip terakhir */}
        <Card>
          <CardHeader title="Slip Gaji Terakhir" subtitle="Rincian singkat gaji terakhir" icon={<Receipt size={17} />} />
          {latest ? (
            <div className="space-y-3">
              <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-4 text-white">
                <div className="text-[11px] font-semibold text-brand-100">{latest.periodLabel}</div>
                <div className="mt-1 text-[11px] text-brand-200">Gaji Bersih</div>
                <div className="num mt-0.5 text-2xl font-extrabold">{latest.netFormatted}</div>
                <div className="mt-2 flex items-center gap-2">
                  <Badge tone="success" className="bg-white/15 text-white ring-white/20">{STATUS_LABEL[latest.status]}</Badge>
                  <span className="text-[10px] text-brand-200">{latest.slipNumber}</span>
                </div>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between"><span className="text-ink-500">Pendapatan Bruto</span><span className="num font-semibold text-ink-900">{formatRupiah(latest.grossSalary)}</span></div>
                <div className="flex justify-between"><span className="text-ink-500">Total Potongan</span><span className="num font-semibold text-red-600">−{formatRupiah(latest.totalDeductions)}</span></div>
              </div>
              <Link to={`/payslips/${latest.id}`}>
                <Button className="w-full" size="sm" icon={<Receipt size={15} />}>Buka Slip Gaji</Button>
              </Link>
            </div>
          ) : (
            <EmptyState icon={<Receipt size={22} />} title="Belum ada slip gaji" description="Slip muncul setelah penggajian final." />
          )}
        </Card>
      </div>

      {/* Riwayat absensi */}
      <Card className="mt-4">
        <CardHeader title="Absensi Terakhir" subtitle={`${(data.recentAttendance ?? []).length} catatan terbaru`} icon={<CalendarDays size={17} />} />
        {(data.recentAttendance ?? []).length === 0 ? (
          <EmptyState icon={<CalendarDays size={22} />} title="Belum ada data absensi" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-ink-100 text-[11px] font-bold uppercase tracking-wider text-ink-400">
                  <th className="px-3 py-2.5">Tanggal</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Jam Masuk</th>
                  <th className="px-3 py-2.5">Jam Keluar</th>
                  <th className="px-3 py-2.5">Terlambat</th>
                  <th className="px-3 py-2.5">Lembur</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {(data.recentAttendance ?? []).map((a) => (
                  <tr key={a.date} className="hover:bg-ink-50/60">
                    <td className="px-3 py-3">
                      <div className="font-semibold text-ink-900">{formatDate(a.date)}</div>
                      <div className="text-[11px] text-ink-400">{dayName(a.date)}</div>
                    </td>
                    <td className="px-3 py-3"><Badge tone={statusTone(a.status)}>{STATUS_LABEL[a.status]}</Badge></td>
                    <td className="num px-3 py-3">{a.checkIn ?? '-'}</td>
                    <td className="num px-3 py-3">{a.checkOut ?? '-'}</td>
                    <td className="px-3 py-3">{a.lateMinutes > 0 ? `${a.lateMinutes} menit` : '-'}</td>
                    <td className="px-3 py-3">{overtimeLabel(a.overtimeMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {data.pendingLeaveCount ? (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertCircle size={18} />
          Anda memiliki {data.pendingLeaveCount} pengajuan cuti/izin yang masih menunggu persetujuan.
          <Link to="/leaves" className="ml-auto font-semibold underline">Lihat pengajuan</Link>
        </div>
      ) : null}
      <div className="mt-4 text-[11px] text-ink-400">Data per {formatDateTime(data.generatedAt)}</div>
    </div>
  );
}
