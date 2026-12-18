import { useEffect, useState } from 'react';
import {
  CalendarCheck,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from './api/client.ts';
import { DashboardView, type ActiveTab } from './components/DashboardView.tsx';
import { KesejahteraanView } from './components/KesejahteraanView.tsx';
import { LaporanView } from './components/LaporanView.tsx';
import { LoginView } from './components/LoginView.tsx';
import { PetugasView } from './components/PetugasView.tsx';
import { PresensiView } from './components/PresensiView.tsx';
import { SlipUkhroView } from './components/SlipUkhroView.tsx';
import type { AuthUser, Petugas } from './types.ts';

interface AuthStatusResponse {
  needsSetup: boolean;
  hasEnvPasscode: boolean;
  defaultAdminUsername: string;
}

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    apiFetch<AuthStatusResponse>('/api/auth/status')
      .then((status) => setAuthStatus(status))
      .catch(() =>
        setAuthStatus({
          needsSetup: false,
          hasEnvPasscode: false,
          defaultAdminUsername: 'admin',
        }),
      );
  }, []);

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    setActiveTab('dashboard');
    apiFetch<AuthStatusResponse>('/api/auth/status')
      .then((status) => setAuthStatus(status))
      .catch(() => undefined);
  }

  function handleProfileUpdated(updated: Petugas) {
    setUser((prev) =>
      prev
        ? {
            ...prev,
            nama: updated.nama,
            username: updated.username,
            petugas: updated,
          }
        : prev,
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm text-slate-600">Memuat SIKKU-AMBS...</div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        needsSetup={authStatus.needsSetup}
        defaultAdminUsername={authStatus.defaultAdminUsername}
        onAuthenticated={(loggedInUser) => {
          setUser(loggedInUser);
          setActiveTab('dashboard');
        }}
      />
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof LayoutDashboard;
    visible: boolean;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      visible: true,
    },
    {
      id: 'petugas',
      label:
        user.role === 'Administrator'
          ? 'Kelola Petugas'
          : user.role === 'Viewer'
            ? 'Data Petugas'
            : 'Biodata Saya',
      icon: Users,
      visible: true,
    },
    {
      id: 'presensi',
      label: user.role === 'Petugas' ? 'Presensi Mandiri' : 'Presensi Kegiatan',
      icon: CalendarCheck,
      visible: true,
    },
    {
      id: 'laporan',
      label: 'Laporan Kegiatan',
      icon: FileSpreadsheet,
      visible: true,
    },
    {
      id: 'kesejahteraan',
      label: 'Kelola Kesejahteraan',
      icon: Wallet,
      visible: user.role !== 'Petugas',
    },
    {
      id: 'slip',
      label: 'Slip Ukhro',
      icon: Receipt,
      visible: true,
    },
  ];

  const currentNav = navItems.find((n) => n.id === activeTab) ?? navItems[0];

  const SidebarContent = () => (
    <div className="flex flex-col h-full bg-slate-900 text-slate-200">
      <div className="p-5 border-b border-slate-800 flex items-center gap-3">
        <img
          src="/src/assets/images/al_amaanah_emblem_1797561660033.jpg"
          alt="Lambang Pondok Pesantren Al Amaanah"
          referrerPolicy="no-referrer"
          className="w-10 h-10 rounded-lg bg-white p-0.5 object-contain shrink-0"
        />
        <div className="min-w-0">
          <div className="font-display font-bold text-base text-white tracking-tight truncate">
            SIKKU-AMBS
          </div>
          <div className="text-[11px] text-slate-400 truncate">
            PP. Al Amaanah
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems
          .filter((item) => item.visible)
          .map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
      </nav>

      <div className="p-4 border-t border-slate-800 space-y-3">
        <div className="text-xs">
          <div className="font-semibold text-white truncate">{user.nama}</div>
          <div className="text-slate-400 mt-0.5 truncate">
            {user.role} · <span className="font-mono">{user.username}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 border-r border-slate-200 no-print">
        <div className="sticky top-0 h-screen">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 text-slate-300 hover:text-white"
              aria-label="Tutup menu"
            >
              <X className="w-5 h-5" />
            </button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3.5 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>SIKKU-AMBS</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
            <span className="hidden sm:inline font-medium text-slate-800">{user.nama}</span>
            <span className="hidden sm:inline text-slate-300">·</span>
            <span className="font-medium text-emerald-700">{user.role}</span>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-[1400px] w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView user={user} onNavigate={(tab) => setActiveTab(tab)} />
          )}
          {activeTab === 'petugas' && (
            <PetugasView user={user} onProfileUpdated={handleProfileUpdated} />
          )}
          {activeTab === 'presensi' && <PresensiView user={user} />}
          {activeTab === 'laporan' && <LaporanView user={user} />}
          {activeTab === 'kesejahteraan' && user.role !== 'Petugas' && (
            <KesejahteraanView user={user} />
          )}
          {activeTab === 'slip' && <SlipUkhroView user={user} />}
        </main>
      </div>
    </div>
  );
}
