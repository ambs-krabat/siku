import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from 'lucide-react';
import { apiFetch, setAuthToken } from '../api/client.ts';
import type { AuthUser } from '../types.ts';

interface LoginViewProps {
  needsSetup: boolean;
  defaultAdminUsername: string;
  onAuthenticated: (user: AuthUser) => void;
}

export function LoginView({
  needsSetup,
  defaultAdminUsername,
  onAuthenticated,
}: LoginViewProps) {
  const [username, setUsername] = useState(needsSetup ? defaultAdminUsername : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [staffInitialPassword, setStaffInitialPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (needsSetup) {
      if (password !== confirmPassword) {
        setError('Konfirmasi password Administrator tidak cocok.');
        return;
      }
      if (password.length < 6) {
        setError('Password Administrator minimal 6 karakter.');
        return;
      }
      if (staffInitialPassword && staffInitialPassword.length < 6) {
        setError('Password awal Petugas & Viewer minimal 6 karakter jika diisi.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = needsSetup ? '/api/auth/bootstrap' : '/api/auth/login';
      const payload = needsSetup
        ? {
            username: username.trim(),
            password,
            staffInitialPassword: staffInitialPassword || undefined,
          }
        : { username: username.trim(), password };

      const res = await apiFetch<{ token: string; user: AuthUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left institutional panel */}
      <div className="lg:w-5/12 bg-slate-900 text-white p-8 lg:p-12 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-4">
            <img
              src="/src/assets/images/al_amaanah_emblem_1797561660033.jpg"
              alt="Lambang Pondok Pesantren Al Amaanah"
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-lg bg-white p-1 object-contain shrink-0"
            />
            <div>
              <h1 className="text-xl font-bold tracking-tight text-white">
                SIKKU-AMBS
              </h1>
              <p className="text-sm text-slate-300">
                Pondok Pesantren Al Amaanah
              </p>
            </div>
          </div>

          <div className="mt-10 max-w-md">
            <h2 className="text-2xl lg:text-3xl font-bold leading-tight text-balance">
              Sistem Informasi Kegiatan dan Kesejahteraan Ukhro
            </h2>
            <p className="mt-3 text-sm text-slate-300 leading-relaxed">
              Platform terpadu untuk pengelolaan biodata pembina, presensi
              kegiatan bidang Kesiswaan dan Kurikulum, rekap laporan harian dan
              bulanan, serta perhitungan rumus kesejahteraan dan Slip Ukhro.
            </p>
          </div>
        </div>

        <div className="mt-10 border-t border-slate-800 pt-6 space-y-4">
          <p className="text-xs font-semibold text-emerald-400 tracking-wide">
            Hak Akses Pengguna
          </p>
          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <div>
              <span className="font-semibold text-white">Administrator</span>
              <span> — </span>
              <span>
                Akses penuh modul presensi, laporan, rumus kesejahteraan, daftar
                kegiatan, dan biodata petugas termasuk username & password.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">Viewer</span>
              <span> — </span>
              <span>
                Melihat seluruh modul secara transparan dengan akses penuh pada
                bagian modul presensi kegiatan.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">Petugas</span>
              <span> — </span>
              <span>
                Pengisian presensi mandiri, melihat laporan kegiatan pribadi,
                melihat Slip Ukhro pribadi, dan memperbarui biodata diri.
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Right auth form */}
      <div className="flex-1 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">
              {needsSetup ? 'Aktivasi Awal Administrator' : 'Masuk ke SIKKU-AMBS'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {needsSetup
                ? 'Tetapkan akun Administrator pertama sebelum menggunakan sistem.'
                : 'Masukkan username dan password akun Anda untuk melanjutkan.'}
            </p>
          </div>

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-username"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-username"
                  type="text"
                  required
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="contoh: admin atau abdul.azis"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                {needsSetup ? 'Password Administrator' : 'Password'}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan password"
                  className="w-full pl-9 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                  aria-label="Tampilkan atau sembunyikan password"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <>
                <div>
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-sm font-medium text-slate-700 mb-1.5"
                  >
                    Konfirmasi Password Administrator
                  </label>
                  <div className="relative">
                    <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="login-confirm-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password Administrator"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  <label
                    htmlFor="staff-init-password"
                    className="block text-sm font-medium text-slate-700 mb-1"
                  >
                    Password Awal Akun Petugas & Viewer (Opsional)
                  </label>
                  <p className="text-xs text-slate-500 mb-2">
                    Jika diisi, seluruh 38 akun Petugas & Viewer (misal{' '}
                    <span className="font-mono text-slate-700">viewer</span>,{' '}
                    <span className="font-mono text-slate-700">abdul.azis</span>)
                    langsung aktif dengan password ini. Dapat diubah kapan saja di
                    Kelola Petugas.
                  </p>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="staff-init-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={staffInitialPassword}
                      onChange={(e) => setStaffInitialPassword(e.target.value)}
                      placeholder="Minimal 6 karakter (opsional)"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600"
                    />
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              {loading
                ? 'Memproses...'
                : needsSetup
                  ? 'Aktifkan & Masuk sebagai Administrator'
                  : 'Masuk'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
