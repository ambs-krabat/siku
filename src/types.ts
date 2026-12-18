export type UserRole = 'Administrator' | 'Viewer' | 'Petugas';

export type ViaPembayaran = 'TF' | 'Cash';
export type JenisKelamin = 'L' | 'P';
export type StatusPegawai = 'Struktural' | 'Fungsional' | 'Nothing' | 'Harian';
export type PresensiStatus = 'Sudah' | 'Absen' | 'Izin';
export type BidangKegiatan = 'Kesiswaan' | 'Kurikulum';
export type KategoriKegiatan = 'Pokok' | 'Tambahan';

export interface Petugas {
  id: number;
  no_urut: number;
  username: string;
  has_password: boolean;
  role: UserRole;
  nama: string;
  via: ViaPembayaran;
  jk: JenisKelamin;
  masuk: string; // YYYY-MM-DD
  status: StatusPegawai;
  dapukan: string;
  harian: string;
  tim_kurikulum: string;
  tim_kesiswaan: string;
  istri: number;
  anak: number;
  ikut_presensi: boolean;
  aktif: boolean;
}

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  nama: string;
  petugas?: Petugas;
}

export interface Kegiatan {
  id: number;
  bidang: BidangKegiatan;
  kategori: KategoriKegiatan;
  nama: string;
  urutan: number;
  aktif: boolean;
}

export interface PresensiRecord {
  id: number;
  petugas_id: number;
  kegiatan_id: number;
  tanggal: string;
  status: PresensiStatus;
  keterangan: string;
  updated_by: number | null;
  updated_at: string;
}

export interface KesejahteraanConfig {
  umr: number;
  target_pendampingan_l: number;
  target_pendampingan_p: number;
  persen_istri: number;
  persen_anak: number;
  persen_masa_bakti: number;
  min_bulan_masa_bakti: number;
}

export interface RumusStatus {
  id: number;
  nama: string;
  persentase: number;
  urutan: number;
}

export interface RumusDapukan {
  id: number;
  nama: string;
  persen_dapukan: number;
  persen_ngajar: number;
  persen_pendampingan: number;
  urutan: number;
}

export interface RumusHarian {
  id: number;
  nama: string;
  nominal_harian: number;
  default_jumlah: number;
  urutan: number;
}

export interface RumusTimKurikulum {
  id: number;
  nama: string;
  persentase: number;
  default_jumlah: number;
  urutan: number;
}

export interface RumusTimKesiswaan {
  id: number;
  nama: string;
  persentase: number;
  default_jumlah: number;
  urutan: number;
}

export interface KesejahteraanAllFormulas {
  config: KesejahteraanConfig;
  statusList: RumusStatus[];
  dapukanList: RumusDapukan[];
  harianList: RumusHarian[];
  timKurikulumList: RumusTimKurikulum[];
  timKesiswaanList: RumusTimKesiswaan[];
}

export interface KesejahteraanBulanan {
  id?: number;
  periode: string; // YYYY-MM
  petugas_id: number;
  nama?: string;
  no_urut?: number;
  jk?: JenisKelamin;
  status_snapshot: string;
  dapukan_snapshot: string;
  harian_snapshot: string;
  tim_kurikulum_snapshot: string;
  tim_kesiswaan_snapshot: string;
  via_snapshot: ViaPembayaran;
  istri_snapshot: number;
  anak_snapshot: number;
  jml_ngajar: number;
  persen_pendampingan: number;
  jml_pendampingan: number;
  jml_tim_kurikulum: number;
  jml_tim_kesiswaan: number;
  jml_harian: number;
  lama_masa_bakti: number;
  nominal_dapukan: number;
  nominal_status: number;
  nominal_ngajar: number;
  nominal_pendampingan: number;
  nominal_tim_kurikulum: number;
  nominal_tim_kesiswaan: number;
  nominal_masa_bakti: number;
  nominal_istri: number;
  nominal_anak: number;
  nominal_harian: number;
  total: number;
  is_manual: boolean;
  updated_at?: string;
}
