import type {
  KesejahteraanAllFormulas,
  KesejahteraanBulanan,
  Petugas,
} from '../types.ts';

export function formatRupiah(value: number): string {
  if (!value || Math.round(value) === 0) return '-';
  return new Intl.NumberFormat('id-ID').format(Math.round(value));
}

export function formatRupiahFull(value: number): string {
  return 'Rp ' + new Intl.NumberFormat('id-ID').format(Math.round(value || 0));
}

export function formatTanggalID(isoDate: string): string {
  if (!isoDate) return '-';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function formatPeriodeLabel(periode: string): string {
  const [y, m] = periode.split('-').map(Number);
  const bulan = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  if (!y || !m || m < 1 || m > 12) return periode;
  return `${bulan[m - 1]} ${y}`;
}

/**
 * Menghitung lama masa bakti dalam bulan dari tanggal masuk terhadap periode YYYY-MM.
 * Referensi perhitungan sesuai kalender siklus pesantren (+2 bulan berjalan terhadap awal masuk).
 */
export function hitungLamaMasaBakti(masukIso: string, periode: string): number {
  if (!masukIso || !periode) return 0;
  const [mY, mM] = masukIso.split('-').map(Number);
  const [pY, pM] = periode.split('-').map(Number);
  if (!mY || !mM || !pY || !pM) return 0;
  const diff = (pY - mY) * 12 + (pM - mM) + 2;
  return Math.max(0, diff);
}

export interface HitungKesejahteraanInput {
  petugas: Petugas;
  periode: string;
  formulas: KesejahteraanAllFormulas;
  jml_ngajar: number;
  persen_pendampingan: number;
  jml_pendampingan?: number;
  jml_tim_kurikulum: number;
  jml_tim_kesiswaan: number;
  jml_harian: number;
  lama_masa_bakti?: number;
  status_override?: string;
  dapukan_override?: string;
  harian_override?: string;
  tim_kurikulum_override?: string;
  tim_kesiswaan_override?: string;
  istri_override?: number;
  anak_override?: number;
  is_manual?: boolean;
}

export function hitungKesejahteraanPetugas(
  input: HitungKesejahteraanInput,
): KesejahteraanBulanan {
  const { petugas, periode, formulas } = input;
  const { config, statusList, dapukanList, harianList, timKurikulumList, timKesiswaanList } = formulas;
  const umr = config.umr;

  const statusSnap = input.status_override ?? petugas.status;
  const dapukanSnap = input.dapukan_override ?? petugas.dapukan;
  const harianSnap = input.harian_override ?? petugas.harian;
  const timKurSnap = input.tim_kurikulum_override ?? petugas.tim_kurikulum;
  const timKesSnap = input.tim_kesiswaan_override ?? petugas.tim_kesiswaan;
  const istriSnap = input.istri_override ?? petugas.istri;
  const anakSnap = input.anak_override ?? petugas.anak;

  const statusRule = statusList.find(
    (s) => s.nama.toLowerCase() === statusSnap.trim().toLowerCase(),
  );
  const dapukanRule = dapukanList.find(
    (d) => d.nama.toLowerCase() === dapukanSnap.trim().toLowerCase(),
  );
  const harianRule = harianList.find(
    (h) => h.nama.toLowerCase() === harianSnap.trim().toLowerCase(),
  );
  const timKurRule = timKurikulumList.find(
    (t) => t.nama.toLowerCase() === timKurSnap.trim().toLowerCase(),
  );
  const timKesRule = timKesiswaanList.find(
    (t) => t.nama.toLowerCase() === timKesSnap.trim().toLowerCase(),
  );

  const nominal_status = statusRule ? Math.round((statusRule.persentase / 100) * umr) : 0;
  const nominal_dapukan = dapukanRule ? Math.round((dapukanRule.persen_dapukan / 100) * umr) : 0;

  const jml_ngajar = Math.max(0, Number(input.jml_ngajar) || 0);
  const nominal_ngajar = dapukanRule
    ? Math.round(jml_ngajar * (dapukanRule.persen_ngajar / 100) * umr)
    : 0;

  const targetPendampingan =
    petugas.jk === 'P' ? config.target_pendampingan_p : config.target_pendampingan_l;
  const persen_pendampingan = Math.max(0, Number(input.persen_pendampingan) || 0);
  const jml_pendampingan =
    input.jml_pendampingan !== undefined
      ? Math.max(0, Number(input.jml_pendampingan) || 0)
      : Math.round((persen_pendampingan / 100) * targetPendampingan);

  const nominal_pendampingan = dapukanRule
    ? Math.round(jml_pendampingan * (dapukanRule.persen_pendampingan / 100) * umr)
    : 0;

  const jml_tim_kurikulum = Math.max(0, Number(input.jml_tim_kurikulum) || 0);
  const nominal_tim_kurikulum = timKurRule
    ? Math.round(jml_tim_kurikulum * (timKurRule.persentase / 100) * umr)
    : 0;

  const jml_tim_kesiswaan = Math.max(0, Number(input.jml_tim_kesiswaan) || 0);
  const nominal_tim_kesiswaan = timKesRule
    ? Math.round(jml_tim_kesiswaan * (timKesRule.persentase / 100) * umr)
    : 0;

  const jml_harian = Math.max(0, Number(input.jml_harian) || 0);
  const nominal_harian = harianRule ? Math.round(jml_harian * harianRule.nominal_harian) : 0;

  const isStruktural = statusSnap.trim().toLowerCase() === 'struktural';
  const lama_masa_bakti =
    input.lama_masa_bakti !== undefined
      ? Math.max(0, Number(input.lama_masa_bakti) || 0)
      : hitungLamaMasaBakti(petugas.masuk, periode);

  const masaBaktiEligible = isStruktural && lama_masa_bakti > config.min_bulan_masa_bakti;
  const nominal_masa_bakti = masaBaktiEligible
    ? Math.round(
        (lama_masa_bakti - config.min_bulan_masa_bakti) *
          (config.persen_masa_bakti / 100) *
          umr,
      )
    : 0;

  const nominal_istri = isStruktural
    ? Math.round(istriSnap * (config.persen_istri / 100) * umr)
    : 0;
  const nominal_anak = isStruktural
    ? Math.round(anakSnap * (config.persen_anak / 100) * umr)
    : 0;

  const total =
    nominal_dapukan +
    nominal_status +
    nominal_ngajar +
    nominal_pendampingan +
    nominal_tim_kurikulum +
    nominal_tim_kesiswaan +
    nominal_masa_bakti +
    nominal_istri +
    nominal_anak +
    nominal_harian;

  return {
    periode,
    petugas_id: petugas.id,
    nama: petugas.nama,
    no_urut: petugas.no_urut,
    jk: petugas.jk,
    status_snapshot: statusSnap,
    dapukan_snapshot: dapukanSnap,
    harian_snapshot: harianSnap,
    tim_kurikulum_snapshot: timKurSnap,
    tim_kesiswaan_snapshot: timKesSnap,
    via_snapshot: petugas.via,
    istri_snapshot: istriSnap,
    anak_snapshot: anakSnap,
    jml_ngajar,
    persen_pendampingan,
    jml_pendampingan,
    jml_tim_kurikulum,
    jml_tim_kesiswaan,
    jml_harian,
    lama_masa_bakti,
    nominal_dapukan,
    nominal_status,
    nominal_ngajar,
    nominal_pendampingan,
    nominal_tim_kurikulum,
    nominal_tim_kesiswaan,
    nominal_masa_bakti,
    nominal_istri,
    nominal_anak,
    nominal_harian,
    total,
    is_manual: Boolean(input.is_manual),
  };
}

/**
 * Menghasilkan daftar tanggal siklus bulanan dari tanggal 26 bulan sebelumnya s/d 25 bulan terpilih.
 */
export function getSiklusBulananDates(periode: string): { iso: string; label: string }[] {
  const [year, month] = periode.split('-').map(Number);
  if (!year || !month) return [];
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate();

  const dates: { iso: string; label: string }[] = [];
  for (let d = 26; d <= daysInPrevMonth; d++) {
    dates.push({
      iso: `${prevYear}-${String(prevMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      label: String(d),
    });
  }
  for (let d = 1; d <= 25; d++) {
    dates.push({
      iso: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      label: String(d),
    });
  }
  return dates;
}
