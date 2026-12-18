import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type { AuthUser, KesejahteraanBulanan, Petugas } from '../types.ts';
import { formatPeriodeLabel, formatRupiah } from '../utils/welfare.ts';

interface SlipUkhroViewProps {
  user: AuthUser;
}

export function SlipUkhroView({ user }: SlipUkhroViewProps) {
  const isPetugas = user.role === 'Petugas';

  const [periode, setPeriode] = useState('2026-12');
  const [petugasList, setPetugasList] = useState<Petugas[]>([]);
  const [selectedPetugasId, setSelectedPetugasId] = useState<number>(
    isPetugas ? user.id : 0,
  );
  const [slip, setSlip] = useState<KesejahteraanBulanan | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<Petugas[]>('/api/petugas')
      .then((rows) => {
        if (!active) return;
        const onlyPetugas = rows.filter((p) => p.role === 'Petugas' && p.aktif);
        setPetugasList(onlyPetugas);
        if (isPetugas) {
          setSelectedPetugasId(user.id);
        } else if (onlyPetugas.length > 0 && !onlyPetugas.some((p) => p.id === selectedPetugasId)) {
          setSelectedPetugasId(onlyPetugas[0].id);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat petugas.');
      });
    return () => {
      active = false;
    };
  }, [user.id, isPetugas]);

  useEffect(() => {
    if (!selectedPetugasId) return;
    let active = true;
    setLoading(true);
    setError('');
    apiFetch<KesejahteraanBulanan>(
      `/api/kesejahteraan/slip?periode=${encodeURIComponent(periode)}&petugas_id=${selectedPetugasId}`,
    )
      .then((res) => {
        if (active) setSlip(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat Slip Ukhro.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [periode, selectedPetugasId]);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Laporan Kesejahteraan (Slip Ukhro)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Rincian resmi kesejahteraan ukhro berdasarkan periode bulan dan petugas.
            </p>
          </div>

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
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                NAMA PETUGAS
              </label>
              {isPetugas ? (
                <div className="px-3 py-2 text-sm font-medium bg-slate-100 border border-slate-200 rounded-lg text-slate-800">
                  {user.nama}
                </div>
              ) : (
                <select
                  value={selectedPetugasId}
                  onChange={(e) => setSelectedPetugasId(Number(e.target.value))}
                  className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white min-w-[230px]"
                >
                  {petugasList.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.no_urut}. {p.nama}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak Slip Ukhro</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="h-96 max-w-3xl mx-auto bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : slip ? (
        /* Official Slip Ukhro Card matching PDF Page 10 */
        <div className="max-w-3xl mx-auto bg-white border border-slate-300 rounded-lg p-8 sm:p-10 print-sheet">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 pb-6">
            <div className="flex items-center gap-4">
              <img
                src="/src/assets/images/al_amaanah_emblem_1797561660033.jpg"
                alt="Lambang Pondok Pesantren Al Amaanah"
                referrerPolicy="no-referrer"
                className="w-16 h-16 object-contain shrink-0"
              />
              <div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                  Pondok Pesantren
                </div>
                <div className="text-xl sm:text-2xl font-bold text-slate-900 leading-tight">
                  Al Amaanah
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-lg sm:text-xl font-bold tracking-tight text-slate-900">
                SLIP UKHRO
              </div>
              <div className="text-sm font-semibold text-slate-800">Kesejahteraan</div>
              <div className="text-xs font-medium text-slate-600 mt-0.5">
                {formatPeriodeLabel(slip.periode)}
              </div>
            </div>
          </div>

          {/* Dark Name Bar */}
          <div className="bg-slate-950 text-white text-center py-2 px-4 font-bold text-base">
            {slip.nama}
          </div>

          {/* Line Items */}
          <div className="mt-4 text-sm text-slate-900">
            <div className="flex items-center justify-between py-2 border-b border-slate-400">
              <div>
                <span className="font-bold">Dapukan</span>{' '}
                <span>({slip.dapukan_snapshot || '-'})</span>
              </div>
              <div className="font-mono tabular-nums font-medium">
                {formatRupiah(slip.nominal_dapukan)}
              </div>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-400">
              <div>
                <span className="font-bold">Status</span>{' '}
                <span>({slip.status_snapshot || '-'})</span>
              </div>
              <div className="font-mono tabular-nums font-medium">
                {formatRupiah(slip.nominal_status)}
              </div>
            </div>

            {/* Amal Sholih */}
            <div className="pt-4">
              <div className="font-bold">Amal Sholih:</div>

              <div className="flex items-center justify-between py-1.5 pl-2">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3">1. Kurikulum</span>
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    - {slip.jml_ngajar} x Ngajar
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_ngajar)}
                </div>
              </div>

              <div className="flex items-center justify-between py-1.5 pl-2 border-b border-slate-400">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3" />
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    - {slip.tim_kurikulum_snapshot || 'Wali Kelas/ Pemantau/ Campur'}
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_tim_kurikulum)}
                </div>
              </div>

              <div className="flex items-center justify-between py-1.5 pl-2">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3">2. Kesiswaan</span>
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    - {slip.jml_pendampingan} x Amal Sholih Pendampingan
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_pendampingan)}
                </div>
              </div>

              <div className="flex items-center justify-between py-1.5 pl-2 border-b border-slate-400">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3" />
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    - {slip.tim_kesiswaan_snapshot || 'Tim Kesiswaan'}
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_tim_kesiswaan)}
                </div>
              </div>
            </div>

            {/* Tunjangan */}
            <div className="pt-4">
              <div className="font-bold">Tunjangan :</div>

              <div className="flex items-center justify-between py-1.5 pl-2 border-b border-slate-400">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3">1. Masa Bakti</span>
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    ({slip.lama_masa_bakti} Bulan)
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_masa_bakti)}
                </div>
              </div>

              <div className="flex items-center justify-between py-1.5 pl-2 border-b border-slate-400">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3">2. Keluarga</span>
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    ({slip.istri_snapshot} Istri)
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_istri)}
                </div>
              </div>

              <div className="flex items-center justify-between py-1.5 pl-2 border-b border-slate-400">
                <div className="grid grid-cols-12 w-full items-center">
                  <span className="col-span-4 sm:col-span-3">3. Keluarga</span>
                  <span className="col-span-8 sm:col-span-9 text-slate-700">
                    ({slip.anak_snapshot > 0 ? `${slip.anak_snapshot} Anak` : ' Anak'})
                  </span>
                </div>
                <div className="font-mono tabular-nums shrink-0 pl-4">
                  {formatRupiah(slip.nominal_anak)}
                </div>
              </div>
            </div>

            {/* Harian */}
            <div className="pt-4">
              <div className="font-bold">Harian :</div>
              <div className="flex items-center justify-between py-2 pl-2">
                <div className="text-slate-800">
                  {slip.harian_snapshot
                    ? `${slip.harian_snapshot} (${slip.jml_harian} x)`
                    : slip.dapukan_snapshot || '-'}
                </div>
                <div className="font-mono tabular-nums">
                  {formatRupiah(slip.nominal_harian)}
                </div>
              </div>
            </div>

            {/* Total Footer */}
            <div className="mt-4 bg-slate-950 text-white px-4 py-2 flex items-center justify-between font-bold text-base">
              <span>Total</span>
              <span className="font-mono tabular-nums">{formatRupiah(slip.total)}</span>
            </div>

            <div className="px-4 py-2 border-b-2 border-slate-900 flex items-center justify-between font-bold text-sm">
              <span>{slip.via_snapshot}</span>
              <span className="font-mono tabular-nums">{formatRupiah(slip.total)}</span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
