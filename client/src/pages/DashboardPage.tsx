import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import {
  Users, UserCheck, Wallet2, Clock3, AlertTriangle, ArrowUpRight, CalendarDays, CircleDollarSign, TrendingUp, CalendarOff,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AdminDashboard } from '../lib/types';
import { formatDate, formatRupiah, monthName, periodLabel, STATUS_LABEL } from '../lib/format';
import { Badge, Button, Card, CardHeader, EmptyState, PageHeader, Skeleton, StatCard, statusTone } from '../components/ui';
import { useAuth } from '../context/AuthContext';

const PIE_COLORS = ['#118263', '#41bc95', '#f59e0b', '#0ea5e9', '#8b5cf6', '#ef4444'];

function ChartTooltip({ active, payload, label }: { active?: boolean; payload?: { name: string; value: number; color?: string }[]; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-xs shadow-pop">
      <div className="mb-1 font-bold text-ink-900">{label}</div>
      {payload.map((p) => (
        <div key={p.name} className="flex items-center gap-2 text-ink-600">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color ?? '#118263' }} />
          {p.name}: <span className="num font-semibold text-ink-900">{formatRupiah(p.value)}</span>
        </div>
      ))}
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    api<AdminDashboard>('/dashboard')
      .then((res) => mounted && setData(res))
      .catch(() => undefined)
      .finally(() => mounted && setLoading(false));
    return () => { mounted = false; };
  }, []);

  if (loading || !data) {
    return (
      <div>
        <Skeleton className="mb-6 h-16 w-72" />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-80 lg:col-span-2" />
          <Skeleton className="h-80" />
        </div>
      </div>
    );
  }

  const now = new Date();
  const hour = now.getHours();
  const greeting = hour < 11 ? 'Selamat pagi' : hour < 15 ? 'Selamat siang' : hour < 18 ? 'Selamat sore' : 'Selamat malam';
  const att = data.attendanceToday;
  const payrollStatus = data.currentPayroll?.status ?? null;
  const trend = data.payrollTrend;
  const totalDeptActive = data.departmentDistribution.reduce((a, b) => a + b.active, 0) || 1;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title={`${greeting}, ${user?.name?.split(' ')[0] ?? 'Admin'}`}
        description={`Ringkasan penggajian ${periodLabel(now.getMonth() + 1, now.getFullYear())}`}
        actions={
          <>
            <Link to="/attendance">
              <Button variant="outline" icon={<CalendarDays size={16} />}>Absensi</Button>
            </Link>
            <Link to="/payrolls">
              <Button icon={<Wallet2 size={16} />}>Kelola Penggajian</Button>
            </Link>
          </>
        }
      />

      {/* Stat cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Karyawan Aktif"
          value={data.activeEmployeeCount}
          icon={<Users size={20} />}
          tone="brand"
          sub={`${data.employeeCount} total · ${data.departmentCount} departemen`}
        />
        <StatCard
          label="Kehadiran Hari Ini"
          value={att.isWeekend ? 'Akhir Pekan' : `${att.present}/${att.activeEmployees}`}
          icon={<UserCheck size={20} />}
          tone="sky"
          sub={
            att.isWeekend
              ? 'Tidak ada jadwal kerja hari ini'
              : `${att.late} terlambat · ${att.leaveDays} izin/cuti · ${att.notRecorded} belum absen`
          }
          footer={
            <div className="flex items-center gap-2">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${att.isWeekend ? 0 : att.rate}%` }} />
              </div>
              <span className="num font-bold text-ink-900">{att.isWeekend ? '—' : `${att.rate}%`}</span>
            </div>
          }
        />
        <StatCard
          label="Penggajian Bulan Ini"
          value={data.currentPayroll ? data.currentPayroll.netFormatted : 'Belum ada'}
          icon={<Wallet2 size={20} />}
          tone="amber"
          sub={
            data.currentPayroll ? (
              <span className="flex items-center gap-2">
                {data.currentPayroll.periodLabel}
                <Badge tone={statusTone(data.currentPayroll.status)}>{STATUS_LABEL[data.currentPayroll.status]}</Badge>
              </span>
            ) : 'Silakan buat periode penggajian'
          }
          footer={
            data.currentPayroll ? (
              <Link to={`/payrolls/${data.currentPayroll.id}`} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                Lihat detail <ArrowUpRight size={13} />
              </Link>
            ) : (
              <Link to="/payrolls" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                Buat penggajian <ArrowUpRight size={13} />
              </Link>
            )
          }
        />
        <StatCard
          label="Cuti Menunggu Persetujuan"
          value={data.pendingLeaveCount}
          icon={<CalendarOff size={20} />}
          tone={data.pendingLeaveCount > 0 ? 'rose' : 'violet'}
          sub={data.pendingLeaveCount > 0 ? 'Perlu ditinjau HRD' : 'Semua pengajuan telah diproses'}
          footer={
            <Link to="/leaves" className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
              Buka halaman cuti <ArrowUpRight size={13} />
            </Link>
          }
        />
      </div>

      {/* Charts */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Tren Pengeluaran Gaji"
            subtitle="Total gaji bersih (take home pay) 6 bulan terakhir — bulan berjalan mengikuti status draft"
            icon={<TrendingUp size={17} />}
            action={<Badge tone="brand">{trend.reduce((a, b) => a + b.netTotal, 0) > 0 ? formatRupiah(trend.reduce((a, b) => a + b.netTotal, 0), { compact: true }) : '-'}</Badge>}
          />
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="gradNet" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#118263" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#118263" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8efec" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#8b9994' }} axisLine={false} tickLine={false} />
                <YAxis
                  tick={{ fontSize: 10, fill: '#8b9994' }}
                  axisLine={false}
                  tickLine={false}
                  width={58}
                  tickFormatter={(v: number) => `${(v / 1_000_000).toFixed(0)} jt`}
                />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="netTotal" name="Gaji Bersih" stroke="#118263" strokeWidth={2.5} fill="url(#gradNet)" dot={{ r: 3, fill: '#118263', strokeWidth: 0 }} activeDot={{ r: 5 }} connectNulls={false} baseValue="dataMin" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <CardHeader title="Komposisi Karyawan" subtitle="Karyawan aktif per departemen" icon={<Users size={17} />} />
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data.departmentDistribution.filter((d) => d.active > 0)}
                  dataKey="active"
                  nameKey="name"
                  innerRadius={48}
                  outerRadius={72}
                  paddingAngle={3}
                  strokeWidth={0}
                >
                  {data.departmentDistribution.filter((d) => d.active > 0).map((entry, i) => (
                    <Cell key={entry.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, name) => [value, name]}
                  contentStyle={{ borderRadius: 12, border: '1px solid #dbe4e0', fontSize: 12 }}
                />
                <Legend
                  layout="horizontal"
                  verticalAlign="bottom"
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: 11, color: '#64756f' }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 space-y-1.5">
            {data.departmentDistribution.map((d, i) => (
              <div key={d.name} className="flex items-center gap-2 text-xs">
                <span className="h-2 w-2 rounded-full" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                <span className="flex-1 truncate text-ink-600">{d.name}</span>
                <span className="num font-bold text-ink-900">{d.active}</span>
                <span className="num w-10 text-right text-ink-400">{Math.round((d.active / totalDeptActive) * 100)}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      {/* Lower row */}
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            title="Penggajian Terbaru"
            subtitle="Periode penggajian terkini beserta statusnya"
            icon={<CircleDollarSign size={17} />}
            action={<Link to="/payrolls" className="text-xs font-semibold text-brand-700 hover:underline">Semua periode</Link>}
          />
          {data.recentPayrolls.length === 0 ? (
            <EmptyState icon={<Wallet2 size={22} />} title="Belum ada penggajian" description="Buat periode penggajian pertama Anda." />
          ) : (
            <div className="space-y-2">
              {data.recentPayrolls.map((p) => (
                <Link
                  key={p.id}
                  to={`/payrolls/${p.id}`}
                  className="flex items-center gap-3 rounded-xl border border-ink-100 px-4 py-3 transition hover:border-brand-200 hover:bg-brand-50/40"
                >
                  <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-700">
                    <CalendarDays size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink-900">{p.periodLabel}</div>
                    <div className="text-xs text-ink-500">{p.employeeCount} karyawan</div>
                  </div>
                  <div className="text-right">
                    <div className="num text-sm font-extrabold text-ink-900">{p.netFormatted}</div>
                    <Badge tone={statusTone(p.status)} className="mt-1">{STATUS_LABEL[p.status]}</Badge>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Absensi Bulan Ini" subtitle={periodLabel(now.getMonth() + 1, now.getFullYear())} icon={<Clock3 size={17} />} />
            <div className="grid grid-cols-2 gap-3">
              {[
                { label: 'Hadir', value: data.monthAttendance.present, cls: 'text-emerald-600 bg-emerald-50' },
                { label: 'Terlambat', value: data.monthAttendance.late, cls: 'text-amber-600 bg-amber-50' },
                { label: 'Izin/Sakit/Cuti', value: data.monthAttendance.leave, cls: 'text-sky-600 bg-sky-50' },
                { label: 'Alpha', value: data.monthAttendance.alpha, cls: 'text-red-600 bg-red-50' },
              ].map((s) => (
                <div key={s.label} className={`rounded-xl px-3.5 py-3 ${s.cls}`}>
                  <div className="num text-xl font-extrabold">{s.value}</div>
                  <div className="text-[11px] font-semibold opacity-80">{s.label}</div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="Perlu Persetujuan" subtitle="Pengajuan cuti/izin terbaru" icon={<AlertTriangle size={17} />} />
            {data.pendingLeaves.length === 0 ? (
              <p className="rounded-xl bg-ink-50 px-4 py-5 text-center text-xs text-ink-500">Tidak ada pengajuan yang menunggu.</p>
            ) : (
              <div className="space-y-2.5">
                {data.pendingLeaves.map((l) => (
                  <div key={l.id} className="flex items-start gap-3">
                    <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-amber-400" />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-ink-900">{l.employeeName}</div>
                      <div className="text-[11px] text-ink-500">
                        {STATUS_LABEL[l.leaveType]} {l.days} hari · {formatDate(l.startDate, { short: true })}
                        {l.startDate !== l.endDate ? ` – ${formatDate(l.endDate, { short: true })}` : ''}
                      </div>
                    </div>
                    <Badge tone="warning">Menunggu</Badge>
                  </div>
                ))}
                <Link to="/leaves" className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                  Tinjau pengajuan <ArrowUpRight size={13} />
                </Link>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
