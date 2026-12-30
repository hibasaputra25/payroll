import { useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Users, Briefcase, CalendarCheck2, CalendarRange, Wallet2, BadgeDollarSign, Receipt, BarChart3, TrendingUp,
  ShieldCheck, Settings2, ScrollText, LogOut, Menu, X, KeyRound, CalendarDays, ChevronRight, Bell,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Avatar, Badge, Button, Field, Input, Modal } from './ui';
import { api } from '../lib/api';
import { toast } from 'sonner';

type Role = 'admin' | 'hrd' | 'karyawan';

interface MenuItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
  end?: boolean;
  badge?: string;
}

interface MenuGroup {
  title: string;
  items: MenuItem[];
}

const MENU: MenuGroup[] = [
  {
    title: 'Utama',
    items: [
      { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['admin', 'hrd', 'karyawan'], end: true },
      { to: '/payslips', label: 'Slip Gaji', icon: Receipt, roles: ['admin', 'hrd', 'karyawan'] },
      { to: '/calendar', label: 'Kalender', icon: CalendarRange, roles: ['admin', 'hrd', 'karyawan'] },
      { to: '/leaves', label: 'Cuti & Izin', icon: CalendarDays, roles: ['admin', 'hrd', 'karyawan'] },
    ],
  },
  {
    title: 'Administrasi Payroll',
    items: [
      { to: '/employees', label: 'Data Karyawan', icon: Users, roles: ['admin', 'hrd'] },
      { to: '/positions', label: 'Data Jabatan', icon: Briefcase, roles: ['admin', 'hrd'] },
      { to: '/attendance', label: 'Absensi', icon: CalendarCheck2, roles: ['admin', 'hrd'] },
      { to: '/components', label: 'Komponen Gaji', icon: Wallet2, roles: ['admin', 'hrd'] },
      { to: '/payrolls', label: 'Penggajian', icon: BadgeDollarSign, roles: ['admin', 'hrd'] },
      { to: '/payroll-progress', label: 'Progres Gaji', icon: TrendingUp, roles: ['admin', 'hrd', 'karyawan'] },
      { to: '/reports', label: 'Laporan', icon: BarChart3, roles: ['admin', 'hrd'] },
    ],
  },
  {
    title: 'Sistem',
    items: [
      { to: '/users', label: 'Pengguna', icon: ShieldCheck, roles: ['admin'] },
      { to: '/settings', label: 'Pengaturan', icon: Settings2, roles: ['admin', 'hrd'] },
      { to: '/audit-logs', label: 'Audit Log', icon: ScrollText, roles: ['admin'] },
    ],
  },
];

const ROLE_LABEL: Record<Role, string> = { admin: 'Administrator', hrd: 'HRD', karyawan: 'Karyawan' };

