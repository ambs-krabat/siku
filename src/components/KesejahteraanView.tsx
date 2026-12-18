import { useEffect, useState, type FormEvent } from 'react';
import {
  Calculator,
  Edit2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type {
  AuthUser,
  KesejahteraanAllFormulas,
  KesejahteraanBulanan,
  Petugas,
} from '../types.ts';
import {
  formatPeriodeLabel,
  formatRupiah,
  hitungKesejahteraanPetugas,
} from '../utils/welfare.ts';

interface KesejahteraanViewProps {
  user: AuthUser;
}

type FormulaSection = 'bulanan' | 'rumus';

export function KesejahteraanView({ user }: KesejahteraanViewProps) {
  const isAdmin = user.role === 'Administrator';
  const [section, setSection] = useState<FormulaSection>('bulanan');
  const [periode, setPeriode] = useState('2026-12');

  const [formulas, setFormulas] = useState<KesejahteraanAllFormulas | null>(null);
  const [petugasList, setPetugasList] = useState<Petugas[]>([]);
  const [rows, setRows] = useState<KesejahteraanBulanan[]>([]);
  const [inputMode, setInputMode] = useState<'kolektif' | 'per-petugas'>('kolektif');
  const [selectedPetugasId, setSelectedPetugasId] = useState<number>(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Formula config draft
  const [umrDraft, setUmrDraft] = useState(2797178);
  const [targetL, setTargetL] = useState(350);
  const [targetP, setTargetP] = useState(450);
  const [persenIstri, setPersenIstri] = useState(5);
  const [persenAnak, setPersenAnak] = useState(3);
  const [persenMasaBakti, setPersenMasaBakti] = useState(0.2);
  const [minBulanMasaBakti, setMinBulanMasaBakti] = useState(36);

  // CRUD Modal for formula rows
  const [crudModal, setCrudModal] = useState<{
    type: 'status' | 'dapukan' | 'harian' | 'tim_kurikulum' | 'tim_kesiswaan';
    id?: number;
    nama: string;
    v1: number;
    v2: number;
    v3: number;
    urutan: number;
  } | null>(null);

  async function loadAll(targetPeriode = periode) {
    setLoading(true);
    setError('');
    try {
      const [fData, pData, bData] = await Promise.all([
        apiFetch<KesejahteraanAllFormulas>('/api/kesejahteraan/formulas'),
        apiFetch<Petugas[]>('/api/petugas'),
        apiFetch<KesejahteraanBulanan[]>(`/api/kesejahteraan/bulanan?periode=${encodeURIComponent(targetPeriode)}`),
      ]);
      setFormulas(fData);
      setUmrDraft(fData.config.umr);
      setTargetL(fData.config.target_pendampingan_l);
      setTargetP(fData.config.target_pendampingan_p);
      setPersenIstri(fData.config.persen_istri);
      setPersenAnak(fData.config.persen_anak);
      setPersenMasaBakti(fData.config.persen_masa_bakti);
      setMinBulanMasaBakti(fData.config.min_bulan_masa_bakti);

      const onlyPetugas = pData.filter((p) => p.role === 'Petugas' && p.aktif);
      setPetugasList(onlyPetugas);
      if (onlyPetugas.length > 0 && !onlyPetugas.some((p) => p.id === selectedPetugasId)) {
        setSelectedPetugasId(onlyPetugas[0].id);
      } else if (onlyPetugas.length === 0) {
        setSelectedPetugasId(0);
      }
      setRows(bData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kesejahteraan.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll(periode);
  }, [periode]);

  function updateRowField(
    petugasId: number,
    patch: Partial<{
      status_snapshot: string;
      dapukan_snapshot: string;
      harian_snapshot: string;
      tim_kurikulum_snapshot: string;
      tim_kesiswaan_snapshot: string;
      jml_ngajar: number;
      persen_pendampingan: number;
      jml_pendampingan: number;
      jml_tim_kurikulum: number;
      jml_tim_kesiswaan: number;
      jml_harian: number;
      lama_masa_bakti: number;
    }>,
  ) {
    if (!formulas) return;
    setRows((prev) =>
      prev.map((row) => {
        if (row.petugas_id !== petugasId) return row;
        const p = petugasList.find((x) => x.id === petugasId);
        if (!p) return row;
        const merged = { ...row, ...patch };
        // If persen_pendampingan changed explicitly without jml_pendampingan, recalculate jml_pendampingan from %
        const jmlPend =
          patch.jml_pendampingan !== undefined
            ? patch.jml_pendampingan
            : patch.persen_pendampingan !== undefined
              ? undefined
              : merged.jml_pendampingan;

        return hitungKesejahteraanPetugas({
          petugas: p,
          periode,
          formulas,
          jml_ngajar: merged.jml_ngajar,
          persen_pendampingan: merged.persen_pendampingan,
          jml_pendampingan: jmlPend,
          jml_tim_kurikulum: merged.jml_tim_kurikulum,
          jml_tim_kesiswaan: merged.jml_tim_kesiswaan,
          jml_harian: merged.jml_harian,
          lama_masa_bakti: merged.lama_masa_bakti,
          status_override: merged.status_snapshot,
          dapukan_override: merged.dapukan_snapshot,
          harian_override: merged.harian_snapshot,
          tim_kurikulum_override: merged.tim_kurikulum_snapshot,
          tim_kesiswaan_override: merged.tim_kesiswaan_snapshot,
          istri_override: merged.istri_snapshot,
          anak_override: merged.anak_snapshot,
          is_manual: true,
        });
      }),
    );
  }

  async function handleSaveBulanan(targetRows: KesejahteraanBulanan[]) {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ saved: number }>('/api/kesejahteraan/bulanan', {
        method: 'POST',
        body: JSON.stringify({
          periode,
          entries: targetRows.map((r) => ({
            petugas_id: r.petugas_id,
            status_snapshot: r.status_snapshot,
            dapukan_snapshot: r.dapukan_snapshot,
            harian_snapshot: r.harian_snapshot,
            tim_kurikulum_snapshot: r.tim_kurikulum_snapshot,
            tim_kesiswaan_snapshot: r.tim_kesiswaan_snapshot,
            istri_snapshot: r.istri_snapshot,
            anak_snapshot: r.anak_snapshot,
            jml_ngajar: r.jml_ngajar,
            persen_pendampingan: r.persen_pendampingan,
            jml_pendampingan: r.jml_pendampingan,
            jml_tim_kurikulum: r.jml_tim_kurikulum,
            jml_tim_kesiswaan: r.jml_tim_kesiswaan,
            jml_harian: r.jml_harian,
            lama_masa_bakti: r.lama_masa_bakti,
          })),
        }),
      });
      setNotice(`Data kesejahteraan periode ${formatPeriodeLabel(periode)} berhasil disimpan untuk ${res.saved} petugas.`);
      await loadAll(periode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan kesejahteraan.');
    } finally {
      setSaving(false);
    }
  }

  async function handleAutoCalculateFromPresensi() {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ calculated: number }>('/api/kesejahteraan/hitung-otomatis', {
        method: 'POST',
        body: JSON.stringify({
          periode,
          petugas_id: inputMode === 'per-petugas' ? selectedPetugasId : undefined,
        }),
      });
      setNotice(`Berhasil menghitung otomatis dari presensi untuk ${res.calculated} petugas pada periode ${formatPeriodeLabel(periode)}.`);
      await loadAll(periode);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghitung otomatis.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const updated = await apiFetch<KesejahteraanAllFormulas>('/api/kesejahteraan/config', {
        method: 'PUT',
        body: JSON.stringify({
          umr: umrDraft,
          target_pendampingan_l: targetL,
          target_pendampingan_p: targetP,
          persen_istri: persenIstri,
          persen_anak: persenAnak,
          persen_masa_bakti: persenMasaBakti,
          min_bulan_masa_bakti: minBulanMasaBakti,
        }),
      });
      setFormulas(updated);
      setNotice('Ketentuan UMR & Tunjangan berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveCrudModal(e: FormEvent) {
    e.preventDefault();
    if (!crudModal) return;
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, unknown> = {
        nama: crudModal.nama.trim(),
        urutan: crudModal.urutan,
      };
      if (crudModal.type === 'status') {
        payload.persentase = crudModal.v1;
      } else if (crudModal.type === 'dapukan') {
        payload.persen_dapukan = crudModal.v1;
        payload.persen_ngajar = crudModal.v2;
        payload.persen_pendampingan = crudModal.v3;
      } else if (crudModal.type === 'harian') {
        payload.nominal_harian = crudModal.v1;
        payload.default_jumlah = crudModal.v2;
      } else {
        payload.persentase = crudModal.v1;
        payload.default_jumlah = crudModal.v2;
      }

      const url = crudModal.id
        ? `/api/kesejahteraan/rumus/${crudModal.type}/${crudModal.id}`
        : `/api/kesejahteraan/rumus/${crudModal.type}`;
      const method = crudModal.id ? 'PUT' : 'POST';

      const updated = await apiFetch<KesejahteraanAllFormulas>(url, {
        method,
        body: JSON.stringify(payload),
      });
      setFormulas(updated);
      setCrudModal(null);
      setNotice('Rumus berhasil diperbarui.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan item rumus.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRumus(
    type: 'status' | 'dapukan' | 'harian' | 'tim_kurikulum' | 'tim_kesiswaan',
    id: number,
  ) {
    setError('');
    try {
      const updated = await apiFetch<KesejahteraanAllFormulas>(
        `/api/kesejahteraan/rumus/${type}/${id}`,
        { method: 'DELETE' },
      );
      setFormulas(updated);
      setNotice('Item rumus dihapus.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus item rumus.');
    }
  }

  if (loading || !formulas) {
    return <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />;
  }

  const grandTotal = rows.reduce((s, r) => s + r.total, 0);
  const singleRow = rows.find((r) => r.petugas_id === selectedPetugasId) ?? rows[0];

  return (
    <div className="space-y-6">
      {/* Header & Section Switcher */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Kelola Kesejahteraan & Rumus Ukhro
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {isAdmin
                ? 'Atur rumus persentase dari UMR (a–k), hitung otomatis dari presensi, atau masukkan nilai manual per-petugas maupun kolektif.'
                : 'Mode Viewer: melihat konfigurasi rumus dan hasil perhitungan kesejahteraan seluruh petugas.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setSection('bulanan')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  section === 'bulanan'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Input & Rekap Bulanan
              </button>
              <button
                type="button"
                onClick={() => setSection('rumus')}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  section === 'rumus'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Rumus & Ketentuan (a–k)
              </button>
            </div>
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

      {section === 'bulanan' ? (
        <div className="space-y-6">
          {/* Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  PERIODE BULAN
                </label>
                <input
                  type="month"
                  value={periode}
                  onChange={(e) => setPeriode(e.target.value)}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
                />
              </div>

              <div>
                <div className="text-[11px] font-semibold text-slate-500 mb-1">MODE TAMPILAN</div>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setInputMode('kolektif')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      inputMode === 'kolektif' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Kolektif Semua Petugas
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode('per-petugas')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                      inputMode === 'per-petugas' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Per-Petugas
                  </button>
                </div>
              </div>

              {inputMode === 'per-petugas' && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    PILIH PETUGAS
                  </label>
                  <select
                    value={selectedPetugasId}
                    onChange={(e) => setSelectedPetugasId(Number(e.target.value))}
                    className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[220px]"
                  >
                    {petugasList.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.no_urut}. {p.nama}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs">
                <span className="text-slate-500">Total Anggaran: </span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  Rp {formatRupiah(grandTotal)}
                </span>
              </div>

              {isAdmin && (
                <>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleAutoCalculateFromPresensi}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Hitung dari Presensi</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      handleSaveBulanan(
                        inputMode === 'per-petugas' && singleRow ? [singleRow] : rows,
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{saving ? 'Menyimpan...' : 'Simpan Kesejahteraan'}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Per-Petugas Detail Editor or Kolektif Table */}
          {inputMode === 'per-petugas' && singleRow ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Input Manual Kesejahteraan — {singleRow.nama}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Periode {formatPeriodeLabel(periode)} · Pembayaran {singleRow.via_snapshot} · UMR Rp {formatRupiah(formulas.config.umr)}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-500">Total Diterima</div>
                  <div className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                    Rp {formatRupiah(singleRow.total)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-800">Status Pokok & Dapukan</div>
                  <div>
                    <label className="block text-slate-500 mb-1">Status</label>
                    <select
                      disabled={!isAdmin}
                      value={singleRow.status_snapshot}
                      onChange={(e) =>
                        updateRowField(singleRow.petugas_id, { status_snapshot: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      {formulas.statusList.map((s) => (
                        <option key={s.id} value={s.nama}>
                          {s.nama} ({s.persentase}%)
                        </option>
                      ))}
                    </select>
                    <div className="mt-1 font-mono text-emerald-700 tabular-nums">
                      Nominal Status: Rp {formatRupiah(singleRow.nominal_status)}
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-500 mb-1">Dapukan</label>
                    <select
                      disabled={!isAdmin}
                      value={singleRow.dapukan_snapshot}
                      onChange={(e) =>
                        updateRowField(singleRow.petugas_id, { dapukan_snapshot: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded bg-white"
                    >
                      <option value="">-- Tidak ada --</option>
                      {formulas.dapukanList.map((d) => (
                        <option key={d.id} value={d.nama}>
                          {d.nama} ({d.persen_dapukan}%)
                        </option>
                      ))}
                    </select>
                    <div className="mt-1 font-mono text-emerald-700 tabular-nums">
                      Nominal Dapukan: Rp {formatRupiah(singleRow.nominal_dapukan)}
                    </div>
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-800">Amal Sholih Kurikulum</div>
                  <div>
                    <label className="block text-slate-500 mb-1">Jumlah Ngajar (x)</label>
                    <input
                      type="number"
                      disabled={!isAdmin}
                      min={0}
                      value={singleRow.jml_ngajar}
                      onChange={(e) =>
                        updateRowField(singleRow.petugas_id, { jml_ngajar: Number(e.target.value) })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                    />
                    <div className="mt-1 font-mono text-emerald-700 tabular-nums">
                      Nominal Ngajar: Rp {formatRupiah(singleRow.nominal_ngajar)}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-500 mb-1">Tim Kurikulum</label>
                      <select
                        disabled={!isAdmin}
                        value={singleRow.tim_kurikulum_snapshot}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            tim_kurikulum_snapshot: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">-</option>
                        {formulas.timKurikulumList.map((t) => (
                          <option key={t.id} value={t.nama}>
                            {t.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Jumlah (x)</label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        min={0}
                        value={singleRow.jml_tim_kurikulum}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            jml_tim_kurikulum: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="font-mono text-emerald-700 tabular-nums">
                    Nominal Tim Kurikulum: Rp {formatRupiah(singleRow.nominal_tim_kurikulum)}
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-800">Amal Sholih Kesiswaan</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-500 mb-1">% Pendampingan</label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        min={0}
                        max={200}
                        value={singleRow.persen_pendampingan}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            persen_pendampingan: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Jml Pendampingan</label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        min={0}
                        value={singleRow.jml_pendampingan}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            jml_pendampingan: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="font-mono text-emerald-700 tabular-nums">
                    Nominal Pendampingan: Rp {formatRupiah(singleRow.nominal_pendampingan)}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-slate-500 mb-1">Tim Kesiswaan</label>
                      <select
                        disabled={!isAdmin}
                        value={singleRow.tim_kesiswaan_snapshot}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            tim_kesiswaan_snapshot: e.target.value,
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">-</option>
                        {formulas.timKesiswaanList.map((t) => (
                          <option key={t.id} value={t.nama}>
                            {t.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Jumlah (x)</label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        min={0}
                        value={singleRow.jml_tim_kesiswaan}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            jml_tim_kesiswaan: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="font-mono text-emerald-700 tabular-nums">
                    Nominal Tim Kesiswaan: Rp {formatRupiah(singleRow.nominal_tim_kesiswaan)}
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-800">Tunjangan Keluarga & Masa Bakti</div>
                  <div>
                    <label className="block text-slate-500 mb-1">Lama Masa Bakti (Bulan)</label>
                    <input
                      type="number"
                      disabled={!isAdmin}
                      min={0}
                      value={singleRow.lama_masa_bakti}
                      onChange={(e) =>
                        updateRowField(singleRow.petugas_id, {
                          lama_masa_bakti: Number(e.target.value),
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono tabular-nums">
                    <div>
                      <span className="text-slate-500">Masa Bakti:</span>
                      <div className="font-semibold text-slate-900">
                        {formatRupiah(singleRow.nominal_masa_bakti)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Istri ({singleRow.istri_snapshot}):</span>
                      <div className="font-semibold text-slate-900">
                        {formatRupiah(singleRow.nominal_istri)}
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Anak ({singleRow.anak_snapshot}):</span>
                      <div className="font-semibold text-slate-900">
                        {formatRupiah(singleRow.nominal_anak)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                  <div className="font-semibold text-slate-800">Ukhro Harian</div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-500 mb-1">Jenis Harian</label>
                      <select
                        disabled={!isAdmin}
                        value={singleRow.harian_snapshot}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, { harian_snapshot: e.target.value })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded bg-white"
                      >
                        <option value="">-</option>
                        {formulas.harianList.map((h) => (
                          <option key={h.id} value={h.nama}>
                            {h.nama}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-500 mb-1">Jumlah Hari (x)</label>
                      <input
                        type="number"
                        disabled={!isAdmin}
                        min={0}
                        value={singleRow.jml_harian}
                        onChange={(e) =>
                          updateRowField(singleRow.petugas_id, {
                            jml_harian: Number(e.target.value),
                          })
                        }
                        className="w-full px-2 py-1.5 border border-slate-300 rounded font-mono tabular-nums"
                      />
                    </div>
                  </div>
                  <div className="font-mono text-emerald-700 tabular-nums">
                    Nominal Harian: Rp {formatRupiah(singleRow.nominal_harian)}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            /* Kolektif All Petugas Table */
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-2 sticky left-0 bg-slate-50 z-10 border-r border-slate-200">NO</th>
                      <th className="py-2.5 px-3 sticky left-8 bg-slate-50 z-10 border-r border-slate-200 whitespace-nowrap">NAMA</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">STATUS</th>
                      <th className="py-2.5 px-2 whitespace-nowrap">DAPUKAN</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NGAJAR (x)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NOM. NGAJAR</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">PEND (%)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">PEND (x)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NOM. PEND</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">TIM KUR (x)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NOM. KUR</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">TIM KES (x)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NOM. KES</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">HARIAN (x)</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">NOM. HARIAN</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">MASA BAKTI</th>
                      <th className="py-2.5 px-2 text-right whitespace-nowrap">KELUARGA</th>
                      <th className="py-2.5 px-3 text-right whitespace-nowrap bg-emerald-50 text-emerald-900">TOTAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((r) => (
                      <tr key={r.petugas_id} className="hover:bg-slate-50/80">
                        <td className="py-2 px-2 font-mono tabular-nums text-slate-500 sticky left-0 bg-white border-r border-slate-200">
                          {r.no_urut}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap sticky left-8 bg-white border-r border-slate-200">
                          {r.nama}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div>{r.status_snapshot}</div>
                          <div className="font-mono tabular-nums text-slate-500">{formatRupiah(r.nominal_status)}</div>
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap">
                          <div>{r.dapukan_snapshot || '-'}</div>
                          <div className="font-mono tabular-nums text-slate-500">{formatRupiah(r.nominal_dapukan)}</div>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            disabled={!isAdmin}
                            min={0}
                            value={r.jml_ngajar}
                            onChange={(e) =>
                              updateRowField(r.petugas_id, { jml_ngajar: Number(e.target.value) })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_ngajar)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            disabled={!isAdmin}
                            min={0}
                            max={200}
                            value={r.persen_pendampingan}
                            onChange={(e) =>
                              updateRowField(r.petugas_id, {
                                persen_pendampingan: Number(e.target.value),
                              })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {r.jml_pendampingan}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_pendampingan)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            disabled={!isAdmin}
                            min={0}
                            value={r.jml_tim_kurikulum}
                            onChange={(e) =>
                              updateRowField(r.petugas_id, {
                                jml_tim_kurikulum: Number(e.target.value),
                              })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_tim_kurikulum)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            disabled={!isAdmin}
                            min={0}
                            value={r.jml_tim_kesiswaan}
                            onChange={(e) =>
                              updateRowField(r.petugas_id, {
                                jml_tim_kesiswaan: Number(e.target.value),
                              })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_tim_kesiswaan)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <input
                            type="number"
                            disabled={!isAdmin}
                            min={0}
                            value={r.jml_harian}
                            onChange={(e) =>
                              updateRowField(r.petugas_id, { jml_harian: Number(e.target.value) })
                            }
                            className="w-14 px-1.5 py-1 text-right font-mono tabular-nums border border-slate-200 rounded bg-white"
                          />
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_harian)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          <div>{formatRupiah(r.nominal_masa_bakti)}</div>
                          <div className="text-[10px] text-slate-400">{r.lama_masa_bakti} bln</div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono tabular-nums">
                          {formatRupiah(r.nominal_istri + r.nominal_anak)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-bold text-emerald-800 bg-emerald-50/40 whitespace-nowrap">
                          {formatRupiah(r.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* SECTION: RUMUS & KETENTUAN (a-k) */
        <div className="space-y-6">
          {/* a, e-target, i, j, k: Konfigurasi UMR, Target Pendampingan & Tunjangan */}
          <form onSubmit={handleSaveConfig} className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  a, e, i, j, k. Ketentuan UMR, Target Pendampingan, Keluarga & Masa Bakti
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tunjangan Istri, Anak, dan Masa Bakti (&gt; {minBulanMasaBakti} bulan) berlaku jika status Struktural.
                </p>
              </div>
              {isAdmin && (
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Simpan Ketentuan</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-600 mb-1">UMR Dasar (Rp)</label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={umrDraft}
                  onChange={(e) => setUmrDraft(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Target Pend. L (100%)</label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={targetL}
                  onChange={(e) => setTargetL(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Target Pend. P (100%)</label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={targetP}
                  onChange={(e) => setTargetP(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Tunj. Istri (%)</label>
                <input
                  type="number"
                  step="0.1"
                  disabled={!isAdmin}
                  value={persenIstri}
                  onChange={(e) => setPersenIstri(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  1x = {formatRupiah((persenIstri / 100) * umrDraft)}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Tunj. Anak (%)</label>
                <input
                  type="number"
                  step="0.1"
                  disabled={!isAdmin}
                  value={persenAnak}
                  onChange={(e) => setPersenAnak(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  1x = {formatRupiah((persenAnak / 100) * umrDraft)}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Masa Bakti (%/bln)</label>
                <input
                  type="number"
                  step="0.05"
                  disabled={!isAdmin}
                  value={persenMasaBakti}
                  onChange={(e) => setPersenMasaBakti(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  1x = {formatRupiah((persenMasaBakti / 100) * umrDraft)}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 mb-1">Min. Bulan Bakti</label>
                <input
                  type="number"
                  disabled={!isAdmin}
                  value={minBulanMasaBakti}
                  onChange={(e) => setMinBulanMasaBakti(Number(e.target.value))}
                  className="w-full px-2.5 py-2 border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
            </div>
          </form>

          {/* b, g, h: Ukhro Status, Tim Kurikulum, Tim Kesiswaan */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* b. Status */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">b. Ukhro Pokok (Status)</h3>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setCrudModal({ type: 'status', nama: '', v1: 0, v2: 0, v3: 0, urutan: 10 })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                )}
              </div>
              <table className="w-full text-xs mt-3">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100">
                    <th className="py-1.5 text-left">Status</th>
                    <th className="py-1.5 text-right">% UMR</th>
                    <th className="py-1.5 text-right">Nominal</th>
                    {isAdmin && <th className="py-1.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formulas.statusList.map((s) => (
                    <tr key={s.id}>
                      <td className="py-2 font-medium text-slate-900">{s.nama}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{s.persentase}%</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatRupiah((s.persentase / 100) * formulas.config.umr)}
                      </td>
                      {isAdmin && (
                        <td className="py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setCrudModal({
                                type: 'status',
                                id: s.id,
                                nama: s.nama,
                                v1: s.persentase,
                                v2: 0,
                                v3: 0,
                                urutan: s.urutan,
                              })
                            }
                            className="p-1 text-slate-500 hover:text-emerald-700"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRumus('status', s.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* g. Tim Kurikulum */}
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900">g. Tim Kurikulum</h3>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      setCrudModal({
                        type: 'tim_kurikulum',
                        nama: '',
                        v1: 0,
                        v2: 1,
                        v3: 0,
                        urutan: 10,
                      })
                    }
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah</span>
                  </button>
                )}
              </div>
              <table className="w-full text-xs mt-3">
                <thead>
                  <tr className="text-slate-500 border-b border-slate-100">
                    <th className="py-1.5 text-left">Jenis</th>
                    <th className="py-1.5 text-right">%</th>
                    <th className="py-1.5 text-right">Def.</th>
                    <th className="py-1.5 text-right">Nominal</th>
                    {isAdmin && <th className="py-1.5 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formulas.timKurikulumList.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2 font-medium text-slate-900">{t.nama}</td>
                      <td className="py-2 text-right font-mono tabular-nums">{t.persentase}%</td>
                      <td className="py-2 text-right font-mono tabular-nums">{t.default_jumlah}x</td>
                      <td className="py-2 text-right font-mono tabular-nums">
                        {formatRupiah(t.default_jumlah * (t.persentase / 100) * formulas.config.umr)}
                      </td>
                      {isAdmin && (
                        <td className="py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setCrudModal({
                                type: 'tim_kurikulum',
                                id: t.id,
                                nama: t.nama,
                                v1: t.persentase,
                                v2: t.default_jumlah,
                                v3: 0,
                                urutan: t.urutan,
                              })
                            }
                            className="p-1 text-slate-500 hover:text-emerald-700"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRumus('tim_kurikulum', t.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* f & h: Ukhro Harian & Tim Kesiswaan */}
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">h. Tim Kesiswaan</h3>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setCrudModal({
                          type: 'tim_kesiswaan',
                          nama: '',
                          v1: 3,
                          v2: 1,
                          v3: 0,
                          urutan: 10,
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah</span>
                    </button>
                  )}
                </div>
                <table className="w-full text-xs mt-3">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-100">
                      <th className="py-1.5 text-left">Jenis</th>
                      <th className="py-1.5 text-right">%</th>
                      <th className="py-1.5 text-right">1x Nominal</th>
                      {isAdmin && <th className="py-1.5 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {formulas.timKesiswaanList.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2 font-medium text-slate-900">{t.nama}</td>
                        <td className="py-2 text-right font-mono tabular-nums">{t.persentase}%</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {formatRupiah((t.persentase / 100) * formulas.config.umr)}
                        </td>
                        {isAdmin && (
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setCrudModal({
                                  type: 'tim_kesiswaan',
                                  id: t.id,
                                  nama: t.nama,
                                  v1: t.persentase,
                                  v2: t.default_jumlah,
                                  v3: 0,
                                  urutan: t.urutan,
                                })
                              }
                              className="p-1 text-slate-500 hover:text-emerald-700"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRumus('tim_kesiswaan', t.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 className="text-sm font-bold text-slate-900">f. Ukhro Harian</h3>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() =>
                        setCrudModal({
                          type: 'harian',
                          nama: '',
                          v1: 50000,
                          v2: 30,
                          v3: 0,
                          urutan: 10,
                        })
                      }
                      className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Tambah</span>
                    </button>
                  )}
                </div>
                <table className="w-full text-xs mt-3">
                  <thead>
                    <tr className="text-slate-500 border-b border-slate-100">
                      <th className="py-1.5 text-left">Jenis</th>
                      <th className="py-1.5 text-right">Harian</th>
                      <th className="py-1.5 text-right">Def.</th>
                      <th className="py-1.5 text-right">Total</th>
                      {isAdmin && <th className="py-1.5 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {formulas.harianList.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2 font-medium text-slate-900">{h.nama}</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {formatRupiah(h.nominal_harian)}
                        </td>
                        <td className="py-2 text-right font-mono tabular-nums">{h.default_jumlah}x</td>
                        <td className="py-2 text-right font-mono tabular-nums">
                          {formatRupiah(h.nominal_harian * h.default_jumlah)}
                        </td>
                        {isAdmin && (
                          <td className="py-2 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                setCrudModal({
                                  type: 'harian',
                                  id: h.id,
                                  nama: h.nama,
                                  v1: h.nominal_harian,
                                  v2: h.default_jumlah,
                                  v3: 0,
                                  urutan: h.urutan,
                                })
                              }
                              className="p-1 text-slate-500 hover:text-emerald-700"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteRumus('harian', h.id)}
                              className="p-1 text-slate-400 hover:text-red-600"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* c, d, e: Rumus Dapukan, Ngajar, Pendampingan */}
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  c, d, e. Rumus Ukhro Dapukan, Ngajar, dan Pendampingan (% dari UMR)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Setiap Dapukan memiliki persentase pokok, tarif per sesi Ngajar, dan tarif per unit Pendampingan.
                </p>
              </div>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    setCrudModal({
                      type: 'dapukan',
                      nama: '',
                      v1: 10,
                      v2: 0.4,
                      v3: 0.01,
                      urutan: 25,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Dapukan</span>
                </button>
              )}
            </div>

            <div className="mt-4 overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="py-2.5 px-3">Dapukan</th>
                    <th className="py-2.5 px-3 text-right">Ukhro Dapukan (%)</th>
                    <th className="py-2.5 px-3 text-right">Nominal Dapukan</th>
                    <th className="py-2.5 px-3 text-right">Ukhro Ngajar (%)</th>
                    <th className="py-2.5 px-3 text-right">1x Ngajar</th>
                    <th className="py-2.5 px-3 text-right">Pendampingan (%)</th>
                    <th className="py-2.5 px-3 text-right">1x Pendampingan</th>
                    {isAdmin && <th className="py-2.5 px-3 text-right">Aksi</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {formulas.dapukanList.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-2 px-3 font-medium text-slate-900">{d.nama}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {d.persen_dapukan.toFixed(1)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatRupiah((d.persen_dapukan / 100) * formulas.config.umr)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {d.persen_ngajar.toFixed(2)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatRupiah((d.persen_ngajar / 100) * formulas.config.umr)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {d.persen_pendampingan.toFixed(3)}%
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">
                        {formatRupiah((d.persen_pendampingan / 100) * formulas.config.umr)}
                      </td>
                      {isAdmin && (
                        <td className="py-2 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() =>
                              setCrudModal({
                                type: 'dapukan',
                                id: d.id,
                                nama: d.nama,
                                v1: d.persen_dapukan,
                                v2: d.persen_ngajar,
                                v3: d.persen_pendampingan,
                                urutan: d.urutan,
                              })
                            }
                            className="p-1 text-slate-500 hover:text-emerald-700"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRumus('dapukan', d.id)}
                            className="p-1 text-slate-400 hover:text-red-600 ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* CRUD Modal for Rumus Items */}
      {crudModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 w-full max-w-md p-6">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                {crudModal.id ? 'Edit Item Rumus' : 'Tambah Item Rumus'}
              </h3>
              <button
                type="button"
                onClick={() => setCrudModal(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveCrudModal} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Nama Item</label>
                <input
                  type="text"
                  required
                  value={crudModal.nama}
                  onChange={(e) => setCrudModal({ ...crudModal, nama: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  {crudModal.type === 'harian'
                    ? 'Nominal Harian (Rp)'
                    : crudModal.type === 'dapukan'
                      ? 'Ukhro Dapukan (% dari UMR)'
                      : 'Persentase (% dari UMR)'}
                </label>
                <input
                  type="number"
                  step="0.001"
                  required
                  value={crudModal.v1}
                  onChange={(e) => setCrudModal({ ...crudModal, v1: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>

              {crudModal.type === 'dapukan' && (
                <>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Ukhro Ngajar (% dari UMR)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      required
                      value={crudModal.v2}
                      onChange={(e) => setCrudModal({ ...crudModal, v2: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">
                      Ukhro Pendampingan (% dari UMR)
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      required
                      value={crudModal.v3}
                      onChange={(e) => setCrudModal({ ...crudModal, v3: Number(e.target.value) })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </>
              )}

              {(crudModal.type === 'harian' ||
                crudModal.type === 'tim_kurikulum' ||
                crudModal.type === 'tim_kesiswaan') && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Default Jumlah (x)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={crudModal.v2}
                    onChange={(e) => setCrudModal({ ...crudModal, v2: Number(e.target.value) })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCrudModal(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
