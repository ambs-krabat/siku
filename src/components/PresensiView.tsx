import { useEffect, useState, type FormEvent } from 'react';
import { Check, Edit2, Plus, Save, Settings2, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type {
  AuthUser,
  BidangKegiatan,
  KategoriKegiatan,
  Kegiatan,
  Petugas,
  PresensiRecord,
  PresensiStatus,
} from '../types.ts';

interface PresensiViewProps {
  user: AuthUser;
}

interface DraftEntry {
  status?: PresensiStatus;
  keterangan: string;
}

export function PresensiView({ user }: PresensiViewProps) {
  const isPetugas = user.role === 'Petugas';
  const isAdmin = user.role === 'Administrator';

  const [mode, setMode] = useState<'kolektif' | 'per-kegiatan'>('kolektif');
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10));
  const [petugasList, setPetugasList] = useState<Petugas[]>([]);
  const [kegiatanList, setKegiatanList] = useState<Kegiatan[]>([]);
  const [allKegiatan, setAllKegiatan] = useState<Kegiatan[]>([]);
  const [selectedPetugasId, setSelectedPetugasId] = useState<number>(user.id);
  const [selectedKegiatanId, setSelectedKegiatanId] = useState<number>(0);

  const [existingRecords, setExistingRecords] = useState<PresensiRecord[]>([]);
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Admin: Kelola Daftar Kegiatan Modal
  const [kegModalOpen, setKegModalOpen] = useState(false);
  const [kegEdit, setKegEdit] = useState<Kegiatan | null>(null);
  const [kegBidang, setKegBidang] = useState<BidangKegiatan>('Kesiswaan');
  const [kegKategori, setKegKategori] = useState<KategoriKegiatan>('Pokok');
  const [kegNama, setKegNama] = useState('');
  const [kegUrutan, setKegUrutan] = useState(1);
  const [kegAktif, setKegAktif] = useState(true);
  const [kegModalFilter, setKegModalFilter] = useState<'ALL' | 'AKTIF' | 'NONAKTIF'>('ALL');

  async function loadInitial() {
    setLoading(true);
    setError('');
    try {
      const [pRows, kRows] = await Promise.all([
        apiFetch<Petugas[]>('/api/petugas'),
        apiFetch<Kegiatan[]>('/api/kegiatan'),
      ]);
      const activePetugas = pRows.filter((p) => p.role === 'Petugas' && p.ikut_presensi && p.aktif);
      const activeKegiatan = kRows.filter((k) => k.aktif);
      setPetugasList(activePetugas);
      setAllKegiatan(kRows);
      setKegiatanList(activeKegiatan);

      if (isPetugas) {
        setSelectedPetugasId(user.id);
      } else if (activePetugas.length > 0 && !activePetugas.some((p) => p.id === selectedPetugasId)) {
        setSelectedPetugasId(activePetugas[0].id);
      }
      if (activeKegiatan.length > 0 && !activeKegiatan.some((k) => k.id === selectedKegiatanId)) {
        setSelectedKegiatanId(activeKegiatan[0].id);
      } else if (activeKegiatan.length === 0) {
        setSelectedKegiatanId(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat referensi presensi.');
    } finally {
      setLoading(false);
    }
  }

  async function loadPresensiForSelection() {
    if (!tanggal) return;
    try {
      const params = new URLSearchParams({ tanggal });
      if (mode === 'kolektif' && selectedPetugasId) {
        params.set('petugas_id', String(selectedPetugasId));
      } else if (mode === 'per-kegiatan' && selectedKegiatanId) {
        params.set('kegiatan_id', String(selectedKegiatanId));
      }
      const rows = await apiFetch<PresensiRecord[]>(`/api/presensi?${params.toString()}`);
      setExistingRecords(rows);

      // For Admin/Viewer: prefill drafts with existing saved values so they appear & can be modified
      // For Petugas: keep drafts empty (already-saved rows will be hidden from view)
      const nextDrafts: Record<string, DraftEntry> = {};
      if (!isPetugas) {
        for (const r of rows) {
          const key = `${r.petugas_id}:${r.kegiatan_id}`;
          nextDrafts[key] = {
            status: r.status,
            keterangan: r.keterangan || '',
          };
        }
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat presensi.');
    }
  }

  useEffect(() => {
    void loadInitial();
  }, [user.id, user.role]);

  useEffect(() => {
    if (!loading) {
      void loadPresensiForSelection();
    }
  }, [tanggal, mode, selectedPetugasId, selectedKegiatanId, loading]);

  function getDraftKey(petugasId: number, kegiatanId: number): string {
    return `${petugasId}:${kegiatanId}`;
  }

  function setEntryStatus(petugasId: number, kegiatanId: number, status: PresensiStatus) {
    const key = getDraftKey(petugasId, kegiatanId);
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        status,
        keterangan: prev[key]?.keterangan ?? '',
      },
    }));
  }

  function setEntryKeterangan(petugasId: number, kegiatanId: number, keterangan: string) {
    const key = getDraftKey(petugasId, kegiatanId);
    setDrafts((prev) => ({
      ...prev,
      [key]: {
        status: prev[key]?.status,
        keterangan,
      },
    }));
  }

  async function handleSavePresensi() {
    setError('');
    setNotice('');
    const entries: Array<{
      petugas_id: number;
      kegiatan_id: number;
      tanggal: string;
      status: PresensiStatus;
      keterangan: string;
    }> = [];

    for (const [key, val] of Object.entries(drafts)) {
      if (!val.status) continue;
      const [pStr, kStr] = key.split(':');
      const pId = Number(pStr);
      const kId = Number(kStr);
      // If Petugas, only submit newly selected items not already saved
      if (isPetugas && existingRecords.some((r) => r.petugas_id === pId && r.kegiatan_id === kId)) {
        continue;
      }
      entries.push({
        petugas_id: pId,
        kegiatan_id: kId,
        tanggal,
        status: val.status,
        keterangan: val.keterangan.trim(),
      });
    }

    if (entries.length === 0) {
      setError('Pilih minimal satu status presensi (Sudah / Absen / Izin) sebelum menyimpan.');
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{ saved: number }>('/api/presensi', {
        method: 'POST',
        body: JSON.stringify({ entries }),
      });
      setNotice(
        isPetugas
          ? `${res.saved} presensi berhasil disimpan. Kegiatan yang sudah tersimpan pada tanggal ini tidak lagi ditampilkan.`
          : `${res.saved} catatan presensi berhasil disimpan.`,
      );
      await loadPresensiForSelection();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan presensi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveKegiatan(e: FormEvent) {
    e.preventDefault();
    setError('');
    try {
      if (kegEdit) {
        await apiFetch(`/api/kegiatan/${kegEdit.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            bidang: kegBidang,
            kategori: kegKategori,
            nama: kegNama.trim(),
            urutan: kegUrutan,
            aktif: kegAktif,
          }),
        });
      } else {
        await apiFetch('/api/kegiatan', {
          method: 'POST',
          body: JSON.stringify({
            bidang: kegBidang,
            kategori: kegKategori,
            nama: kegNama.trim(),
            urutan: kegUrutan,
            aktif: kegAktif,
          }),
        });
      }
      setKegEdit(null);
      setKegNama('');
      setKegAktif(true);
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kegiatan.');
    }
  }

  async function handleToggleKegiatanAktif(k: Kegiatan) {
    setError('');
    try {
      await apiFetch(`/api/kegiatan/${k.id}`, {
        method: 'PUT',
        body: JSON.stringify({ aktif: !k.aktif }),
      });
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengubah status keaktifan kegiatan.');
    }
  }

  async function handleDeleteKegiatan(id: number) {
    try {
      await apiFetch(`/api/kegiatan/${id}`, { method: 'DELETE' });
      await loadInitial();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus kegiatan.');
    }
  }

  if (loading) {
    return <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  const existingSet = new Set(existingRecords.map((r) => `${r.petugas_id}:${r.kegiatan_id}`));

  const kesiswaanItems = kegiatanList.filter((k) => {
    if (k.bidang !== 'Kesiswaan') return false;
    if (isPetugas && existingSet.has(`${user.id}:${k.id}`)) return false;
    return true;
  });

  const kurikulumItems = kegiatanList.filter((k) => {
    if (k.bidang !== 'Kurikulum') return false;
    if (isPetugas && existingSet.has(`${user.id}:${k.id}`)) return false;
    return true;
  });

  const renderActivityCard = (k: Kegiatan, idx: number, petugasId: number) => {
    const key = getDraftKey(petugasId, k.id);
    const draft = drafts[key] ?? { status: undefined, keterangan: '' };
    const savedRec = existingRecords.find((r) => r.petugas_id === petugasId && r.kegiatan_id === k.id);

    return (
      <div key={k.id} className="p-4 border border-slate-200 rounded-xl bg-white space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              {idx + 1}. {k.nama}
            </div>
            <div className="text-xs text-slate-500 mt-0.5">
              Kegiatan {k.kategori}
              {savedRec && !isPetugas && (
                <>
                  <span> · </span>
                  <span className="font-medium text-emerald-700">
                    Tersimpan sebelumnya: {savedRec.status}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {(['Sudah', 'Absen', 'Izin'] as PresensiStatus[]).map((st) => {
              const active = draft.status === st;
              const activeStyles =
                st === 'Sudah'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : st === 'Izin'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-red-600 text-white border-red-600';
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setEntryStatus(petugasId, k.id, st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    active
                      ? activeStyles
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              );
            })}
          </div>
        </div>

        <input
          type="text"
          value={draft.keterangan}
          onChange={(e) => setEntryKeterangan(petugasId, k.id, e.target.value)}
          placeholder="Catatan / keterangan (opsional)..."
          className="w-full px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:ring-2 focus:ring-emerald-600"
        />
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Presensi Kegiatan Pembina
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isPetugas
                ? 'Isi presensi mandiri per tanggal. Data yang sudah disimpan otomatis terkunci dan tidak muncul lagi pada tanggal tersebut.'
                : 'Catat pelaksanaan kegiatan Kesiswaan & Kurikulum. Data tersimpan tetap tampil untuk pembaruan.'}
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {!isPetugas && (
              <div>
                <div className="text-[11px] font-medium text-slate-500 mb-1">Mode Input</div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setMode('kolektif')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'kolektif'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Kolektif (Per-Petugas)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('per-kegiatan')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      mode === 'per-kegiatan'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Per-Kegiatan
                  </button>
                </div>
              </div>
            )}

            {mode === 'kolektif' ? (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Pilih Petugas
                </label>
                {isPetugas ? (
                  <div className="px-3 py-2 text-sm font-medium bg-slate-100 border border-slate-200 rounded-lg text-slate-800 whitespace-nowrap">
                    {user.nama} ({user.petugas?.dapukan || 'Petugas'})
                  </div>
                ) : (
                  <select
                    value={selectedPetugasId}
                    onChange={(e) => setSelectedPetugasId(Number(e.target.value))}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[220px]"
                  >
                    {petugasList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nama} ({p.dapukan || p.status})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Pilih Kegiatan
                </label>
                <select
                  value={selectedKegiatanId}
                  onChange={(e) => setSelectedKegiatanId(Number(e.target.value))}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[250px]"
                >
                  {kegiatanList.map((k) => (
                    <option key={k.id} value={k.id}>
                      [{k.bidang}] {k.nama}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-500 mb-1">
                Tanggal Kegiatan
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
              />
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setKegModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Kelola Kegiatan</span>
              </button>
            )}
          </div>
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
      </div>

      {/* Mode: Kolektif (Side-by-side Kesiswaan & Kurikulum matching Page 2 screenshot) */}
      {mode === 'kolektif' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* A. Bidang Kesiswaan */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">A. Bidang Kesiswaan</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {kesiswaanItems.length} Kegiatan
                </span>
              </div>
              <div className="mt-4 space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {kesiswaanItems.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Semua kegiatan Kesiswaan pada tanggal ini sudah tersimpan.
                  </div>
                ) : (
                  kesiswaanItems.map((k, idx) => renderActivityCard(k, idx, selectedPetugasId))
                )}
              </div>
            </div>

            {/* B. Bidang Kurikulum */}
            <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">B. Bidang Kurikulum</h3>
                <span className="text-xs text-slate-500 tabular-nums">
                  {kurikulumItems.length} Kegiatan
                </span>
              </div>
              <div className="mt-4 space-y-3 max-h-[600px] overflow-y-auto pr-1">
                {kurikulumItems.length === 0 ? (
                  <div className="py-10 text-center text-xs text-slate-500">
                    Semua kegiatan Kurikulum pada tanggal ini sudah tersimpan.
                  </div>
                ) : (
                  kurikulumItems.map((k, idx) => renderActivityCard(k, idx, selectedPetugasId))
                )}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={handleSavePresensi}
              className="inline-flex items-center gap-2 px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Presensi'}</span>
            </button>
          </div>
        </div>
      ) : (
        /* Mode: Per-Kegiatan (Semua Petugas untuk 1 kegiatan) */
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Daftar Presensi Pembina —{' '}
                {kegiatanList.find((k) => k.id === selectedKegiatanId)?.nama ?? ''}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {petugasList.length} Pembina Aktif
              </p>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleSavePresensi}
              className="inline-flex items-center gap-2 px-5 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Semua'}</span>
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-2.5 px-3">NO</th>
                  <th className="py-2.5 px-3">NAMA PETUGAS</th>
                  <th className="py-2.5 px-3">DAPUKAN</th>
                  <th className="py-2.5 px-3">STATUS PRESENSI</th>
                  <th className="py-2.5 px-3">KETERANGAN</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {petugasList.map((p, idx) => {
                  const key = getDraftKey(p.id, selectedKegiatanId);
                  const draft = drafts[key] ?? { status: undefined, keterangan: '' };
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/60">
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">
                        {p.nama}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                        {p.dapukan || '-'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {(['Sudah', 'Absen', 'Izin'] as PresensiStatus[]).map((st) => {
                            const active = draft.status === st;
                            const activeStyles =
                              st === 'Sudah'
                                ? 'bg-emerald-700 text-white border-emerald-700'
                                : st === 'Izin'
                                  ? 'bg-amber-600 text-white border-amber-600'
                                  : 'bg-red-600 text-white border-red-600';
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setEntryStatus(p.id, selectedKegiatanId, st)}
                                className={`px-2.5 py-1 text-xs font-medium rounded border ${
                                  active
                                    ? activeStyles
                                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                                }`}
                              >
                                {st}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="text"
                          value={draft.keterangan}
                          onChange={(e) => setEntryKeterangan(p.id, selectedKegiatanId, e.target.value)}
                          placeholder="Catatan opsional..."
                          className="w-full min-w-[180px] px-2.5 py-1 text-xs border border-slate-200 rounded bg-slate-50 focus:bg-white"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Admin: Kelola Daftar Kegiatan Modal */}
      {kegModalOpen && isAdmin && (() => {
        const activeKegCount = allKegiatan.filter((k) => k.aktif).length;
        const inactiveKegCount = allKegiatan.length - activeKegCount;
        const filteredModalKegiatan = allKegiatan.filter((k) => {
          if (kegModalFilter === 'AKTIF') return k.aktif;
          if (kegModalFilter === 'NONAKTIF') return !k.aktif;
          return true;
        });

        return (
          <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-xl border border-slate-200 w-full max-w-4xl p-6 my-8">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900">Kelola Daftar Kegiatan</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Kegiatan berstatus Tidak Aktif tidak akan muncul pada form presensi maupun laporan aktif.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setKegModalOpen(false);
                    setKegEdit(null);
                    setKegNama('');
                    setKegAktif(true);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveKegiatan} className="mt-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Bidang</label>
                  <select
                    value={kegBidang}
                    onChange={(e) => setKegBidang(e.target.value as BidangKegiatan)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Kesiswaan">Kesiswaan</option>
                    <option value="Kurikulum">Kurikulum</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Kategori</label>
                  <select
                    value={kegKategori}
                    onChange={(e) => setKegKategori(e.target.value as KategoriKegiatan)}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="Pokok">Pokok</option>
                    <option value="Tambahan">Tambahan</option>
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nama Kegiatan</label>
                  <input
                    type="text"
                    required
                    value={kegNama}
                    onChange={(e) => setKegNama(e.target.value)}
                    placeholder="Nama kegiatan..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Urut</label>
                  <input
                    type="number"
                    min={1}
                    value={kegUrutan}
                    onChange={(e) => setKegUrutan(Number(e.target.value))}
                    className="w-full px-2 py-2 text-xs border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Keaktifan</label>
                  <select
                    value={kegAktif ? 'aktif' : 'nonaktif'}
                    onChange={(e) => setKegAktif(e.target.value === 'aktif')}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="nonaktif">Tidak Aktif</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{kegEdit ? 'Update' : 'Tambah'}</span>
                  </button>
                </div>
              </form>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  <button
                    type="button"
                    onClick={() => setKegModalFilter('ALL')}
                    className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                      kegModalFilter === 'ALL'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Semua ({allKegiatan.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKegModalFilter('AKTIF')}
                    className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                      kegModalFilter === 'AKTIF'
                        ? 'bg-white text-emerald-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Aktif ({activeKegCount})
                  </button>
                  <button
                    type="button"
                    onClick={() => setKegModalFilter('NONAKTIF')}
                    className={`px-3 py-1 rounded-md font-medium whitespace-nowrap transition-colors ${
                      kegModalFilter === 'NONAKTIF'
                        ? 'bg-white text-red-700 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Tidak Aktif ({inactiveKegCount})
                  </button>
                </div>
                {kegEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setKegEdit(null);
                      setKegNama('');
                      setKegAktif(true);
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900 underline"
                  >
                    Batal edit
                  </button>
                )}
              </div>

              <div className="mt-3 max-h-80 overflow-y-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold sticky top-0 z-10">
                      <th className="py-2 px-3">Bidang</th>
                      <th className="py-2 px-3">Kategori</th>
                      <th className="py-2 px-3">Nama Kegiatan</th>
                      <th className="py-2 px-3 text-right">Urut</th>
                      <th className="py-2 px-3 text-center">Keaktifan</th>
                      <th className="py-2 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredModalKegiatan.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          Tidak ada kegiatan pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredModalKegiatan.map((k) => (
                        <tr key={k.id} className={!k.aktif ? 'bg-slate-50/70' : undefined}>
                          <td className="py-2 px-3 whitespace-nowrap">{k.bidang}</td>
                          <td className="py-2 px-3 whitespace-nowrap">{k.kategori}</td>
                          <td className={`py-2 px-3 font-medium ${k.aktif ? 'text-slate-900' : 'text-slate-400'}`}>
                            {k.nama}
                          </td>
                          <td className="py-2 px-3 text-right font-mono tabular-nums">{k.urutan}</td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggleKegiatanAktif(k)}
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded border transition-colors whitespace-nowrap ${
                                k.aktif
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                  : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                              }`}
                              title={k.aktif ? 'Klik untuk nonaktifkan kegiatan' : 'Klik untuk aktifkan kegiatan'}
                            >
                              {k.aktif ? 'Aktif' : 'Tidak Aktif'}
                            </button>
                          </td>
                          <td className="py-2 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setKegEdit(k);
                                setKegBidang(k.bidang);
                                setKegKategori(k.kategori);
                                setKegNama(k.nama);
                                setKegUrutan(k.urutan);
                                setKegAktif(k.aktif);
                              }}
                              className="p-1 text-slate-500 hover:text-emerald-700"
                              title="Edit kegiatan"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteKegiatan(k.id)}
                              className="p-1 text-slate-400 hover:text-red-600 ml-1"
                              title="Hapus kegiatan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