export default function AppLayout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const role = (user?.role ?? 'karyawan') as Role;
  const groups = useMemo(
    () => MENU.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length > 0),
    [role],
  );

  // Kunci scroll halaman saat sidebar mobile (drawer) terbuka.
  useEffect(() => {
    if (!sidebarOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sidebarOpen]);

  const pageTitle = useMemo(() => {
    if (!user) return '';
    const all = MENU.flatMap((g) => g.items);
    if (location.pathname.startsWith('/employees/')) return 'Detail Karyawan';
    if (location.pathname.startsWith('/payrolls/')) return 'Detail Penggajian';
    if (location.pathname.startsWith('/payslips/')) return 'Slip Gaji';
    const found = all.find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to) && i.to !== '/'));
    return found?.label ?? 'SipGaji';
  }, [location.pathname, user]);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  async function submitPassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 6) return toast.error('Password baru minimal 6 karakter');
    if (newPassword !== confirmPassword) return toast.error('Konfirmasi password tidak sama');
    setSavingPassword(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      toast.success('Password berhasil diubah');
      setPasswordOpen(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSavingPassword(false);
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-brand-950 text-brand-100">
      <div className="flex items-center gap-3 px-5 pb-5 pt-6">
        <img
          src="/logo_gold.png"
          alt="SipGaji — Sistem Informasi Penggajian"
          width={2172}
          height={724}
          className="h-auto w-[168px] max-w-full"
        />
        <button className="ml-auto rounded-lg p-1.5 text-brand-300 hover:bg-white/10 lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Tutup menu">
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {groups.map((group) => (
          <div key={group.title}>
            <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-brand-400/80">{group.title}</div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-semibold transition-all ${
                        isActive
                          ? 'bg-white/10 text-white shadow-inner ring-1 ring-white/10'
                          : 'text-brand-200/85 hover:bg-white/[0.06] hover:text-white'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <Icon size={17} className={isActive ? 'text-accent-400' : 'text-brand-300 group-hover:text-brand-100'} />
                        <span className="flex-1">{item.label}</span>
                        {isActive && <ChevronRight size={14} className="text-accent-400" />}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="m-3 rounded-2xl bg-white/[0.06] p-3 ring-1 ring-white/10">
        <div className="flex items-center gap-3">
          <Avatar name={user?.name ?? '?'} size="sm" className="bg-accent-500 text-brand-950" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-bold text-white">{user?.name}</div>
            <div className="truncate text-[11px] text-brand-300">{ROLE_LABEL[role]}</div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => setPasswordOpen(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-[11px] font-semibold text-brand-100 transition hover:bg-white/20"
          >
            <KeyRound size={13} /> Password
          </button>
          <button
            onClick={handleLogout}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-red-500/20 px-2 py-2 text-[11px] font-semibold text-red-200 transition hover:bg-red-500/30"
          >
            <LogOut size={13} /> Keluar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-ink-50">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] lg:block">{sidebar}</aside>

      {/* Sidebar mobile */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/50 backdrop-blur-sm animate-fade-in" onClick={() => setSidebarOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-[270px] shadow-pop animate-fade-in">{sidebar}</div>
        </div>
      )}

      <div className="lg:pl-[248px]">
        {/* Topbar */}
        <header className="app-header sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-ink-200/70 bg-white/85 px-4 backdrop-blur-md sm:px-6">
          <button className="grid h-10 w-10 place-items-center rounded-xl text-ink-500 hover:bg-ink-100 lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Buka menu">
            <Menu size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-400">SipGaji</div>
            <div className="truncate text-sm font-bold text-ink-900">{pageTitle}</div>
          </div>
          <div className="hidden items-center gap-2 text-xs font-medium text-ink-500 sm:flex">
            <Bell size={16} className="text-ink-400" />
            <span>
              {new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
            </span>
          </div>
          <div className="hidden h-6 w-px bg-ink-200 sm:block" />
          <div className="flex items-center gap-2.5">
            <Avatar name={user?.name ?? '?'} size="sm" />
            <div className="hidden sm:block">
              <div className="text-xs font-bold leading-tight text-ink-900">{user?.name}</div>
              <Badge tone={role === 'admin' ? 'brand' : role === 'hrd' ? 'info' : 'neutral'} className="mt-0.5">{ROLE_LABEL[role]}</Badge>
            </div>
          </div>
        </header>

        {/* Content */}
        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>

      {/* Modal ganti password */}
      <Modal
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        title="Ubah Password"
        subtitle="Gunakan minimal 6 karakter"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setPasswordOpen(false)}>Batal</Button>
            <Button type="submit" form="change-password-form" loading={savingPassword}>Simpan Password</Button>
          </>
        }
      >
        <form id="change-password-form" onSubmit={submitPassword} className="space-y-4">
          <Field label="Password Saat Ini" required>
            <Input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required autoComplete="current-password" />
          </Field>
          <Field label="Password Baru" required>
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required autoComplete="new-password" />
          </Field>
          <Field label="Konfirmasi Password Baru" required>
            <Input type="password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} required autoComplete="new-password" />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
