import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, Wallet2, Users, BarChart3 } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { Button, Input } from '../components/ui';

const DEMO = [
  { role: 'Admin', email: 'admin@sipgaji.id', password: 'admin123', desc: 'Akses penuh seluruh sistem' },
  { role: 'HRD', email: 'hrd@sipgaji.id', password: 'hrd123', desc: 'Kelola karyawan & penggajian' },
  { role: 'Karyawan', email: 'karyawan@sipgaji.id', password: 'karyawan123', desc: 'Lihat slip & ajukan cuti' },
];

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (loading) return null;
  if (user) return <Navigate to="/" replace />;

  const from = (location.state as { from?: string } | null)?.from || '/';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email || !password) return;
    setSubmitting(true);
    try {
      const u = await login(email.trim(), password);
      toast.success(`Selamat datang, ${u.name}!`);
      navigate(from, { replace: true });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  async function quickLogin(demoEmail: string, demoPassword: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    setSubmitting(true);
    try {
      const u = await login(demoEmail, demoPassword);
      toast.success(`Selamat datang, ${u.name}!`);
      navigate('/', { replace: true });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
      {/* Panel kiri */}
      <div className="relative hidden overflow-hidden bg-brand-950 p-10 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-600/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-20 h-96 w-96 rounded-full bg-accent-500/20 blur-3xl" />

        <div className="relative">
          <img
            src="/logo_gold.png"
            alt="SipGaji — Sistem Informasi Penggajian"
            width={2172}
            height={724}
            className="h-auto w-[220px] drop-shadow-lg xl:w-[250px]"
          />
        </div>

        <div className="relative max-w-lg">
          <h1 className="text-4xl font-extrabold leading-[1.15] tracking-tight">
            Kelola gaji karyawan dalam<br />
            <span className="text-accent-400">satu sistem terpadu.</span>
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-brand-200/90">
            Dari absensi, tunjangan, lembur, potongan, hingga slip gaji siap cetak.
          </p>

          <div className="mt-8 grid grid-cols-3 gap-3">
            {[
              { icon: Users, label: 'Data Karyawan', desc: '18 modul master' },
              { icon: Wallet2, label: 'Penggajian Otomatis', desc: 'Lembur & PPh 21' },
              { icon: BarChart3, label: 'Laporan Rekap', desc: 'Excel & CSV' },
            ].map((f) => (
              <div key={f.label} className="rounded-2xl bg-white/[0.06] p-4 ring-1 ring-white/10">
                <f.icon size={20} className="mb-2 text-accent-400" />
                <div className="text-xs font-bold">{f.label}</div>
                <div className="mt-0.5 text-[11px] text-brand-300">{f.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="relative text-xs text-brand-300">© {new Date().getFullYear()} SipGaji · Fadiyah</div>
      </div>

      {/* Panel kanan */}
      <div className="flex items-center justify-center bg-ink-50 px-5 py-10 sm:px-10">
        <div className="w-full max-w-md animate-fade-up">
          <div className="mb-6 flex justify-center lg:hidden">
            <img
              src="/logo_emerald.png"
              alt="SipGaji — Sistem Informasi Penggajian"
              width={2172}
              height={724}
              className="h-auto w-[250px]"
            />
          </div>

          <div className="rounded-3xl border border-ink-200/70 bg-white p-7 shadow-card sm:p-8">
            <div className="mb-6">
              <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Masuk ke akun</h2>
              <p className="mt-1 text-sm text-ink-500">Gunakan email dan password akun SipGaji Anda.</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-700">Email</label>
                <div className="relative">
                  <Mail size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@perusahaan.co.id"
                    className="pl-10"
                    required
                    autoComplete="username"
                    autoFocus
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-700">Password</label>
                <div className="relative">
                  <Lock size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-400" />
                  <Input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="pl-10 pr-11"
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <Button type="submit" size="lg" loading={submitting} className="w-full" icon={<ArrowRight size={17} />}>
                Masuk
              </Button>
            </form>

            <div className="my-6 flex items-center gap-3">
              <div className="h-px flex-1 bg-ink-100" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">Akun demo</span>
              <div className="h-px flex-1 bg-ink-100" />
            </div>

            <div className="space-y-2">
              {DEMO.map((d) => (
                <button
                  key={d.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => quickLogin(d.email, d.password)}
                  className="group flex w-full items-center gap-3 rounded-xl border border-ink-200 bg-white px-3.5 py-2.5 text-left transition hover:border-brand-400 hover:bg-brand-50/50 disabled:opacity-60"
                >
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-ink-100 text-ink-500 transition group-hover:bg-brand-100 group-hover:text-brand-700">
                    <ShieldCheck size={17} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-ink-900">{d.role}</div>
                    <div className="truncate text-[11px] text-ink-500">{d.email} · {d.password}</div>
                  </div>
                  <ArrowRight size={16} className="text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
                </button>
              ))}
            </div>
          </div>

          <p className="mt-5 text-center text-xs text-ink-400">
            Klik salah satu akun demo untuk langsung masuk tanpa mengetik.
          </p>
        </div>
      </div>
    </div>
  );
}
