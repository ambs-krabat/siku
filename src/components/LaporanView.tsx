import { useEffect, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type { AuthUser, Kegiatan, Petugas } from '../types.ts';

interface LaporanSummary {
  totalSlot: number;
  totalTercatat: number;
  sudah: number;
  tidak: number;
  belum: number;
  izin: number;
}

interface HarianRow {
  tanggal: string;
  petugas_id: number;
  petugas_nama: string;
  kegiatan_id: number;
  kegiatan_nama: string;
  bidang: string;
  status_kode: 'S' | 'T' | 'I';
  status_label: 'Sudah' | 'Tidak' | 'Izin';
  tercatat: boolean;
  keterangan: string;
}

interface BulananRow {
  petugas_id: number;
  petugas_nama: string;
  kegiatan_id: number;
  kegiatan_nama: string;
  bidang: string;
  cells: Array<'' | 'S' | 'T' | 'I'>;
  jumlahSudah: number;
  jumlahTidak: number;
  jumlahIzin: number;
}

type LaporanResponse =
  | {
      periodeType: 'harian';
      tanggal: string;
      summary: LaporanSummary;
      rows: HarianRow[];
    }
  | {
      periodeType: 'bulanan';
      bulan: string;
      dates: Array<{ iso: string; label: string }>;
      summary: LaporanSummary;
      rows: BulananRow[];
    };

interface LaporanViewProps {
  user: AuthUser;
}

export function LaporanView({ user }: LaporanViewProps) {
  const isPetugas = user.role === 'Petugas';

  const [periodeType, setPeriodeType] = useState<'harian' | 'bulanan'>('bulanan');
  const [tanggal, setTanggal] = useState('2026-12-10');
  const [bulan, setBulan] = useState('2026-12');
  const [petugasId, setPetugasId] = useState<string>(isPetugas ? String(user.id) : 'all');
  const [kegiatanId, setKegiatanId] = useState<string>('all');

  const [petugasList, setPetugasList] = useState<Petugas[]>([]);
  const [kegiatanList, setKegiatanList] = useState<Kegiatan[]>([]);
  const [report, setReport] = useState<LaporanResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function fetchReport(
    pType = periodeType,
    tgl = tanggal,
    bln = bulan,
    pId = petugasId,
    kId = kegiatanId,
  ) {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        periode_type: pType,
        tanggal: tgl,
        bulan: bln,
        petugas_id: isPetugas ? String(user.id) : pId,
        kegiatan_id: kId,
      });
      const res = await apiFetch<LaporanResponse>(`/api/laporan?${params.toString()}`);
      setReport(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat laporan.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<Petugas[]>('/api/petugas'),
      apiFetch<Kegiatan[]>('/api/kegiatan'),
    ])
      .then(([pRows, kRows]) => {
        if (!active) return;
        setPetugasList(pRows.filter((p) => p.role === 'Petugas' && p.ikut_presensi && p.aktif));
        setKegiatanList(kRows.filter((k) => k.aktif));
        void fetchReport('bulanan', tanggal, bulan, isPetugas ? String(user.id) : 'all', 'all');
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Gagal memuat filter laporan.');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [user.id, isPetugas]);

  function handleExportCsv() {
    if (!report) return;
    const lines: string[] = [];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

    if (report.periodeType === 'harian') {
      lines.push(['No', 'Tanggal', 'Nama Petugas', 'Kegiatan', 'Status', 'Keterangan'].map(esc).join(','));
      report.rows.forEach((r, idx) => {
        lines.push([idx + 1, r.tanggal, r.petugas_nama, r.kegiatan_nama, r.status_kode, r.keterangan].map(esc).join(','));
      });
    } else {
      const header = [
        'No',
        'Nama Petugas',
        'Kegiatan',
        ...report.dates.map((d) => d.label),
        'Jumlah Sudah',
        'Jumlah Tidak',
        'Jumlah Izin',
      ];
      lines.push(header.map(esc).join(','));
      report.rows.forEach((r, idx) => {
        lines.push(
          [
            idx + 1,
            r.petugas_nama,
            r.kegiatan_nama,
            ...r.cells,
            r.jumlahSudah,
            r.jumlahTidak,
            r.jumlahIzin,
          ]
            .map(esc)
            .join(','),
        );
      });
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      report.periodeType === 'harian'
        ? `laporan_presensi_harian_${report.tanggal}.csv`
        : `laporan_presensi_bulanan_${report.bulan}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header & Filters matching Page 3 screenshot */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Laporan & Rekapitulasi Presensi
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter laporan berdasarkan tanggal/bulan (siklus 26 s/d 25), petugas, atau jenis kegiatan. Belum absen dihitung Tidak.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!report}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak</span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              PERIODE LAPORAN
            </label>
            <select
              value={periodeType}
              onChange={(e) => setPeriodeType(e.target.value as 'harian' | 'bulanan')}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="bulanan">Bulanan (Per Bulan)</option>
              <option value="harian">Harian (Per Tanggal)</option>
            </select>
          </div>

          {periodeType === 'bulanan' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                PILIH BULAN
              </label>
              <input
                type="month"
                value={bulan}
                onChange={(e) => setBulan(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
              />
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                PILIH TANGGAL
              </label>
              <input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              NAMA PETUGAS
            </label>
            {isPetugas ? (
              <div className="px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg text-slate-800 truncate">
                {user.nama}
              </div>
            ) : (
              <select
                value={petugasId}
                onChange={(e) => setPetugasId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">-- Semua Petugas --</option>
                {petugasList.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.nama}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              NAMA KEGIATAN
            </label>
            <select
              value={kegiatanId}
              onChange={(e) => setKegiatanId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">-- Semua Kegiatan --</option>
              {kegiatanList.map((k) => (
                <option key={k.id} value={String(k.id)}>
                  {k.nama}
                </option>
              ))}
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={() => void fetchReport()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              <span>Tampilkan Laporan</span>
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
        <div className="h-80 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : report ? (
        <div className="space-y-6">
          {/* 4-Card Rekapitulasi Strip matching Page 4 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-100/80 border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-600">Total Tercatat</div>
              <div className="mt-1 text-2xl font-bold text-slate-900 font-mono tabular-nums">
                {report.summary.totalTercatat}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                dari {report.summary.totalSlot} slot kegiatan
              </div>
            </div>

            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
              <div className="text-xs font-medium text-emerald-800">Status: Sudah</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {report.summary.sudah}
              </div>
            </div>

            <div className="bg-red-50/70 border border-red-200 rounded-xl p-4">
              <div className="text-xs font-medium text-red-800">Status: Tidak / Belum</div>
              <div className="mt-1 text-2xl font-bold text-red-700 font-mono tabular-nums">
                {report.summary.tidak}
              </div>
              <div className="text-[11px] text-red-600 mt-0.5 tabular-nums">
                termasuk {report.summary.belum} belum absen
              </div>
            </div>

            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
              <div className="text-xs font-medium text-amber-800">Status: Izin</div>
              <div className="mt-1 text-2xl font-bold text-amber-700 font-mono tabular-nums">
                {report.summary.izin}
              </div>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 print-sheet">
            {report.periodeType === 'harian' ? (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2.5 px-3">No</th>
                      <th className="py-2.5 px-3">Tanggal</th>
                      <th className="py-2.5 px-3">Nama Petugas</th>
                      <th className="py-2.5 px-3">Kegiatan</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((r, idx) => (
                      <tr key={`${r.petugas_id}-${r.kegiatan_id}`} className="hover:bg-slate-50">
                        <td className="py-2 px-3 font-mono tabular-nums text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-3 font-mono tabular-nums whitespace-nowrap">
                          {r.tanggal}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 whitespace-nowrap">
                          {r.petugas_nama}
                        </td>
                        <td className="py-2 px-3 text-slate-800">{r.kegiatan_nama}</td>
                        <td className="py-2 px-3 text-center font-semibold">
                          <span
                            className={
                              r.status_kode === 'S'
                                ? 'text-emerald-700'
                                : r.status_kode === 'I'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }
                          >
                            {r.status_kode} ({r.status_label})
                          </span>
                        </td>
                        <td className="py-2 px-3 text-slate-600">{r.keterangan || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-2 px-2 sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                        No
                      </th>
                      <th className="py-2 px-3 sticky left-8 bg-slate-50 z-10 border-r border-slate-200 whitespace-nowrap">
                        Nama Petugas
                      </th>
                      <th className="py-2 px-3 border-r border-slate-200 whitespace-nowrap">
                        Kegiatan
                      </th>
                      {report.dates.map((d) => (
                        <th
                          key={d.iso}
                          title={d.iso}
                          className="py-2 px-1.5 text-center font-mono tabular-nums border-r border-slate-100 min-w-[26px]"
                        >
                          {d.label}
                        </th>
                      ))}
                      <th className="py-2 px-2 text-right whitespace-nowrap bg-emerald-50/70 text-emerald-800">
                        Sudah
                      </th>
                      <th className="py-2 px-2 text-right whitespace-nowrap bg-red-50/70 text-red-800">
                        Tidak
                      </th>
                      <th className="py-2 px-2 text-right whitespace-nowrap bg-amber-50/70 text-amber-800">
                        Izin
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((r, idx) => (
                      <tr key={`${r.petugas_id}-${r.kegiatan_id}`} className="hover:bg-slate-50">
                        <td className="py-1.5 px-2 font-mono tabular-nums text-slate-500 sticky left-0 bg-white border-r border-slate-200">
                          {idx + 1}
                        </td>
                        <td className="py-1.5 px-3 font-medium text-slate-900 whitespace-nowrap sticky left-8 bg-white border-r border-slate-200">
                          {r.petugas_nama}
                        </td>
                        <td className="py-1.5 px-3 text-slate-700 whitespace-nowrap border-r border-slate-200">
                          {r.kegiatan_nama}
                        </td>
                        {r.cells.map((c, cIdx) => (
                          <td
                            key={cIdx}
                            className={`py-1.5 px-1 text-center font-mono font-semibold border-r border-slate-100 ${
                              c === 'S'
                                ? 'text-emerald-700 bg-emerald-50/40'
                                : c === 'I'
                                  ? 'text-amber-700 bg-amber-50/40'
                                  : c === 'T'
                                    ? 'text-red-700 bg-red-50/40'
                                    : 'text-slate-300'
                            }`}
                          >
                            {c}
                          </td>
                        ))}
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-emerald-700">
                          {r.jumlahSudah}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-red-700">
                          {r.jumlahTidak}
                        </td>
                        <td className="py-1.5 px-2 text-right font-mono tabular-nums font-semibold text-amber-700">
                          {r.jumlahIzin}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
