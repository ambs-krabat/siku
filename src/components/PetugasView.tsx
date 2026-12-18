import { useEffect, useState, type FormEvent } from 'react';
import {
  Edit2,
  KeyRound,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type { AuthUser, Petugas, UserRole } from '../types.ts';
import { formatTanggalID } from '../utils/welfare.ts';

interface PetugasViewProps {
  user: AuthUser;
  onProfileUpdated: (updated: Petugas) => void;
}

const DAPUKAN_OPTIONS = [
  '',
  'Ketua',
  'Ketua Part',
  'Sekretaris Umum',
  'Sekretaris Part',
  'Sekretaris Magang',
  'Bendahara Umum',
  'Bendahara Part',
  'Bendahara Magang',
  'Kurikulum',
  'Sarpras',
  'Kesiswaan',
  'Kesiswian',
  'Pamong',
  'Guru Pondok',
  'Guru Daerah',
  'Guru Kelompok',
  'Magang',
  'MT Kurikulum',
  'MT Kesiswaan',
  'Administrator',
  'Viewer',
];

const HARIAN_OPTIONS = ['', 'Kebersihan 1', 'Kebersihan 2', 'Kebersihan Putri', 'Konsumsi', 'Nasi'];
const TIM_KUR_OPTIONS = ['', 'Wali Kelas', 'Asisten', 'Pemantau', 'Sekolah', 'Campuran'];
const TIM_KES_OPTIONS = ['', 'Tim'];

export function PetugasView({ user, onProfileUpdated }: PetugasViewProps) {
  const [list, setList] = useState<Petugas[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [aktifFilter, setAktifFilter] = useState<'ALL' | 'AKTIF' | 'NONAKTIF'>('ALL');

  // Admin modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Petugas | null>(null);
  const [bulkPwOpen, setBulkPwOpen] = useState(false);
  const [bulkPassword, setBulkPassword] = useState('');
  const [bulkTarget, setBulkTarget] = useState<'unset' | 'all_staff'>('unset');

  // Form fields (used both for Admin modal & Petugas self-edit)
  const [formNo, setFormNo] = useState(0);
  const [formNama, setFormNama] = useState('');
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState<UserRole>('Petugas');
  const [formVia, setFormVia] = useState<'TF' | 'Cash'>('TF');
  const [formJk, setFormJk] = useState<'L' | 'P'>('L');
  const [formMasuk, setFormMasuk] = useState('2026-01-01');
  const [formStatus, setFormStatus] = useState<Petugas['status']>('Struktural');
  const [formDapukan, setFormDapukan] = useState('');
  const [formHarian, setFormHarian] = useState('');
  const [formTimKur, setFormTimKur] = useState('');
  const [formTimKes, setFormTimKes] = useState('');
  const [formIstri, setFormIstri] = useState(0);
  const [formAnak, setFormAnak] = useState(0);
  const [formIkutPresensi, setFormIkutPresensi] = useState(true);
  const [formAktif, setFormAktif] = useState(true);
  const [saving, setSaving] = useState(false);

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const rows = await apiFetch<Petugas[]>('/api/petugas');
      setList(rows);
      if (user.role === 'Petugas' && rows[0]) {
        const me = rows[0];
        setFormNama(me.nama);
        setFormUsername(me.username);
        setFormPassword('');
        setFormVia(me.via);
        setFormJk(me.jk);
        setFormIstri(me.istri);
        setFormAnak(me.anak);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data petugas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [user.role]);

  function openCreateModal() {
    setEditing(null);
    const maxNo = list.reduce((m, r) => Math.max(m, r.no_urut), 0);
    setFormNo(maxNo + 1);
    setFormNama('');
    setFormUsername('');
    setFormPassword('');
    setFormRole('Petugas');
    setFormVia('TF');
    setFormJk('L');
    setFormMasuk(new Date().toISOString().slice(0, 10));
    setFormStatus('Struktural');
    setFormDapukan('Pamong');
    setFormHarian('');
    setFormTimKur('');
    setFormTimKes('');
    setFormIstri(0);
    setFormAnak(0);
    setFormIkutPresensi(true);
    setFormAktif(true);
    setModalOpen(true);
  }

  function openEditModal(p: Petugas) {
    setEditing(p);
    setFormNo(p.no_urut);
    setFormNama(p.nama);
    setFormUsername(p.username);
    setFormPassword('');
    setFormRole(p.role);
    setFormVia(p.via);
    setFormJk(p.jk);
    setFormMasuk(p.masuk);
    setFormStatus(p.status);
    setFormDapukan(p.dapukan);
    setFormHarian(p.harian);
    setFormTimKur(p.tim_kurikulum);
    setFormTimKes(p.tim_kesiswaan);
    setFormIstri(p.istri);
    setFormAnak(p.anak);
    setFormIkutPresensi(p.ikut_presensi);
    setFormAktif(p.aktif);
    setModalOpen(true);
  }

  async function handleAdminSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        no_urut: formNo,
        nama: formNama.trim(),
        username: formUsername.trim(),
        role: formRole,
        via: formVia,
        jk: formJk,
        masuk: formMasuk,
        status: formStatus,
        dapukan: formDapukan,
        harian: formHarian,
        tim_kurikulum: formTimKur,
        tim_kesiswaan: formTimKes,
        istri: formIstri,
        anak: formAnak,
        ikut_presensi: formIkutPresensi,
        aktif: formAktif,
      };
      if (formPassword) {
        payload.password = formPassword;
      }

      if (editing) {
        const updated = await apiFetch<Petugas>(`/api/petugas/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        if (updated.id === user.id) {
          onProfileUpdated(updated);
        }
        setNotice(`Data ${updated.nama} berhasil diperbarui.`);
      } else {
        const created = await apiFetch<Petugas>('/api/petugas', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        setNotice(`Akun ${created.nama} berhasil ditambahkan.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan data.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(p: Petugas) {
    setError('');
    setNotice('');
    try {
      await apiFetch(`/api/petugas/${p.id}`, { method: 'DELETE' });
      setNotice(`Data ${p.nama} dihapus.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus data.');
    }
  }

  async function handleToggleAktif(p: Petugas) {
    setError('');
    setNotice('');
    try {
      const updated = await apiFetch<Petugas>(`/api/petugas/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({ aktif: !p.aktif }),
      });
      setNotice(
        `${updated.nama} kini berstatus ${updated.aktif ? 'Aktif' : 'Tidak Aktif'}.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status keaktifan.');
    }
  }

  async function handleBulkPassword(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ updated: number }>('/api/petugas/bulk-password', {
        method: 'POST',
        body: JSON.stringify({ password: bulkPassword, target: bulkTarget }),
      });
      setNotice(`Password berhasil diatur untuk ${res.updated} akun Petugas & Viewer.`);
      setBulkPassword('');
      setBulkPwOpen(false);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengatur password massal.');
    } finally {
      setSaving(false);
    }
  }

  async function handlePetugasSelfSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiFetch<Petugas>('/api/petugas/me', {
        method: 'PUT',
        body: JSON.stringify({
          nama: formNama.trim(),
          username: formUsername.trim(),
          via: formVia,
          jk: formJk,
          istri: formIstri,
          anak: formAnak,
          password: formPassword || undefined,
        }),
      });
      onProfileUpdated(updated);
      setFormPassword('');
      setNotice('Biodata diri dan kredensial akun Anda berhasil diperbarui.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui biodata.');
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  // PETUGAS SELF-EDIT VIEW
  if (user.role === 'Petugas') {
    const me = list[0];
    return (
      <div className="max-w-3xl space-y-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="pb-4 border-b border-slate-100">
            <h2 className="text-lg font-bold text-slate-900">Biodata Petugas & Akun</h2>
            <p className="text-xs text-slate-500 mt-1">
              Anda dapat memperbarui biodata pribadi, data keluarga, serta username dan password sendiri.
            </p>
          </div>

          {error && (
            <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}
          {notice && (
            <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
              {notice}
            </div>
          )}

          {me && (
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-4 pb-5 border-b border-slate-100 text-xs">
              <div>
                <span className="text-slate-500">Status</span>
                <div className="font-semibold text-slate-900 mt-0.5">{me.status}</div>
              </div>
              <div>
                <span className="text-slate-500">Dapukan</span>
                <div className="font-semibold text-slate-900 mt-0.5">{me.dapukan || '-'}</div>
              </div>
              <div>
                <span className="text-slate-500">Tim Kurikulum / Kesiswaan</span>
                <div className="font-semibold text-slate-900 mt-0.5">
                  {[me.tim_kurikulum, me.tim_kesiswaan].filter(Boolean).join(' · ') || '-'}
                </div>
              </div>
              <div>
                <span className="text-slate-500">Tanggal Masuk</span>
                <div className="font-semibold text-slate-900 mt-0.5 font-mono tabular-nums">
                  {formatTanggalID(me.masuk)}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handlePetugasSelfSave} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Username Login</label>
                <input
                  type="text"
                  required
                  value={formUsername}
                  onChange={(e) => setFormUsername(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jenis Kelamin</label>
                <select
                  value={formJk}
                  onChange={(e) => setFormJk(e.target.value as 'L' | 'P')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="L">L (Laki-laki)</option>
                  <option value="P">P (Perempuan)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jalur Penerimaan (VIA)</label>
                <select
                  value={formVia}
                  onChange={(e) => setFormVia(e.target.value as 'TF' | 'Cash')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
                >
                  <option value="TF">TF (Transfer)</option>
                  <option value="Cash">Cash (Tunai)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jumlah Istri</label>
                <input
                  type="number"
                  min={0}
                  max={4}
                  value={formIstri}
                  onChange={(e) => setFormIstri(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Jumlah Anak</label>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={formAnak}
                  onChange={(e) => setFormAnak(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Password Baru (Kosongkan jika tidak ingin mengganti)
              </label>
              <input
                type="password"
                value={formPassword}
                onChange={(e) => setFormPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
              >
                {saving ? 'Menyimpan...' : 'Simpan Perubahan Biodata'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  // ADMINISTRATOR & VIEWER DIRECTORY
  const isAdmin = user.role === 'Administrator';
  const filtered = list.filter((item) => {
    const matchesRole = roleFilter === 'ALL' || item.role === roleFilter;
    const matchesAktif =
      aktifFilter === 'ALL' ||
      (aktifFilter === 'AKTIF' ? item.aktif : !item.aktif);
    const q = search.trim().toLowerCase();
    const matchesQuery =
      !q ||
      item.nama.toLowerCase().includes(q) ||
      item.username.toLowerCase().includes(q) ||
      item.dapukan.toLowerCase().includes(q) ||
      item.harian.toLowerCase().includes(q) ||
      item.tim_kurikulum.toLowerCase().includes(q);
    return matchesRole && matchesAktif && matchesQuery;
  });

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Kelola Petugas & Akun Pengguna
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Administrator dapat mengubah seluruh biodata petugas, status, dapukan, serta username dan password.'
                : 'Mode Viewer: menampilkan seluruh data petugas dan akun pengguna (hanya baca).'}
            </p>
          </div>
          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setBulkPwOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Atur Password Massal</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tambah Petugas / Akun</span>
              </button>
            </div>
          )}
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}
        {notice && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {notice}
          </div>
        )}

        {/* Filter bar */}
        <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, dapukan..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'AKTIF', 'NONAKTIF'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAktifFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    aktifFilter === st
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {st === 'ALL' ? 'Semua Status' : st === 'AKTIF' ? 'Aktif' : 'Tidak Aktif'}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['ALL', 'Petugas', 'Viewer', 'Administrator'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    roleFilter === r
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r === 'ALL' ? 'Semua Role' : r}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Data table matching PDF Columns */}
        <div className="mt-5 overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <th className="py-2.5 px-3 whitespace-nowrap">NO</th>
                <th className="py-2.5 px-3 whitespace-nowrap">NAMA</th>
                <th className="py-2.5 px-3 whitespace-nowrap">KEAKTIFAN</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ROLE / USERNAME</th>
                <th className="py-2.5 px-3 whitespace-nowrap">VIA</th>
                <th className="py-2.5 px-3 whitespace-nowrap">JK</th>
                <th className="py-2.5 px-3 whitespace-nowrap">MASUK</th>
                <th className="py-2.5 px-3 whitespace-nowrap">STATUS</th>
                <th className="py-2.5 px-3 whitespace-nowrap">DAPUKAN</th>
                <th className="py-2.5 px-3 whitespace-nowrap">HARIAN</th>
                <th className="py-2.5 px-3 whitespace-nowrap">TIM KURIKULUM</th>
                <th className="py-2.5 px-3 whitespace-nowrap">TIM KESISWAAN</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ISTRI</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ANAK</th>
                {isAdmin && <th className="py-2.5 px-3 text-right whitespace-nowrap">AKSI</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((p) => (
                <tr
                  key={p.id}
                  className={`hover:bg-slate-50/80 transition-colors ${!p.aktif ? 'bg-slate-50/70 opacity-75' : ''}`}
                >
                  <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                    {p.no_urut || '-'}
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                    {p.nama}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {isAdmin && p.id !== user.id ? (
                      <button
                        type="button"
                        onClick={() => handleToggleAktif(p)}
                        title="Klik untuk ubah status aktif/tidak aktif"
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded border transition-colors whitespace-nowrap ${
                          p.aktif
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                            : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                        }`}
                      >
                        {p.aktif ? 'Aktif' : 'Tidak Aktif'}
                      </button>
                    ) : (
                      <span
                        className={`text-[11px] font-semibold ${
                          p.aktif ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {p.aktif ? 'Aktif' : 'Tidak Aktif'}
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <div className="font-mono text-slate-800">{p.username}</div>
                    <div className="text-[11px] text-slate-500">
                      {p.role} · {p.has_password ? 'Password Aktif' : 'Belum ada password'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.via}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.jk}</td>
                  <td className="py-2.5 px-3 font-mono tabular-nums whitespace-nowrap text-slate-600">
                    {formatTanggalID(p.masuk)}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.status}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.dapukan || '-'}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.harian || '-'}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.tim_kurikulum || '-'}</td>
                  <td className="py-2.5 px-3 whitespace-nowrap">{p.tim_kesiswaan || '-'}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.istri}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{p.anak}</td>
                  {isAdmin && (
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded"
                          title="Edit data & akun"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        {p.id !== user.id && (
                          <button
                            type="button"
                            onClick={() => handleDelete(p)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded"
                            title="Hapus akun"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={isAdmin ? 15 : 14} className="py-8 text-center text-slate-500">
                    Tidak ada data yang cocok dengan pencarian.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl p-6 my-8">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {editing ? `Edit Data: ${editing.nama}` : 'Tambah Petugas / Pengguna Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAdminSave} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">No Urut</label>
                  <input
                    type="number"
                    min={0}
                    value={formNo}
                    onChange={(e) => setFormNo(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={formNama}
                    onChange={(e) => setFormNama(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Role Hak Akses</label>
                  <select
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Petugas">Petugas</option>
                    <option value="Viewer">Viewer</option>
                    <option value="Administrator">Administrator</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    value={formUsername}
                    onChange={(e) => setFormUsername(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {editing ? 'Password Baru (Opsional)' : 'Password'}
                  </label>
                  <input
                    type="password"
                    required={!editing}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder={editing ? 'Kosongkan jika tetap' : 'Min 6 karakter'}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">VIA</label>
                  <select
                    value={formVia}
                    onChange={(e) => setFormVia(e.target.value as 'TF' | 'Cash')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="TF">TF</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">JK</label>
                  <select
                    value={formJk}
                    onChange={(e) => setFormJk(e.target.value as 'L' | 'P')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="L">L</option>
                    <option value="P">P</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tanggal Masuk</label>
                  <input
                    type="date"
                    value={formMasuk}
                    onChange={(e) => setFormMasuk(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as Petugas['status'])}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Struktural">Struktural</option>
                    <option value="Fungsional">Fungsional</option>
                    <option value="Nothing">Nothing</option>
                    <option value="Harian">Harian</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Dapukan</label>
                  <select
                    value={formDapukan}
                    onChange={(e) => setFormDapukan(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {DAPUKAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt || '-- Tidak ada --'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Harian</label>
                  <select
                    value={formHarian}
                    onChange={(e) => setFormHarian(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {HARIAN_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt || '-- Tidak ada --'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tim Kurikulum</label>
                  <select
                    value={formTimKur}
                    onChange={(e) => setFormTimKur(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {TIM_KUR_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt || '-- Tidak ada --'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tim Kesiswaan</label>
                  <select
                    value={formTimKes}
                    onChange={(e) => setFormTimKes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {TIM_KES_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt || '-- Tidak ada --'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jumlah Istri</label>
                  <input
                    type="number"
                    min={0}
                    max={4}
                    value={formIstri}
                    onChange={(e) => setFormIstri(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Jumlah Anak</label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={formAnak}
                    onChange={(e) => setFormAnak(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Keaktifan</label>
                  <select
                    value={formAktif ? 'aktif' : 'nonaktif'}
                    onChange={(e) => setFormAktif(e.target.value === 'aktif')}
                    disabled={editing?.id === user.id}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Tidak Aktif</option>
                  </select>
                </div>
                <label className="inline-flex items-center gap-2 pt-5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formIkutPresensi}
                    onChange={(e) => setFormIkutPresensi(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                  />
                  <span>Ikut Presensi</span>
                </label>
              </div>

              <div className="pt-4 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Data'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Password Modal */}
      {bulkPwOpen && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">Atur Password Massal</h3>
              <button
                type="button"
                onClick={() => setBulkPwOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleBulkPassword} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Target Akun</label>
                <select
                  value={bulkTarget}
                  onChange={(e) => setBulkTarget(e.target.value as 'unset' | 'all_staff')}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="unset">Hanya akun Petugas/Viewer yang belum punya password</option>
                  <option value="all_staff">Semua akun Petugas & Viewer</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Password Baru</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={bulkPassword}
                  onChange={(e) => setBulkPassword(e.target.value)}
                  placeholder="Minimal 6 karakter"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setBulkPwOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>{saving ? 'Memproses...' : 'Terapkan Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
