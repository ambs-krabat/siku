import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  ClipboardList,
  FileSpreadsheet,
  Receipt,
  Users,
  Wallet,
} from 'lucide-react';
import { apiFetch } from '../api/client.ts';
import type { AuthUser } from '../types.ts';
import { formatPeriodeLabel, formatRupiahFull, formatTanggalID } from '../utils/welfare.ts';

interface DashboardData {
  totalPetugasAktif: number;
  totalSemuaPetugas: number;
  totalKegiatan: number;
  today: string;
  currentPeriode: string;
  presensiHariIni: Array<{ status: string; c: number }>;
  totalAnggaranBulan: number;
  recentPresensi: Array<{
    id: number;
    tanggal: string;
    status: string;
    keterangan: string;
    petugas_nama: string;
    kegiatan_nama: string;
    bidang: string;
  }>;
}

export type ActiveTab =
  | 'dashboard'
  | 'petugas'
  | 'presensi'
  | 'laporan'
  | 'kesejahteraan'
  | 'slip';

interface DashboardViewProps {
  user: AuthUser;
  onNavigate: (tab: ActiveTab) => void;
}

export function DashboardView({ user, onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<DashboardData>('/api/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-6 bg-white border border-red-200 rounded-xl text-sm text-red-700">
        {error || 'Data dashboard tidak tersedia.'}
      </div>
    );
  }

  const sudahHariIni = data.presensiHariIni.find((x) => x.status === 'Sudah')?.c ?? 0;
  const izinHariIni = data.presensiHariIni.find((x) => x.status === 'Izin')?.c ?? 0;
  const absenHariIni = data.presensiHariIni.find((x) => x.status === 'Absen')?.c ?? 0;

  const workflowSteps: Array<{
    step: string;
    title: string;
    desc: string;
    tab: ActiveTab;
    actionLabel: string;
    visible: boolean;
  }> = [
    {
      step: '01',
      title: 'Kelola Data Petugas & Akun',
      desc:
        user.role === 'Petugas'
          ? 'Perbarui biodata pribadi, keluarga (istri/anak), serta username & password akun Anda.'
          : 'Kelola 29 pembina, 9 tenaga harian, akun Viewer, username/password, status, dapukan, dan tim.',
      tab: 'petugas',
      actionLabel: user.role === 'Petugas' ? 'Biodata Saya' : 'Buka Data Petugas',
      visible: true,
    },
    {
      step: '02',
      title: 'Presensi Kegiatan Pembina',
      desc:
        user.role === 'Petugas'
          ? 'Isi presensi mandiri per tanggal untuk kegiatan Kesiswaan & Kurikulum. Data tersimpan otomatis terkunci.'
          : 'Catat atau perbarui presensi secara Kolektif per petugas maupun Per-Kegiatan untuk 24 Kesiswaan & 12 Kurikulum.',
      tab: 'presensi',
      actionLabel: 'Isi Presensi',
      visible: true,
    },
    {
      step: '03',
      title: 'Laporan Kegiatan Harian & Bulanan',
      desc: 'Pantau rekap Sudah, Tidak (termasuk belum absen), dan Izin pada siklus tanggal 26 s/d 25 dengan Export CSV & Cetak.',
      tab: 'laporan',
      actionLabel: 'Lihat Laporan',
      visible: true,
    },
    {
      step: '04',
      title: 'Rumus & Perhitungan Kesejahteraan',
      desc: 'Atur UMR, persentase Status, Dapukan, Ngajar, Pendampingan, Harian, Tim, Tunjangan Keluarga & Masa Bakti (>36 bulan).',
      tab: 'kesejahteraan',
      actionLabel: 'Buka Rumus',
      visible: user.role !== 'Petugas',
    },
    {
      step: '05',
      title: 'Laporan Kesejahteraan (Slip Ukhro)',
      desc: 'Tampilkan dan cetak Slip Ukhro resmi Pondok Pesantren Al Amaanah berdasarkan periode bulan dan nama petugas.',
      tab: 'slip',
      actionLabel: 'Lihat Slip Ukhro',
      visible: true,
    },
  ];

  return (
    <div className="space-y-8">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>{user.role === 'Petugas' ? 'Status Kepegawaian' : 'Petugas Terdaftar'}</span>
            <Users className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {user.role === 'Petugas' ? user.petugas?.status ?? 'Petugas' : `${data.totalPetugasAktif} Pembina`}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {user.role === 'Petugas'
              ? `${user.petugas?.dapukan || '-'} · VIA ${user.petugas?.via || 'TF'}`
              : `Total ${data.totalSemuaPetugas} termasuk tenaga harian`}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Daftar Kegiatan Aktif</span>
            <ClipboardList className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {data.totalKegiatan} Kegiatan
          </div>
          <p className="mt-1 text-xs text-slate-500">
            24 Kesiswaan · 12 Kurikulum
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Presensi Hari Ini ({formatTanggalID(data.today)})</span>
            <CalendarCheck className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-700 tabular-nums">
            {sudahHariIni} Sudah
          </div>
          <p className="mt-1 text-xs text-slate-500 tabular-nums">
            {izinHariIni} Izin · {absenHariIni} Absen
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              {user.role === 'Petugas'
                ? `Ukhro (${formatPeriodeLabel(data.currentPeriode)})`
                : `Total Ukhro (${formatPeriodeLabel(data.currentPeriode)})`}
            </span>
            <Wallet className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900 font-mono tabular-nums">
            {formatRupiahFull(data.totalAnggaranBulan)}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {user.role === 'Petugas'
              ? `Pembayaran via ${user.petugas?.via ?? 'TF'}`
              : 'Akumulasi seluruh petugas periode ini'}
          </p>
        </div>
      </div>

      {/* Step-by-step Workflow & Recent Activity */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Alur Kerja & Langkah Penggunaan SIKKU-AMBS
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Panduan berurutan pengelolaan kegiatan dan kesejahteraan ukhro
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100">
            {workflowSteps
              .filter((s) => s.visible)
              .map((item) => (
                <div
                  key={item.step}
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5">
                    <span className="font-mono text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1 shrink-0">
                      {item.step}
                    </span>
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(item.tab)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                  >
                    <span>{item.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Aktivitas Presensi Terbaru
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Catatan presensi terakhir yang masuk ke sistem
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('laporan')}
              className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap"
            >
              Semua Laporan
            </button>
          </div>

          {data.recentPresensi.length === 0 ? (
            <div className="py-10 text-center">
              <FileSpreadsheet className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-600">Belum ada presensi tercatat.</p>
              <button
                type="button"
                onClick={() => onNavigate('presensi')}
                className="mt-3 px-4 py-2 text-xs font-semibold bg-emerald-700 text-white rounded-lg hover:bg-emerald-800"
              >
                Catat Presensi Pertama
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.recentPresensi.map((row) => (
                <div key={row.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {row.kegiatan_nama}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 truncate">
                      {row.petugas_nama} · {row.bidang} · {formatTanggalID(row.tanggal)}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded shrink-0 ${
                      row.status === 'Sudah'
                        ? 'text-emerald-800 bg-emerald-50 border border-emerald-200'
                        : row.status === 'Izin'
                          ? 'text-amber-800 bg-amber-50 border border-amber-200'
                          : 'text-red-800 bg-red-50 border border-red-200'
                    }`}
                  >
                    {row.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Slip Kesejahteraan Periode {formatPeriodeLabel(data.currentPeriode)}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('slip')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
            >
              <Receipt className="w-3.5 h-3.5" />
              <span>Buka Slip Ukhro</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
