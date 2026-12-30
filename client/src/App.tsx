import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import AppLayout from './components/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import DashboardKaryawanPage from './pages/DashboardKaryawanPage';
import EmployeesPage from './pages/EmployeesPage';
import EmployeeDetailPage from './pages/EmployeeDetailPage';
import PositionsPage from './pages/PositionsPage';
import AttendancePage from './pages/AttendancePage';
import ComponentsPage from './pages/ComponentsPage';
import PayrollsPage from './pages/PayrollsPage';
import PayrollDetailPage from './pages/PayrollDetailPage';
import PayrollProgressPage from './pages/PayrollProgressPage';
import CalendarPage from './pages/CalendarPage';
import PayslipsPage from './pages/PayslipsPage';
import PayslipDetailPage from './pages/PayslipDetailPage';
import ReportsPage from './pages/ReportsPage';
import LeavesPage from './pages/LeavesPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import AuditLogsPage from './pages/AuditLogsPage';
import type { Role } from './lib/types';
import { Button, EmptyState } from './components/ui';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import type { ReactNode } from 'react';

function FullScreenLoader() {
  return (
    <div className="grid min-h-screen place-items-center bg-ink-50">
      <div className="flex flex-col items-center gap-3">
        <div className="grid h-12 w-12 animate-pulse place-items-center rounded-2xl bg-brand-600 text-lg font-black text-white">S</div>
        <div className="text-sm font-semibold text-ink-500">Memuat SipGaji...</div>
      </div>
    </div>
  );
}

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <>{children}</>;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) {
    return (
      <EmptyState
        icon={<ShieldAlert size={26} />}
        title="Akses ditolak"
        description="Anda tidak memiliki hak akses untuk membuka halaman ini."
        action={<Link to="/"><Button>Kembali ke Dashboard</Button></Link>}
      />
    );
  }
  return <>{children}</>;
}

function HomeDashboard() {
  const { user } = useAuth();
  return user?.role === 'karyawan' ? <DashboardKaryawanPage /> : <DashboardPage />;
}

function NotFound() {
  return (
    <EmptyState
      icon={<ShieldAlert size={26} />}
      title="Halaman tidak ditemukan"
      description="Alamat yang Anda buka tidak tersedia atau sudah dipindahkan."
      action={<Link to="/"><Button>Kembali ke Dashboard</Button></Link>}
    />
  );
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireAuth>
            <AppLayout />
          </RequireAuth>
        }
      >
        <Route index element={<HomeDashboard />} />
        <Route path="payslips" element={<PayslipsPage />} />
        <Route path="leaves" element={<LeavesPage />} />
        <Route path="calendar" element={<CalendarPage />} />

        <Route path="employees" element={<RequireRole roles={['admin', 'hrd']}><EmployeesPage /></RequireRole>} />
        <Route path="employees/:id" element={<RequireRole roles={['admin', 'hrd']}><EmployeeDetailPage /></RequireRole>} />
        <Route path="positions" element={<RequireRole roles={['admin', 'hrd']}><PositionsPage /></RequireRole>} />
        <Route path="attendance" element={<RequireRole roles={['admin', 'hrd']}><AttendancePage /></RequireRole>} />
        <Route path="components" element={<RequireRole roles={['admin', 'hrd']}><ComponentsPage /></RequireRole>} />
        <Route path="payrolls" element={<RequireRole roles={['admin', 'hrd']}><PayrollsPage /></RequireRole>} />
        <Route path="payrolls/:id" element={<RequireRole roles={['admin', 'hrd']}><PayrollDetailPage /></RequireRole>} />
        <Route path="payroll-progress" element={<PayrollProgressPage />} />
        <Route path="reports" element={<RequireRole roles={['admin', 'hrd']}><ReportsPage /></RequireRole>} />
        <Route path="settings" element={<RequireRole roles={['admin', 'hrd']}><SettingsPage /></RequireRole>} />
        <Route path="users" element={<RequireRole roles={['admin']}><UsersPage /></RequireRole>} />
        <Route path="audit-logs" element={<RequireRole roles={['admin']}><AuditLogsPage /></RequireRole>} />

        <Route path="*" element={<NotFound />} />
      </Route>
      {/* Slip gaji: halaman print tanpa layout */}
      <Route
        path="/payslips/:id"
        element={
          <RequireAuth>
            <div className="min-h-screen bg-ink-50 px-4 py-6 sm:px-6">
              <PayslipDetailPage />
            </div>
          </RequireAuth>
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            style: { borderRadius: '14px', fontFamily: 'inherit', fontSize: '13px' },
          }}
          richColors
        />
      </AuthProvider>
    </BrowserRouter>
  );
}
