import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  KesejahteraanAllFormulas,
  Petugas,
} from '../src/types.ts';
import { hitungKesejahteraanPetugas } from '../src/utils/welfare.ts';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'sikku_ambs.db');
export const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      no_urut INTEGER NOT NULL DEFAULT 0,
      username TEXT NOT NULL UNIQUE,
      password_hash TEXT,
      role TEXT NOT NULL CHECK (role IN ('Administrator', 'Viewer', 'Petugas')),
      nama TEXT NOT NULL,
      via TEXT NOT NULL DEFAULT 'TF' CHECK (via IN ('TF', 'Cash')),
      jk TEXT NOT NULL DEFAULT 'L' CHECK (jk IN ('L', 'P')),
      masuk TEXT NOT NULL DEFAULT '2026-01-01',
      status TEXT NOT NULL DEFAULT 'Struktural' CHECK (status IN ('Struktural', 'Fungsional', 'Nothing', 'Harian')),
      dapukan TEXT NOT NULL DEFAULT '',
      harian TEXT NOT NULL DEFAULT '',
      tim_kurikulum TEXT NOT NULL DEFAULT '',
      tim_kesiswaan TEXT NOT NULL DEFAULT '',
      istri INTEGER NOT NULL DEFAULT 0,
      anak INTEGER NOT NULL DEFAULT 0,
      ikut_presensi INTEGER NOT NULL DEFAULT 1,
      aktif INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS kegiatan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bidang TEXT NOT NULL CHECK (bidang IN ('Kesiswaan', 'Kurikulum')),
      kategori TEXT NOT NULL CHECK (kategori IN ('Pokok', 'Tambahan')),
      nama TEXT NOT NULL,
      urutan INTEGER NOT NULL DEFAULT 1,
      aktif INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS presensi (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      petugas_id INTEGER NOT NULL,
      kegiatan_id INTEGER NOT NULL,
      tanggal TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('Sudah', 'Absen', 'Izin')),
      keterangan TEXT NOT NULL DEFAULT '',
      updated_by INTEGER,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (petugas_id, kegiatan_id, tanggal),
      FOREIGN KEY (petugas_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (kegiatan_id) REFERENCES kegiatan(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS kesejahteraan_config (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      umr INTEGER NOT NULL DEFAULT 2797178,
      target_pendampingan_l INTEGER NOT NULL DEFAULT 350,
      target_pendampingan_p INTEGER NOT NULL DEFAULT 450,
      persen_istri REAL NOT NULL DEFAULT 5,
      persen_anak REAL NOT NULL DEFAULT 3,
      persen_masa_bakti REAL NOT NULL DEFAULT 0.2,
      min_bulan_masa_bakti INTEGER NOT NULL DEFAULT 36
    );

    CREATE TABLE IF NOT EXISTS rumus_status (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      persentase REAL NOT NULL DEFAULT 0,
      urutan INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rumus_dapukan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      persen_dapukan REAL NOT NULL DEFAULT 0,
      persen_ngajar REAL NOT NULL DEFAULT 0,
      persen_pendampingan REAL NOT NULL DEFAULT 0,
      urutan INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rumus_harian (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      nominal_harian INTEGER NOT NULL DEFAULT 0,
      default_jumlah INTEGER NOT NULL DEFAULT 30,
      urutan INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rumus_tim_kurikulum (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      persentase REAL NOT NULL DEFAULT 0,
      default_jumlah INTEGER NOT NULL DEFAULT 1,
      urutan INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS rumus_tim_kesiswaan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nama TEXT NOT NULL UNIQUE,
      persentase REAL NOT NULL DEFAULT 0,
      default_jumlah INTEGER NOT NULL DEFAULT 1,
      urutan INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS kesejahteraan_bulanan (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      periode TEXT NOT NULL,
      petugas_id INTEGER NOT NULL,
      status_snapshot TEXT NOT NULL DEFAULT '',
      dapukan_snapshot TEXT NOT NULL DEFAULT '',
      harian_snapshot TEXT NOT NULL DEFAULT '',
      tim_kurikulum_snapshot TEXT NOT NULL DEFAULT '',
      tim_kesiswaan_snapshot TEXT NOT NULL DEFAULT '',
      via_snapshot TEXT NOT NULL DEFAULT 'TF',
      istri_snapshot INTEGER NOT NULL DEFAULT 0,
      anak_snapshot INTEGER NOT NULL DEFAULT 0,
      jml_ngajar INTEGER NOT NULL DEFAULT 0,
      persen_pendampingan REAL NOT NULL DEFAULT 0,
      jml_pendampingan INTEGER NOT NULL DEFAULT 0,
      jml_tim_kurikulum INTEGER NOT NULL DEFAULT 0,
      jml_tim_kesiswaan INTEGER NOT NULL DEFAULT 0,
      jml_harian INTEGER NOT NULL DEFAULT 0,
      lama_masa_bakti INTEGER NOT NULL DEFAULT 0,
      nominal_dapukan INTEGER NOT NULL DEFAULT 0,
      nominal_status INTEGER NOT NULL DEFAULT 0,
      nominal_ngajar INTEGER NOT NULL DEFAULT 0,
      nominal_pendampingan INTEGER NOT NULL DEFAULT 0,
      nominal_tim_kurikulum INTEGER NOT NULL DEFAULT 0,
      nominal_tim_kesiswaan INTEGER NOT NULL DEFAULT 0,
      nominal_masa_bakti INTEGER NOT NULL DEFAULT 0,
      nominal_istri INTEGER NOT NULL DEFAULT 0,
      nominal_anak INTEGER NOT NULL DEFAULT 0,
      nominal_harian INTEGER NOT NULL DEFAULT 0,
      total INTEGER NOT NULL DEFAULT 0,
      is_manual INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (periode, petugas_id),
      FOREIGN KEY (petugas_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const userCols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
  if (!userCols.some((c) => c.name === 'aktif')) {
    db.exec('ALTER TABLE users ADD COLUMN aktif INTEGER NOT NULL DEFAULT 1;');
  }
}

export function getAllFormulas(): KesejahteraanAllFormulas {
  const config = db
    .prepare('SELECT umr, target_pendampingan_l, target_pendampingan_p, persen_istri, persen_anak, persen_masa_bakti, min_bulan_masa_bakti FROM kesejahteraan_config WHERE id = 1')
    .get() as unknown as KesejahteraanAllFormulas['config'];

  const statusList = db
    .prepare('SELECT id, nama, persentase, urutan FROM rumus_status ORDER BY urutan ASC, id ASC')
    .all() as unknown as KesejahteraanAllFormulas['statusList'];

  const dapukanList = db
    .prepare('SELECT id, nama, persen_dapukan, persen_ngajar, persen_pendampingan, urutan FROM rumus_dapukan ORDER BY urutan ASC, id ASC')
    .all() as unknown as KesejahteraanAllFormulas['dapukanList'];

  const harianList = db
    .prepare('SELECT id, nama, nominal_harian, default_jumlah, urutan FROM rumus_harian ORDER BY urutan ASC, id ASC')
    .all() as unknown as KesejahteraanAllFormulas['harianList'];

  const timKurikulumList = db
    .prepare('SELECT id, nama, persentase, default_jumlah, urutan FROM rumus_tim_kurikulum ORDER BY urutan ASC, id ASC')
    .all() as unknown as KesejahteraanAllFormulas['timKurikulumList'];

  const timKesiswaanList = db
    .prepare('SELECT id, nama, persentase, default_jumlah, urutan FROM rumus_tim_kesiswaan ORDER BY urutan ASC, id ASC')
    .all() as unknown as KesejahteraanAllFormulas['timKesiswaanList'];

  return {
    config,
    statusList,
    dapukanList,
    harianList,
    timKurikulumList,
    timKesiswaanList,
  };
}

export function seedInitialData(): void {
  const userCountRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCountRow.cnt > 0) return;

  // 1. Seed Administrator & Viewer accounts (password_hash NULL until claimed/configured)
  const insertUser = db.prepare(`
    INSERT INTO users (
      no_urut, username, password_hash, role, nama, via, jk, masuk,
      status, dapukan, harian, tim_kurikulum, tim_kesiswaan, istri, anak, ikut_presensi, aktif
    ) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  insertUser.run(
    0, 'admin', 'Administrator', 'Administrator Pondok', 'TF', 'L', '2021-07-01',
    'Nothing', 'Administrator', '', '', '', 0, 0, 0
  );
  insertUser.run(
    0, 'viewer', 'Viewer', 'Viewer Pimpinan', 'TF', 'L', '2021-07-01',
    'Nothing', 'Viewer', '', '', '', 0, 0, 0
  );

  // 2. Seed 29 Pembina (Petugas) + 9 Tenaga Harian (Petugas Harian) from PDF Pages 1, 2, 7
  const pembinaSeed: Array<[
    number, string, string, string, string, string, string, string, string, string, string, number, number, number
  ]> = [
    [1, 'abdul.azis', 'Abdul Azis', 'TF', 'L', '2021-07-01', 'Struktural', 'Ketua Part', '', 'Wali Kelas', '', 1, 1, 1],
    [2, 'fathul.mubarok', 'Fathul Mubarok', 'TF', 'L', '2021-07-01', 'Fungsional', 'Guru Daerah', '', 'Wali Kelas', '', 1, 2, 1],
    [3, 'kastanto', 'Kastanto', 'TF', 'L', '2021-07-01', 'Fungsional', 'Guru Daerah', '', '', '', 1, 3, 1],
    [4, 'adiyasa.satyanagara', 'Adiyasa Satyanagara', 'TF', 'L', '2021-07-01', 'Struktural', 'Kesiswaan', '', '', 'Tim', 1, 0, 1],
    [5, 'dimas.pauzan', 'Dimas Pauzan Ripo Alamsah', 'TF', 'L', '2022-06-01', 'Struktural', 'Guru Pondok', '', 'Wali Kelas', '', 1, 0, 1],
    [6, 'ulin.nur', 'Ulin Nur Zaeni Cahyaningtyas', 'TF', 'P', '2022-06-01', 'Fungsional', 'Guru Kelompok', '', 'Asisten', '', 0, 0, 1],
    [7, 'agus.gunawan', 'Agus Gunawan', 'TF', 'L', '2023-02-01', 'Fungsional', 'Guru Kelompok', '', '', '', 1, 1, 1],
    [8, 'sulthan.nashrullah', 'Sulthan Nashrullah', 'TF', 'L', '2023-02-01', 'Struktural', 'Sekretaris Part', '', 'Wali Kelas', '', 1, 0, 1],
    [9, 'miftakur.royan', 'Miftakur Royan', 'TF', 'L', '2023-11-01', 'Struktural', 'Kurikulum', '', 'Wali Kelas', '', 0, 0, 1],
    [10, 'muhammad.hatta', 'Muhammad Hatta', 'TF', 'L', '2024-04-01', 'Struktural', 'Sarpras', '', '', '', 1, 1, 1],
    [11, 'rahardi', 'Rahardi', 'TF', 'L', '2024-08-24', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [12, 'ares.arifin', 'Ares Arifin', 'TF', 'L', '2025-01-06', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [13, 'fika.nissaul', 'Fika Nissaul Kayyis', 'TF', 'P', '2025-04-13', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [14, 'kana.ixzora', 'Kana Ixzora Harun', 'TF', 'P', '2025-04-13', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [15, 'oktama.ababil', 'Oktama Ababil', 'TF', 'L', '2025-07-01', 'Struktural', 'Pamong', '', 'Campuran', '', 0, 0, 1],
    [16, 'lusi.hidayati', 'Lusi Hidayati', 'TF', 'P', '2025-09-01', 'Struktural', 'Kesiswian', '', '', '', 0, 0, 1],
    [17, 'azka.linailir', 'Azka Linailir Rohmah', 'TF', 'P', '2025-10-06', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [18, 'nur.rohmatun', 'Nur Rohmatun Laili', 'TF', 'P', '2025-10-06', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [19, 'adindha.putri', 'Adindha Putri Ervina', 'TF', 'P', '2026-02-01', 'Fungsional', 'Guru Pondok', '', '', '', 0, 0, 1],
    [20, 'alvina.ainis', 'Alvina Ainis Silva', 'TF', 'P', '2026-03-02', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [21, 'febri.sofyan', 'Febri Sofyan Inzaghi', 'TF', 'L', '2026-03-02', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [22, 'puput.bunga', 'Puput Bunga Delima', 'TF', 'P', '2026-03-02', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [23, 'fattah.sabillah', 'Fattah Sabillah', 'TF', 'L', '2026-05-03', 'Struktural', 'Bendahara Part', '', 'Sekolah', '', 0, 0, 1],
    [24, 'alya.salsabila', 'Alya Salsabila', 'TF', 'P', '2026-07-13', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [25, 'ghina.alfiani', 'Ghina Alfiani Azizah', 'TF', 'P', '2026-09-01', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [26, 'yuan.aylisa', 'Yuan Aylisa Azzarin', 'TF', 'P', '2026-09-01', 'Struktural', 'Pamong', '', 'Pemantau', '', 0, 0, 1],
    [27, 'aris.hartanto', 'Aris Hartanto', 'Cash', 'L', '2021-07-01', 'Fungsional', 'Guru Daerah', '', '', '', 1, 2, 1],
    [28, 'chafidz.amirudin', 'Chafidz Amirudin', 'Cash', 'L', '2025-07-01', 'Fungsional', 'Guru Daerah', '', '', '', 1, 2, 1],
    [29, 'jihan.marga', 'Jihan Marga', 'Cash', 'L', '2026-09-01', 'Fungsional', 'Guru Kelompok', '', '', '', 0, 0, 1],
    // Tenaga Harian (No 30-38 from PDF Page 7)
    [30, 'husnul.hidayah', 'Husnul Hidayah', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Konsumsi', '', '', 0, 0, 0],
    [31, 'munawaroh', 'Munawaroh', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Konsumsi', '', '', 0, 0, 0],
    [32, 'puniyati', 'Puniyati', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Konsumsi', '', '', 0, 0, 0],
    [33, 'rujiyatun', 'Rujiyatun', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Konsumsi', '', '', 0, 0, 0],
    [34, 'surani', 'Surani', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Konsumsi', '', '', 0, 0, 0],
    [35, 'masak.nasi', 'Masak Nasi', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Nasi', '', '', 0, 0, 0],
    [36, 'supardi.karangsono', 'Supardi (Karangsono)', 'Cash', 'L', '2024-01-01', 'Nothing', '', 'Kebersihan 1', '', '', 0, 0, 0],
    [37, 'heri.kuswanto', 'Heri Kuswanto (Ngamban)', 'Cash', 'L', '2024-01-01', 'Nothing', '', 'Kebersihan 2', '', '', 0, 0, 0],
    [38, 'fatimah.kebersihan', 'Fatimah', 'Cash', 'P', '2024-01-01', 'Nothing', '', 'Kebersihan Putri', '', '', 0, 0, 0],
  ];

  for (const row of pembinaSeed) {
    insertUser.run(
      row[0], row[1], 'Petugas', row[2], row[3], row[4], row[5],
      row[6], row[7], row[8], row[9], row[10], row[11], row[12], row[13]
    );
  }

  // 3. Seed Kegiatan (24 Kesiswaan + 12 Kurikulum = 36 Kegiatan from PDF Page 3)
  const insertKegiatan = db.prepare(`
    INSERT INTO kegiatan (bidang, kategori, nama, urutan, aktif) VALUES (?, ?, ?, ?, 1)
  `);

  const kesiswaanPokok = [
    'Apel, Sholat dan Doa Malam',
    'Sholat Subuh',
    'Kegiatan Subuh (Olahraga/ Ngaji)',
    'Amal Sholih Pagi',
    'Kegiatan Pagi (Sekolah/ Ngaji)',
    'Sholat Dhuhur',
    'Kegiatan Siang (Ngaji/ Sekolah)',
    'Amal Sholih Sore',
    'Sholat Ashar',
    'Sholat Maghrib',
    'Kegiatan Maghrib',
    'Sholat Isya',
    'Kegiatan Malam (Ngaji)',
    'Tidur Malam',
  ];
  kesiswaanPokok.forEach((nama, i) => insertKegiatan.run('Kesiswaan', 'Pokok', nama, i + 1));

  const kesiswaanTambahan = [
    'Jaga Sarapan',
    'Jaga Makan Siang',
    'Jaga Makan Sore',
    'Amal Sholih Dapur',
    'Penderesan Saringan',
    'Kontrol Kebersihan Malam',
    'Jaga Shift 1',
    'Jaga Shift 2',
    'Jaga Shift 3',
    'Laporan di WA Group Wali Santri',
  ];
  kesiswaanTambahan.forEach((nama, i) => insertKegiatan.run('Kesiswaan', 'Tambahan', nama, i + 15));

  const kurikulumPokok = [
    'Ngajar Subuh',
    'Ngajar Pagi 1',
    'Ngajar Pagi 2',
    'Ngajar Siang',
    'Ngajar Sore',
    'Ngajar Malam',
  ];
  kurikulumPokok.forEach((nama, i) => insertKegiatan.run('Kurikulum', 'Pokok', nama, i + 1));

  const kurikulumTambahan = [
    'Memantau Subuh',
    'Memantau Pagi 1',
    'Memantau Pagi 2',
    'Memantau Siang',
    'Memantau Sore',
    'Memantau Malam',
  ];
  kurikulumTambahan.forEach((nama, i) => insertKegiatan.run('Kurikulum', 'Tambahan', nama, i + 7));

  // 4. Seed Kesejahteraan Config & Formulas (PDF Pages 4-9)
  db.prepare(`
    INSERT INTO kesejahteraan_config (
      id, umr, target_pendampingan_l, target_pendampingan_p,
      persen_istri, persen_anak, persen_masa_bakti, min_bulan_masa_bakti
    ) VALUES (1, 2797178, 350, 450, 5, 3, 0.2, 36)
  `).run();

  const insertStatus = db.prepare('INSERT INTO rumus_status (nama, persentase, urutan) VALUES (?, ?, ?)');
  [
    ['Struktural', 10, 1],
    ['Fungsional', 1, 2],
    ['Nothing', 0, 3],
    ['Harian', 0, 4],
  ].forEach(([nama, p, u]) => insertStatus.run(nama, p, u));

  const insertDapukan = db.prepare(
    'INSERT INTO rumus_dapukan (nama, persen_dapukan, persen_ngajar, persen_pendampingan, urutan) VALUES (?, ?, ?, ?, ?)'
  );
  const dapukanRows: Array<[string, number, number, number]> = [
    ['Ketua', 60.0, 1.00, 0.010],
    ['Ketua Part', 50.0, 1.00, 0.010],
    ['Sekretaris Umum', 35.0, 0.40, 0.010],
    ['Sekretaris Part', 27.5, 0.40, 0.010],
    ['Sekretaris Magang', 20.0, 0.40, 0.010],
    ['Bendahara Umum', 35.0, 0.40, 0.010],
    ['Bendahara Part', 27.5, 0.40, 0.010],
    ['Bendahara Magang', 20.0, 0.40, 0.010],
    ['Kurikulum', 35.0, 0.40, 0.010],
    ['Sarpras', 35.0, 0.40, 0.010],
    ['Kesiswaan', 35.0, 0.40, 0.010],
    ['Kesiswian', 35.0, 0.40, 0.010],
    ['Pamong', 20.0, 0.30, 0.040],
    ['Guru Pondok', 15.0, 0.40, 0.010],
    ['Guru Daerah', 5.0, 1.00, 0.010],
    ['Guru Kelompok', 10.0, 0.60, 0.010],
    ['Magang', 5.0, 0.30, 0.030],
    ['MT Kurikulum', 1.0, 0.15, 0.005],
    ['MT Kesiswaan', 1.0, 0.05, 0.015],
  ];
  dapukanRows.forEach(([nama, d, n, p], idx) => insertDapukan.run(nama, d, n, p, idx + 1));

  const insertHarian = db.prepare(
    'INSERT INTO rumus_harian (nama, nominal_harian, default_jumlah, urutan) VALUES (?, ?, ?, ?)'
  );
  [
    ['Kebersihan 1', 90000, 27, 1],
    ['Kebersihan 2', 80000, 27, 2],
    ['Kebersihan Putri', 45000, 30, 3],
    ['Konsumsi', 55000, 30, 4],
    ['Nasi', 35000, 30, 5],
  ].forEach(([nama, nom, jml, u]) => insertHarian.run(nama, nom, jml, u));

  const insertTimKur = db.prepare(
    'INSERT INTO rumus_tim_kurikulum (nama, persentase, default_jumlah, urutan) VALUES (?, ?, ?, ?)'
  );
  [
    ['Wali Kelas', 12.0, 1, 1],
    ['Asisten', 3.0, 1, 2],
    ['Pemantau', 0.1, 30, 3],
    ['Sekolah', 15.0, 1, 4],
    ['Campuran', 12.0, 1, 5],
  ].forEach(([nama, p, j, u]) => insertTimKur.run(nama, p, j, u));

  const insertTimKes = db.prepare(
    'INSERT INTO rumus_tim_kesiswaan (nama, persentase, default_jumlah, urutan) VALUES (?, ?, ?, ?)'
  );
  insertTimKes.run('Tim', 3.0, 30, 1);

  // 5. Seed Desember 2026 Kesejahteraan Bulanan matching PDF Pages 6-10
  const formulas = getAllFormulas();
  const allPetugas = db
    .prepare("SELECT * FROM users WHERE role = 'Petugas' ORDER BY no_urut ASC, id ASC")
    .all() as unknown as Array<Record<string, unknown>>;

  const decInputsByNo: Record<number, {
    ngajar: number;
    persenPend: number;
    timKur: number;
    timKes: number;
    harian: number;
  }> = {
    1: { ngajar: 20, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    2: { ngajar: 40, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    3: { ngajar: 9, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    4: { ngajar: 23, persenPend: 100, timKur: 0, timKes: 30, harian: 0 },
    5: { ngajar: 58, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    6: { ngajar: 60, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    7: { ngajar: 14, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    8: { ngajar: 52, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    9: { ngajar: 50, persenPend: 100, timKur: 1, timKes: 0, harian: 0 },
    10: { ngajar: 20, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    11: { ngajar: 23, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    12: { ngajar: 5, persenPend: 100, timKur: 35, timKes: 0, harian: 0 },
    13: { ngajar: 14, persenPend: 100, timKur: 15, timKes: 0, harian: 0 },
    14: { ngajar: 40, persenPend: 100, timKur: 15, timKes: 0, harian: 0 },
    15: { ngajar: 21, persenPend: 100, timKur: 1, timKes: 0, harian: 0 },
    16: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    17: { ngajar: 60, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    18: { ngajar: 21, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    19: { ngajar: 21, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    20: { ngajar: 39, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    21: { ngajar: 18, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    22: { ngajar: 22, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    23: { ngajar: 16, persenPend: 0, timKur: 1, timKes: 0, harian: 0 },
    24: { ngajar: 15, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    25: { ngajar: 12, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    26: { ngajar: 12, persenPend: 100, timKur: 30, timKes: 0, harian: 0 },
    27: { ngajar: 25, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    28: { ngajar: 18, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    29: { ngajar: 14, persenPend: 0, timKur: 0, timKes: 0, harian: 0 },
    30: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    31: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    32: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    33: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    34: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    35: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
    36: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 27 },
    37: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 27 },
    38: { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 30 },
  };

  const insertBulanan = db.prepare(`
    INSERT INTO kesejahteraan_bulanan (
      periode, petugas_id, status_snapshot, dapukan_snapshot, harian_snapshot,
      tim_kurikulum_snapshot, tim_kesiswaan_snapshot, via_snapshot,
      istri_snapshot, anak_snapshot, jml_ngajar, persen_pendampingan,
      jml_pendampingan, jml_tim_kurikulum, jml_tim_kesiswaan, jml_harian,
      lama_masa_bakti, nominal_dapukan, nominal_status, nominal_ngajar,
      nominal_pendampingan, nominal_tim_kurikulum, nominal_tim_kesiswaan,
      nominal_masa_bakti, nominal_istri, nominal_anak, nominal_harian, total, is_manual
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
  `);

  for (const raw of allPetugas) {
    const p: Petugas = {
      id: Number(raw.id),
      no_urut: Number(raw.no_urut),
      username: String(raw.username),
      has_password: Boolean(raw.password_hash),
      role: 'Petugas',
      nama: String(raw.nama),
      via: raw.via === 'Cash' ? 'Cash' : 'TF',
      jk: raw.jk === 'P' ? 'P' : 'L',
      masuk: String(raw.masuk),
      status: raw.status as Petugas['status'],
      dapukan: String(raw.dapukan),
      harian: String(raw.harian),
      tim_kurikulum: String(raw.tim_kurikulum),
      tim_kesiswaan: String(raw.tim_kesiswaan),
      istri: Number(raw.istri),
      anak: Number(raw.anak),
      ikut_presensi: Boolean(raw.ikut_presensi),
      aktif: Boolean(raw.aktif ?? 1),
    };
    const vals = decInputsByNo[p.no_urut] ?? { ngajar: 0, persenPend: 0, timKur: 0, timKes: 0, harian: 0 };
    const calc = hitungKesejahteraanPetugas({
      petugas: p,
      periode: '2026-12',
      formulas,
      jml_ngajar: vals.ngajar,
      persen_pendampingan: vals.persenPend,
      jml_tim_kurikulum: vals.timKur,
      jml_tim_kesiswaan: vals.timKes,
      jml_harian: vals.harian,
      is_manual: true,
    });

    insertBulanan.run(
      calc.periode,
      calc.petugas_id,
      calc.status_snapshot,
      calc.dapukan_snapshot,
      calc.harian_snapshot,
      calc.tim_kurikulum_snapshot,
      calc.tim_kesiswaan_snapshot,
      calc.via_snapshot,
      calc.istri_snapshot,
      calc.anak_snapshot,
      calc.jml_ngajar,
      calc.persen_pendampingan,
      calc.jml_pendampingan,
      calc.jml_tim_kurikulum,
      calc.jml_tim_kesiswaan,
      calc.jml_harian,
      calc.lama_masa_bakti,
      calc.nominal_dapukan,
      calc.nominal_status,
      calc.nominal_ngajar,
      calc.nominal_pendampingan,
      calc.nominal_tim_kurikulum,
      calc.nominal_tim_kesiswaan,
      calc.nominal_masa_bakti,
      calc.nominal_istri,
      calc.nominal_anak,
      calc.nominal_harian,
      calc.total
    );
  }

  // 6. Seed sample presensi records for December 2026 so Laporan Kegiatan shows rich initial data
  const insertPresensi = db.prepare(`
    INSERT OR IGNORE INTO presensi (petugas_id, kegiatan_id, tanggal, status, keterangan)
    VALUES (?, ?, ?, ?, ?)
  `);
  const aresRow = db.prepare("SELECT id FROM users WHERE username = 'ares.arifin'").get() as { id: number } | undefined;
  const azisRow = db.prepare("SELECT id FROM users WHERE username = 'abdul.azis'").get() as { id: number } | undefined;
  const kegList = db.prepare('SELECT id, nama FROM kegiatan ORDER BY id ASC').all() as Array<{ id: number; nama: string }>;

  if (aresRow && kegList.length >= 3) {
    const sampleDates = ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'];
    for (const dt of sampleDates) {
      insertPresensi.run(aresRow.id, kegList[0].id, dt, dt === '2026-12-10' ? 'Sudah' : 'Absen', dt === '2026-12-10' ? '' : 'Terjadwal');
      insertPresensi.run(aresRow.id, kegList[1].id, dt, 'Sudah', '');
      insertPresensi.run(aresRow.id, kegList[2].id, dt, dt === '2026-12-12' ? 'Izin' : 'Sudah', dt === '2026-12-12' ? 'Izin tugas luar' : '');
    }
  }
  if (azisRow && kegList.length >= 30) {
    const sampleDates = ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-17'];
    for (const dt of sampleDates) {
      insertPresensi.run(azisRow.id, kegList[0].id, dt, 'Sudah', '');
      insertPresensi.run(azisRow.id, kegList[1].id, dt, 'Sudah', '');
      insertPresensi.run(azisRow.id, kegList[24].id, dt, 'Sudah', 'Ngajar Subuh');
      insertPresensi.run(azisRow.id, kegList[25].id, dt, 'Sudah', 'Ngajar Pagi 1');
    }
  }
}
