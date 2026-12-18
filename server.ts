import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  db,
  getAllFormulas,
  hashPassword,
  initSchema,
  seedInitialData,
  verifyPassword,
} from './server/db.ts';
import type {
  KesejahteraanBulanan,
  Petugas,
  UserRole,
} from './src/types.ts';
import {
  getSiklusBulananDates,
  hitungKesejahteraanPetugas,
} from './src/utils/welfare.ts';

initSchema();
seedInitialData();

const app = express();
app.use(express.json({ limit: '1mb' }));

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

interface TokenPayload {
  userId: number;
  username: string;
  role: UserRole;
  exp: number;
}

interface AuthenticatedRequest extends Request {
  authUser?: TokenPayload;
}

function signToken(payload: TokenPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.userId || !parsed.role || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function mapUserRow(row: Record<string, unknown>): Petugas {
  return {
    id: Number(row.id),
    no_urut: Number(row.no_urut ?? 0),
    username: String(row.username),
    has_password: Boolean(row.password_hash),
    role: row.role as UserRole,
    nama: String(row.nama),
    via: row.via === 'Cash' ? 'Cash' : 'TF',
    jk: row.jk === 'P' ? 'P' : 'L',
    masuk: String(row.masuk),
    status: row.status as Petugas['status'],
    dapukan: String(row.dapukan ?? ''),
    harian: String(row.harian ?? ''),
    tim_kurikulum: String(row.tim_kurikulum ?? ''),
    tim_kesiswaan: String(row.tim_kesiswaan ?? ''),
    istri: Number(row.istri ?? 0),
    anak: Number(row.anak ?? 0),
    ikut_presensi: Boolean(row.ikut_presensi),
    aktif: row.aktif === undefined ? true : Boolean(row.aktif),
  };
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak ditemukan. Silakan login kembali.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Sesi berakhir atau tidak valid. Silakan login kembali.' });
    return;
  }
  // Re-verify user exists, active, & role is current from DB
  const row = db
    .prepare('SELECT id, username, role, aktif FROM users WHERE id = ?')
    .get(payload.userId) as { id: number; username: string; role: UserRole; aktif: number } | undefined;
  if (!row) {
    res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }
  if (!row.aktif) {
    res.status(403).json({ error: 'Akun Anda berstatus Tidak Aktif. Hubungi Administrator.' });
    return;
  }
  req.authUser = {
    userId: row.id,
    username: row.username,
    role: row.role,
    exp: payload.exp,
  };
  next();
}

function requireRoles(...roles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !roles.includes(req.authUser.role)) {
      res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk tindakan ini.' });
      return;
    }
    next();
  };
}

// ==========================================
// AUTH ROUTES
// ==========================================

app.get('/api/auth/status', (_req: Request, res: Response) => {
  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  const primaryAdmin = db
    .prepare("SELECT id, username, password_hash FROM users WHERE role = 'Administrator' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; username: string; password_hash: string | null } | undefined;

  const needsSetup = !envAdminPasscode && (!primaryAdmin || !primaryAdmin.password_hash);
  res.json({
    needsSetup,
    hasEnvPasscode: Boolean(envAdminPasscode),
    defaultAdminUsername: primaryAdmin?.username ?? 'admin',
  });
});

app.post('/api/auth/bootstrap', (req: Request, res: Response) => {
  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  if (envAdminPasscode) {
    res.status(403).json({ error: 'Setup awal dinonaktifkan karena ADMIN_PASSCODE telah dikonfigurasi.' });
    return;
  }

  const primaryAdmin = db
    .prepare("SELECT id, password_hash FROM users WHERE role = 'Administrator' ORDER BY id ASC LIMIT 1")
    .get() as { id: number; password_hash: string | null } | undefined;

  if (primaryAdmin && primaryAdmin.password_hash) {
    res.status(403).json({ error: 'Akun Administrator sudah diaktifkan sebelumnya.' });
    return;
  }

  const body = req.body as {
    username?: unknown;
    password?: unknown;
    staffInitialPassword?: unknown;
  };
  const username = typeof body.username === 'string' ? body.username.trim() : 'admin';
  const password = typeof body.password === 'string' ? body.password : '';
  const staffInitialPassword =
    typeof body.staffInitialPassword === 'string' ? body.staffInitialPassword : '';

  if (username.length < 3 || username.length > 50) {
    res.status(400).json({ error: 'Username Administrator minimal 3 karakter.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password Administrator minimal 6 karakter.' });
    return;
  }
  if (staffInitialPassword && staffInitialPassword.length < 6) {
    res.status(400).json({ error: 'Password awal Petugas/Viewer minimal 6 karakter jika diisi.' });
    return;
  }

  const adminHash = hashPassword(password);
  if (primaryAdmin) {
    const result = db
      .prepare('UPDATE users SET username = ?, password_hash = ? WHERE id = ? AND password_hash IS NULL')
      .run(username, adminHash, primaryAdmin.id);
    if (result.changes === 0) {
      res.status(403).json({ error: 'Akun Administrator sudah diaktifkan.' });
      return;
    }
  } else {
    db.prepare(`
      INSERT INTO users (no_urut, username, password_hash, role, nama, status, dapukan, ikut_presensi)
      VALUES (0, ?, ?, 'Administrator', 'Administrator Pondok', 'Nothing', 'Administrator', 0)
    `).run(username, adminHash);
  }

  if (staffInitialPassword) {
    const staffHash = hashPassword(staffInitialPassword);
    db.prepare("UPDATE users SET password_hash = ? WHERE password_hash IS NULL AND role IN ('Viewer', 'Petugas')").run(
      staffHash,
    );
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE username = ?')
    .get(username) as unknown as Record<string, unknown>;
  const mapped = mapUserRow(userRow);
  const token = signToken({
    userId: mapped.id,
    username: mapped.username,
    role: mapped.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });

  res.json({
    token,
    user: {
      id: mapped.id,
      username: mapped.username,
      role: mapped.role,
      nama: mapped.nama,
      petugas: mapped,
    },
  });
});

app.post('/api/auth/login', (req: Request, res: Response) => {
  const body = req.body as { username?: unknown; password?: unknown };
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!username || !password) {
    res.status(400).json({ error: 'Username dan password wajib diisi.' });
    return;
  }

  const userRow = db
    .prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)')
    .get(username) as unknown as Record<string, unknown> | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  const envAdminPasscode = process.env.ADMIN_PASSCODE?.trim() ?? '';
  const isPrimaryAdmin =
    userRow.role === 'Administrator' &&
    db
      .prepare("SELECT id FROM users WHERE role = 'Administrator' ORDER BY id ASC LIMIT 1")
      .get()?.id === userRow.id;

  let authenticated = false;
  if (isPrimaryAdmin && envAdminPasscode) {
    authenticated = constantTimeStringMatch(password, envAdminPasscode);
  } else {
    authenticated = verifyPassword(
      password,
      typeof userRow.password_hash === 'string' ? userRow.password_hash : null,
    );
  }

  if (!authenticated) {
    res.status(401).json({ error: 'Username atau password salah.' });
    return;
  }

  if (userRow.aktif === 0) {
    res.status(403).json({ error: 'Akun Anda berstatus Tidak Aktif. Hubungi Administrator.' });
    return;
  }

  const mapped = mapUserRow(userRow);
  const token = signToken({
    userId: mapped.id,
    username: mapped.username,
    role: mapped.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });

  res.json({
    token,
    user: {
      id: mapped.id,
      username: mapped.username,
      role: mapped.role,
      nama: mapped.nama,
      petugas: mapped,
    },
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const userRow = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(req.authUser!.userId) as unknown as Record<string, unknown> | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  const mapped = mapUserRow(userRow);
  res.json({
    id: mapped.id,
    username: mapped.username,
    role: mapped.role,
    nama: mapped.nama,
    petugas: mapped,
  });
});

// ==========================================
// DASHBOARD ROUTE
// ==========================================

app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const today = new Date().toISOString().slice(0, 10);
  const currentPeriode = '2026-12';

  const totalPetugasAktif = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'Petugas' AND aktif = 1 AND ikut_presensi = 1").get() as { c: number }
  ).c;
  const totalSemuaPetugas = (
    db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'Petugas' AND aktif = 1").get() as { c: number }
  ).c;
  const totalKegiatan = (
    db.prepare('SELECT COUNT(*) as c FROM kegiatan WHERE aktif = 1').get() as { c: number }
  ).c;

  const presensiHariIni = authUser.role === 'Petugas'
    ? (
        db
          .prepare('SELECT status, COUNT(*) as c FROM presensi WHERE tanggal = ? AND petugas_id = ? GROUP BY status')
          .all(today, authUser.userId) as Array<{ status: string; c: number }>
      )
    : (
        db
          .prepare('SELECT status, COUNT(*) as c FROM presensi WHERE tanggal = ? GROUP BY status')
          .all(today) as Array<{ status: string; c: number }>
      );

  const totalAnggaranBulan = authUser.role === 'Petugas'
    ? (
        db
          .prepare('SELECT COALESCE(SUM(total), 0) as s FROM kesejahteraan_bulanan WHERE periode = ? AND petugas_id = ?')
          .get(currentPeriode, authUser.userId) as { s: number }
      ).s
    : (
        db
          .prepare('SELECT COALESCE(SUM(total), 0) as s FROM kesejahteraan_bulanan WHERE periode = ?')
          .get(currentPeriode) as { s: number }
      );

  const recentPresensi = authUser.role === 'Petugas'
    ? db
        .prepare(`
          SELECT p.id, p.tanggal, p.status, p.keterangan, u.nama as petugas_nama, k.nama as kegiatan_nama, k.bidang
          FROM presensi p
          JOIN users u ON u.id = p.petugas_id
          JOIN kegiatan k ON k.id = p.kegiatan_id
          WHERE p.petugas_id = ?
          ORDER BY p.tanggal DESC, p.updated_at DESC
          LIMIT 8
        `)
        .all(authUser.userId)
    : db
        .prepare(`
          SELECT p.id, p.tanggal, p.status, p.keterangan, u.nama as petugas_nama, k.nama as kegiatan_nama, k.bidang
          FROM presensi p
          JOIN users u ON u.id = p.petugas_id
          JOIN kegiatan k ON k.id = p.kegiatan_id
          ORDER BY p.tanggal DESC, p.updated_at DESC
          LIMIT 8
        `)
        .all();

  res.json({
    totalPetugasAktif,
    totalSemuaPetugas,
    totalKegiatan,
    today,
    currentPeriode,
    presensiHariIni,
    totalAnggaranBulan,
    recentPresensi,
  });
});

// ==========================================
// PETUGAS / KELOLA PENGGUNA ROUTES
// ==========================================

app.get('/api/petugas', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  if (authUser.role === 'Petugas') {
    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(authUser.userId) as unknown as Record<string, unknown> | undefined;
    res.json(row ? [mapUserRow(row)] : []);
    return;
  }
  const rows = db
    .prepare('SELECT * FROM users ORDER BY CASE role WHEN \'Administrator\' THEN 0 WHEN \'Viewer\' THEN 1 ELSE 2 END, no_urut ASC, id ASC')
    .all() as unknown as Array<Record<string, unknown>>;
  res.json(rows.map(mapUserRow));
});

app.put('/api/petugas/me', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const body = req.body as Record<string, unknown>;
  const nama = typeof body.nama === 'string' ? body.nama.trim() : '';
  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const via = body.via === 'Cash' ? 'Cash' : 'TF';
  const jk = body.jk === 'P' ? 'P' : 'L';
  const istri = Math.max(0, Math.min(4, Number(body.istri) || 0));
  const anak = Math.max(0, Math.min(20, Number(body.anak) || 0));
  const newPassword = typeof body.password === 'string' ? body.password : '';

  if (!nama || nama.length > 100) {
    res.status(400).json({ error: 'Nama wajib diisi (maks 100 karakter).' });
    return;
  }
  if (!username || username.length < 3 || username.length > 50) {
    res.status(400).json({ error: 'Username wajib diisi (3-50 karakter).' });
    return;
  }
  if (newPassword && newPassword.length < 6) {
    res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
    .get(username, authUser.userId);
  if (dup) {
    res.status(409).json({ error: 'Username sudah digunakan oleh pengguna lain.' });
    return;
  }

  if (newPassword) {
    db.prepare(
      'UPDATE users SET nama = ?, username = ?, via = ?, jk = ?, istri = ?, anak = ?, password_hash = ? WHERE id = ?',
    ).run(nama, username, via, jk, istri, anak, hashPassword(newPassword), authUser.userId);
  } else {
    db.prepare(
      'UPDATE users SET nama = ?, username = ?, via = ?, jk = ?, istri = ?, anak = ? WHERE id = ?',
    ).run(nama, username, via, jk, istri, anak, authUser.userId);
  }

  const updated = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(authUser.userId) as unknown as Record<string, unknown>;
  res.json(mapUserRow(updated));
});

app.post('/api/petugas', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const b = req.body as Record<string, unknown>;
  const nama = typeof b.nama === 'string' ? b.nama.trim() : '';
  const username = typeof b.username === 'string' ? b.username.trim() : '';
  const password = typeof b.password === 'string' ? b.password : '';
  const role: UserRole =
    b.role === 'Administrator' || b.role === 'Viewer' || b.role === 'Petugas' ? b.role : 'Petugas';
  const via = b.via === 'Cash' ? 'Cash' : 'TF';
  const jk = b.jk === 'P' ? 'P' : 'L';
  const masuk = typeof b.masuk === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.masuk) ? b.masuk : '2026-01-01';
  const status =
    b.status === 'Struktural' || b.status === 'Fungsional' || b.status === 'Nothing' || b.status === 'Harian'
      ? b.status
      : 'Struktural';
  const dapukan = typeof b.dapukan === 'string' ? b.dapukan.trim() : '';
  const harian = typeof b.harian === 'string' ? b.harian.trim() : '';
  const tim_kurikulum = typeof b.tim_kurikulum === 'string' ? b.tim_kurikulum.trim() : '';
  const tim_kesiswaan = typeof b.tim_kesiswaan === 'string' ? b.tim_kesiswaan.trim() : '';
  const istri = Math.max(0, Math.min(4, Number(b.istri) || 0));
  const anak = Math.max(0, Math.min(20, Number(b.anak) || 0));
  const ikut_presensi = b.ikut_presensi === false || b.ikut_presensi === 0 ? 0 : 1;
  const aktif = b.aktif === false || b.aktif === 0 ? 0 : 1;

  if (!nama || !username) {
    res.status(400).json({ error: 'Nama dan username wajib diisi.' });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: 'Password minimal 6 karakter.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?)').get(username);
  if (existing) {
    res.status(409).json({ error: 'Username sudah terdaftar.' });
    return;
  }

  const maxNo = (
    db.prepare('SELECT COALESCE(MAX(no_urut), 0) as m FROM users').get() as { m: number }
  ).m;
  const no_urut = Number(b.no_urut) > 0 ? Number(b.no_urut) : maxNo + 1;
  const pwHash = password ? hashPassword(password) : null;

  const info = db
    .prepare(`
      INSERT INTO users (
        no_urut, username, password_hash, role, nama, via, jk, masuk,
        status, dapukan, harian, tim_kurikulum, tim_kesiswaan, istri, anak, ikut_presensi, aktif
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      no_urut, username, pwHash, role, nama, via, jk, masuk,
      status, dapukan, harian, tim_kurikulum, tim_kesiswaan, istri, anak, ikut_presensi, aktif,
    );

  const created = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(info.lastInsertRowid) as unknown as Record<string, unknown>;
  res.status(201).json(mapUserRow(created));
});

app.put('/api/petugas/:id', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'ID petugas tidak valid.' });
    return;
  }

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Data petugas tidak ditemukan.' });
    return;
  }

  const b = req.body as Record<string, unknown>;
  const nama = typeof b.nama === 'string' ? b.nama.trim() : String(existing.nama);
  const username = typeof b.username === 'string' ? b.username.trim() : String(existing.username);
  const password = typeof b.password === 'string' ? b.password : '';
  const role: UserRole =
    b.role === 'Administrator' || b.role === 'Viewer' || b.role === 'Petugas'
      ? b.role
      : (existing.role as UserRole);
  const via = b.via === 'Cash' ? 'Cash' : b.via === 'TF' ? 'TF' : (existing.via as string);
  const jk = b.jk === 'P' ? 'P' : b.jk === 'L' ? 'L' : (existing.jk as string);
  const masuk =
    typeof b.masuk === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.masuk)
      ? b.masuk
      : String(existing.masuk);
  const status =
    b.status === 'Struktural' || b.status === 'Fungsional' || b.status === 'Nothing' || b.status === 'Harian'
      ? b.status
      : String(existing.status);
  const dapukan = typeof b.dapukan === 'string' ? b.dapukan.trim() : String(existing.dapukan ?? '');
  const harian = typeof b.harian === 'string' ? b.harian.trim() : String(existing.harian ?? '');
  const tim_kurikulum =
    typeof b.tim_kurikulum === 'string' ? b.tim_kurikulum.trim() : String(existing.tim_kurikulum ?? '');
  const tim_kesiswaan =
    typeof b.tim_kesiswaan === 'string' ? b.tim_kesiswaan.trim() : String(existing.tim_kesiswaan ?? '');
  const istri = b.istri !== undefined ? Math.max(0, Math.min(4, Number(b.istri) || 0)) : Number(existing.istri);
  const anak = b.anak !== undefined ? Math.max(0, Math.min(20, Number(b.anak) || 0)) : Number(existing.anak);
  const no_urut = b.no_urut !== undefined ? Math.max(0, Number(b.no_urut) || 0) : Number(existing.no_urut);
  const ikut_presensi =
    b.ikut_presensi !== undefined ? (b.ikut_presensi ? 1 : 0) : Number(existing.ikut_presensi);
  const aktif =
    b.aktif !== undefined ? (b.aktif ? 1 : 0) : Number(existing.aktif ?? 1);

  if (targetId === req.authUser!.userId && aktif === 0) {
    res.status(400).json({ error: 'Tidak dapat menonaktifkan akun Administrator yang sedang digunakan.' });
    return;
  }

  if (!nama || !username) {
    res.status(400).json({ error: 'Nama dan username tidak boleh kosong.' });
    return;
  }
  if (password && password.length < 6) {
    res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
    return;
  }

  const dup = db
    .prepare('SELECT id FROM users WHERE LOWER(username) = LOWER(?) AND id != ?')
    .get(username, targetId);
  if (dup) {
    res.status(409).json({ error: 'Username sudah dipakai pengguna lain.' });
    return;
  }

  const nextPasswordHash = password ? hashPassword(password) : (existing.password_hash as string | null);

  db.prepare(`
    UPDATE users SET
      no_urut = ?, username = ?, password_hash = ?, role = ?, nama = ?,
      via = ?, jk = ?, masuk = ?, status = ?, dapukan = ?, harian = ?,
      tim_kurikulum = ?, tim_kesiswaan = ?, istri = ?, anak = ?, ikut_presensi = ?, aktif = ?
    WHERE id = ?
  `).run(
    no_urut, username, nextPasswordHash, role, nama,
    via, jk, masuk, status, dapukan, harian,
    tim_kurikulum, tim_kesiswaan, istri, anak, ikut_presensi, aktif, targetId,
  );

  const updated = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(targetId) as unknown as Record<string, unknown>;
  res.json(mapUserRow(updated));
});

app.post(
  '/api/petugas/bulk-password',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { password?: unknown; target?: unknown };
    const password = typeof b.password === 'string' ? b.password : '';
    const target = b.target === 'unset' ? 'unset' : 'all_staff';
    if (password.length < 6) {
      res.status(400).json({ error: 'Password minimal 6 karakter.' });
      return;
    }
    const pwHash = hashPassword(password);
    const info =
      target === 'unset'
        ? db
            .prepare("UPDATE users SET password_hash = ? WHERE password_hash IS NULL AND role IN ('Viewer', 'Petugas')")
            .run(pwHash)
        : db.prepare("UPDATE users SET password_hash = ? WHERE role IN ('Viewer', 'Petugas')").run(pwHash);
    res.json({ updated: info.changes });
  },
);

app.delete('/api/petugas/:id', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const targetId = Number(req.params.id);
  if (targetId === req.authUser!.userId) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun yang sedang digunakan.' });
    return;
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  res.json({ deleted: true });
});

// ==========================================
// KEGIATAN ROUTES
// ==========================================

app.get('/api/kegiatan', requireAuth, (_req: AuthenticatedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM kegiatan ORDER BY bidang ASC, kategori ASC, urutan ASC, id ASC')
    .all() as Array<Record<string, unknown>>;
  res.json(
    rows.map((r) => ({
      id: Number(r.id),
      bidang: r.bidang,
      kategori: r.kategori,
      nama: String(r.nama),
      urutan: Number(r.urutan),
      aktif: Boolean(r.aktif),
    })),
  );
});

app.post('/api/kegiatan', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const b = req.body as Record<string, unknown>;
  const bidang = b.bidang === 'Kurikulum' ? 'Kurikulum' : 'Kesiswaan';
  const kategori = b.kategori === 'Tambahan' ? 'Tambahan' : 'Pokok';
  const nama = typeof b.nama === 'string' ? b.nama.trim() : '';
  const urutan = Math.max(1, Number(b.urutan) || 1);
  const aktif = b.aktif === false || b.aktif === 0 ? 0 : 1;
  if (!nama) {
    res.status(400).json({ error: 'Nama kegiatan wajib diisi.' });
    return;
  }
  const info = db
    .prepare('INSERT INTO kegiatan (bidang, kategori, nama, urutan, aktif) VALUES (?, ?, ?, ?, ?)')
    .run(bidang, kategori, nama, urutan, aktif);
  const created = db.prepare('SELECT * FROM kegiatan WHERE id = ?').get(info.lastInsertRowid) as Record<string, unknown>;
  res.status(201).json({ ...created, aktif: Boolean(created.aktif) });
});

app.put('/api/kegiatan/:id', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM kegiatan WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
    return;
  }
  const b = req.body as Record<string, unknown>;
  const bidang = b.bidang === 'Kurikulum' ? 'Kurikulum' : b.bidang === 'Kesiswaan' ? 'Kesiswaan' : String(existing.bidang);
  const kategori = b.kategori === 'Tambahan' ? 'Tambahan' : b.kategori === 'Pokok' ? 'Pokok' : String(existing.kategori);
  const nama = typeof b.nama === 'string' && b.nama.trim() ? b.nama.trim() : String(existing.nama);
  const urutan = b.urutan !== undefined ? Math.max(1, Number(b.urutan) || 1) : Number(existing.urutan);
  const aktif = b.aktif !== undefined ? (b.aktif ? 1 : 0) : Number(existing.aktif);

  db.prepare('UPDATE kegiatan SET bidang = ?, kategori = ?, nama = ?, urutan = ?, aktif = ? WHERE id = ?').run(
    bidang, kategori, nama, urutan, aktif, id,
  );
  const updated = db.prepare('SELECT * FROM kegiatan WHERE id = ?').get(id) as Record<string, unknown>;
  res.json({ ...updated, aktif: Boolean(updated.aktif) });
});

app.delete('/api/kegiatan/:id', requireAuth, requireRoles('Administrator'), (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  const info = db.prepare('DELETE FROM kegiatan WHERE id = ?').run(id);
  if (info.changes === 0) {
    res.status(404).json({ error: 'Kegiatan tidak ditemukan.' });
    return;
  }
  res.json({ deleted: true });
});

// ==========================================
// PRESENSI KEGIATAN ROUTES
// ==========================================

app.get('/api/presensi', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const tanggal = typeof req.query.tanggal === 'string' ? req.query.tanggal : '';
  const kegiatanId = req.query.kegiatan_id ? Number(req.query.kegiatan_id) : null;
  let petugasId = req.query.petugas_id ? Number(req.query.petugas_id) : null;

  if (authUser.role === 'Petugas') {
    petugasId = authUser.userId;
  }

  if (!tanggal || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) {
    res.status(400).json({ error: 'Parameter tanggal (YYYY-MM-DD) wajib valid.' });
    return;
  }

  let sql = 'SELECT * FROM presensi WHERE tanggal = ?';
  const params: Array<string | number> = [tanggal];

  if (petugasId) {
    sql += ' AND petugas_id = ?';
    params.push(petugasId);
  }
  if (kegiatanId) {
    sql += ' AND kegiatan_id = ?';
    params.push(kegiatanId);
  }

  const rows = db.prepare(sql).all(...params);
  res.json(rows);
});

app.post('/api/presensi', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const body = req.body as {
    entries?: Array<{
      petugas_id: number;
      kegiatan_id: number;
      tanggal: string;
      status: 'Sudah' | 'Absen' | 'Izin';
      keterangan?: string;
    }>;
  };

  const entries = Array.isArray(body.entries) ? body.entries : [];
  if (entries.length === 0) {
    res.status(400).json({ error: 'Minimal 1 data presensi wajib dikirim.' });
    return;
  }

  for (const entry of entries) {
    if (
      !Number.isInteger(entry.petugas_id) ||
      !Number.isInteger(entry.kegiatan_id) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.tanggal) ||
      !['Sudah', 'Absen', 'Izin'].includes(entry.status)
    ) {
      res.status(400).json({ error: 'Format data presensi tidak valid.' });
      return;
    }

    if (authUser.role === 'Petugas' && entry.petugas_id !== authUser.userId) {
      res.status(403).json({ error: 'Petugas hanya dapat mengisi presensi untuk diri sendiri.' });
      return;
    }

    // Verify target user is active Petugas & activity is active
    const targetUser = db
      .prepare("SELECT id FROM users WHERE id = ? AND role = 'Petugas' AND aktif = 1")
      .get(entry.petugas_id);
    if (!targetUser) {
      res.status(400).json({ error: 'Petugas tidak valid atau berstatus Tidak Aktif.' });
      return;
    }
    const targetKeg = db
      .prepare('SELECT id FROM kegiatan WHERE id = ? AND aktif = 1')
      .get(entry.kegiatan_id);
    if (!targetKeg) {
      res.status(400).json({ error: 'Kegiatan tidak valid atau berstatus Tidak Aktif.' });
      return;
    }
  }

  if (authUser.role === 'Petugas') {
    const checkExisting = db.prepare(
      'SELECT id FROM presensi WHERE petugas_id = ? AND kegiatan_id = ? AND tanggal = ?',
    );
    for (const entry of entries) {
      const exists = checkExisting.get(entry.petugas_id, entry.kegiatan_id, entry.tanggal);
      if (exists) {
        res.status(409).json({
          error: 'Presensi untuk kegiatan dan tanggal tersebut sudah tersimpan dan tidak dapat diubah oleh Petugas.',
        });
        return;
      }
    }
  }

  const upsert = db.prepare(`
    INSERT INTO presensi (petugas_id, kegiatan_id, tanggal, status, keterangan, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT (petugas_id, kegiatan_id, tanggal) DO UPDATE SET
      status = excluded.status,
      keterangan = excluded.keterangan,
      updated_by = excluded.updated_by,
      updated_at = datetime('now')
  `);

  db.exec('BEGIN');
  try {
    for (const entry of entries) {
      upsert.run(
        entry.petugas_id,
        entry.kegiatan_id,
        entry.tanggal,
        entry.status,
        (entry.keterangan ?? '').slice(0, 300),
        authUser.userId,
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ saved: entries.length });
});

// ==========================================
// LAPORAN KEGIATAN ROUTES
// ==========================================

app.get('/api/laporan', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const periodeType = req.query.periode_type === 'bulanan' ? 'bulanan' : 'harian';
  const tanggal = typeof req.query.tanggal === 'string' ? req.query.tanggal : '2026-12-10';
  const bulan = typeof req.query.bulan === 'string' ? req.query.bulan : '2026-12';
  const petugasFilter =
    authUser.role === 'Petugas'
      ? String(authUser.userId)
      : typeof req.query.petugas_id === 'string'
        ? req.query.petugas_id
        : 'all';
  const kegiatanFilter =
    typeof req.query.kegiatan_id === 'string' ? req.query.kegiatan_id : 'all';

  let petugasSql = "SELECT * FROM users WHERE role = 'Petugas' AND aktif = 1 AND ikut_presensi = 1";
  const petugasParams: Array<string | number> = [];
  if (petugasFilter !== 'all') {
    petugasSql += ' AND id = ?';
    petugasParams.push(Number(petugasFilter));
  }
  petugasSql += ' ORDER BY no_urut ASC, id ASC';
  const petugasList = (db.prepare(petugasSql).all(...petugasParams) as unknown as Array<Record<string, unknown>>).map(
    mapUserRow,
  );

  let kegSql = 'SELECT * FROM kegiatan WHERE aktif = 1';
  const kegParams: Array<string | number> = [];
  if (kegiatanFilter !== 'all') {
    kegSql += ' AND id = ?';
    kegParams.push(Number(kegiatanFilter));
  }
  kegSql += ' ORDER BY bidang ASC, kategori ASC, urutan ASC, id ASC';
  const kegiatanList = db.prepare(kegSql).all(...kegParams) as Array<{
    id: number;
    bidang: string;
    kategori: string;
    nama: string;
  }>;

  if (periodeType === 'harian') {
    const records = db
      .prepare('SELECT petugas_id, kegiatan_id, status, keterangan FROM presensi WHERE tanggal = ?')
      .all(tanggal) as Array<{
      petugas_id: number;
      kegiatan_id: number;
      status: 'Sudah' | 'Absen' | 'Izin';
      keterangan: string;
    }>;
    const recMap = new Map<string, { status: 'Sudah' | 'Absen' | 'Izin'; keterangan: string }>();
    for (const r of records) {
      recMap.set(`${r.petugas_id}:${r.kegiatan_id}`, { status: r.status, keterangan: r.keterangan });
    }

    const rows: Array<{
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
    }> = [];

    let totalSudah = 0;
    let totalTidak = 0;
    let totalBelum = 0;
    let totalIzin = 0;

    for (const p of petugasList) {
      for (const k of kegiatanList) {
        const found = recMap.get(`${p.id}:${k.id}`);
        if (found) {
          if (found.status === 'Sudah') totalSudah++;
          else if (found.status === 'Izin') totalIzin++;
          else totalTidak++;

          rows.push({
            tanggal,
            petugas_id: p.id,
            petugas_nama: p.nama,
            kegiatan_id: k.id,
            kegiatan_nama: k.nama,
            bidang: k.bidang,
            status_kode: found.status === 'Sudah' ? 'S' : found.status === 'Izin' ? 'I' : 'T',
            status_label: found.status === 'Sudah' ? 'Sudah' : found.status === 'Izin' ? 'Izin' : 'Tidak',
            tercatat: true,
            keterangan: found.keterangan,
          });
        } else {
          // Termasuk yang belum absen dihitung tidak
          totalBelum++;
          totalTidak++;
          rows.push({
            tanggal,
            petugas_id: p.id,
            petugas_nama: p.nama,
            kegiatan_id: k.id,
            kegiatan_nama: k.nama,
            bidang: k.bidang,
            status_kode: 'T',
            status_label: 'Tidak',
            tercatat: false,
            keterangan: 'Belum absen',
          });
        }
      }
    }

    res.json({
      periodeType: 'harian',
      tanggal,
      summary: {
        totalSlot: rows.length,
        totalTercatat: rows.filter((r) => r.tercatat).length,
        sudah: totalSudah,
        tidak: totalTidak,
        belum: totalBelum,
        izin: totalIzin,
      },
      rows,
    });
    return;
  }

  // Periode Bulanan (26 prev month .. 25 selected month)
  const dates = getSiklusBulananDates(bulan);
  if (dates.length === 0) {
    res.status(400).json({ error: 'Format bulan tidak valid (YYYY-MM).' });
    return;
  }
  const startDate = dates[0].iso;
  const endDate = dates[dates.length - 1].iso;

  const records = db
    .prepare('SELECT petugas_id, kegiatan_id, tanggal, status FROM presensi WHERE tanggal >= ? AND tanggal <= ?')
    .all(startDate, endDate) as Array<{
    petugas_id: number;
    kegiatan_id: number;
    tanggal: string;
    status: 'Sudah' | 'Absen' | 'Izin';
  }>;

  const recMap = new Map<string, 'Sudah' | 'Absen' | 'Izin'>();
  for (const r of records) {
    recMap.set(`${r.petugas_id}:${r.kegiatan_id}:${r.tanggal}`, r.status);
  }

  let totalSudah = 0;
  let totalTidak = 0;
  let totalBelum = 0;
  let totalIzin = 0;
  let totalTercatat = 0;

  const matrixRows: Array<{
    petugas_id: number;
    petugas_nama: string;
    kegiatan_id: number;
    kegiatan_nama: string;
    bidang: string;
    cells: Array<'' | 'S' | 'T' | 'I'>;
    jumlahSudah: number;
    jumlahTidak: number;
    jumlahIzin: number;
  }> = [];

  for (const p of petugasList) {
    for (const k of kegiatanList) {
      const cells: Array<'' | 'S' | 'T' | 'I'> = [];
      let jSudah = 0;
      let jTidak = 0;
      let jIzin = 0;

      for (const d of dates) {
        const st = recMap.get(`${p.id}:${k.id}:${d.iso}`);
        if (st === 'Sudah') {
          cells.push('S');
          jSudah++;
          totalSudah++;
          totalTercatat++;
        } else if (st === 'Izin') {
          cells.push('I');
          jIzin++;
          totalIzin++;
          totalTercatat++;
        } else if (st === 'Absen') {
          cells.push('T');
          jTidak++;
          totalTidak++;
          totalTercatat++;
        } else {
          // Belum absen dihitung Tidak
          cells.push('');
          jTidak++;
          totalTidak++;
          totalBelum++;
        }
      }

      matrixRows.push({
        petugas_id: p.id,
        petugas_nama: p.nama,
        kegiatan_id: k.id,
        kegiatan_nama: k.nama,
        bidang: k.bidang,
        cells,
        jumlahSudah: jSudah,
        jumlahTidak: jTidak,
        jumlahIzin: jIzin,
      });
    }
  }

  res.json({
    periodeType: 'bulanan',
    bulan,
    dates,
    summary: {
      totalSlot: matrixRows.length * dates.length,
      totalTercatat,
      sudah: totalSudah,
      tidak: totalTidak,
      belum: totalBelum,
      izin: totalIzin,
    },
    rows: matrixRows,
  });
});

// ==========================================
// KESEJAHTERAAN FORMULAS & DATA ROUTES
// ==========================================

app.get(
  '/api/kesejahteraan/formulas',
  requireAuth,
  requireRoles('Administrator', 'Viewer'),
  (_req: AuthenticatedRequest, res: Response) => {
    res.json(getAllFormulas());
  },
);

app.put(
  '/api/kesejahteraan/config',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as Record<string, unknown>;
    const current = getAllFormulas().config;
    const umr = Math.max(0, Number(b.umr ?? current.umr) || 0);
    const target_pendampingan_l = Math.max(1, Number(b.target_pendampingan_l ?? current.target_pendampingan_l) || 350);
    const target_pendampingan_p = Math.max(1, Number(b.target_pendampingan_p ?? current.target_pendampingan_p) || 450);
    const persen_istri = Math.max(0, Number(b.persen_istri ?? current.persen_istri) || 0);
    const persen_anak = Math.max(0, Number(b.persen_anak ?? current.persen_anak) || 0);
    const persen_masa_bakti = Math.max(0, Number(b.persen_masa_bakti ?? current.persen_masa_bakti) || 0);
    const min_bulan_masa_bakti = Math.max(0, Number(b.min_bulan_masa_bakti ?? current.min_bulan_masa_bakti) || 0);

    db.prepare(`
      UPDATE kesejahteraan_config SET
        umr = ?, target_pendampingan_l = ?, target_pendampingan_p = ?,
        persen_istri = ?, persen_anak = ?, persen_masa_bakti = ?, min_bulan_masa_bakti = ?
      WHERE id = 1
    `).run(
      umr, target_pendampingan_l, target_pendampingan_p,
      persen_istri, persen_anak, persen_masa_bakti, min_bulan_masa_bakti,
    );

    res.json(getAllFormulas());
  },
);

app.post(
  '/api/kesejahteraan/rumus/:type',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const type = req.params.type;
    const b = req.body as Record<string, unknown>;
    const nama = typeof b.nama === 'string' ? b.nama.trim() : '';
    if (!nama) {
      res.status(400).json({ error: 'Nama item rumus wajib diisi.' });
      return;
    }

    try {
      if (type === 'status') {
        db.prepare('INSERT INTO rumus_status (nama, persentase, urutan) VALUES (?, ?, ?)').run(
          nama, Number(b.persentase) || 0, Number(b.urutan) || 99,
        );
      } else if (type === 'dapukan') {
        db.prepare(
          'INSERT INTO rumus_dapukan (nama, persen_dapukan, persen_ngajar, persen_pendampingan, urutan) VALUES (?, ?, ?, ?, ?)',
        ).run(
          nama,
          Number(b.persen_dapukan) || 0,
          Number(b.persen_ngajar) || 0,
          Number(b.persen_pendampingan) || 0,
          Number(b.urutan) || 99,
        );
      } else if (type === 'harian') {
        db.prepare(
          'INSERT INTO rumus_harian (nama, nominal_harian, default_jumlah, urutan) VALUES (?, ?, ?, ?)',
        ).run(nama, Number(b.nominal_harian) || 0, Number(b.default_jumlah) || 30, Number(b.urutan) || 99);
      } else if (type === 'tim_kurikulum') {
        db.prepare(
          'INSERT INTO rumus_tim_kurikulum (nama, persentase, default_jumlah, urutan) VALUES (?, ?, ?, ?)',
        ).run(nama, Number(b.persentase) || 0, Number(b.default_jumlah) || 1, Number(b.urutan) || 99);
      } else if (type === 'tim_kesiswaan') {
        db.prepare(
          'INSERT INTO rumus_tim_kesiswaan (nama, persentase, default_jumlah, urutan) VALUES (?, ?, ?, ?)',
        ).run(nama, Number(b.persentase) || 0, Number(b.default_jumlah) || 1, Number(b.urutan) || 99);
      } else {
        res.status(400).json({ error: 'Tipe rumus tidak valid.' });
        return;
      }
      res.status(201).json(getAllFormulas());
    } catch {
      res.status(409).json({ error: 'Nama item sudah ada.' });
    }
  },
);

app.put(
  '/api/kesejahteraan/rumus/:type/:id',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const type = req.params.type;
    const id = Number(req.params.id);
    const b = req.body as Record<string, unknown>;
    const nama = typeof b.nama === 'string' ? b.nama.trim() : '';
    if (!nama) {
      res.status(400).json({ error: 'Nama item rumus wajib diisi.' });
      return;
    }

    if (type === 'status') {
      db.prepare('UPDATE rumus_status SET nama = ?, persentase = ?, urutan = ? WHERE id = ?').run(
        nama, Number(b.persentase) || 0, Number(b.urutan) || 1, id,
      );
    } else if (type === 'dapukan') {
      db.prepare(
        'UPDATE rumus_dapukan SET nama = ?, persen_dapukan = ?, persen_ngajar = ?, persen_pendampingan = ?, urutan = ? WHERE id = ?',
      ).run(
        nama,
        Number(b.persen_dapukan) || 0,
        Number(b.persen_ngajar) || 0,
        Number(b.persen_pendampingan) || 0,
        Number(b.urutan) || 1,
        id,
      );
    } else if (type === 'harian') {
      db.prepare(
        'UPDATE rumus_harian SET nama = ?, nominal_harian = ?, default_jumlah = ?, urutan = ? WHERE id = ?',
      ).run(nama, Number(b.nominal_harian) || 0, Number(b.default_jumlah) || 30, Number(b.urutan) || 1, id);
    } else if (type === 'tim_kurikulum') {
      db.prepare(
        'UPDATE rumus_tim_kurikulum SET nama = ?, persentase = ?, default_jumlah = ?, urutan = ? WHERE id = ?',
      ).run(nama, Number(b.persentase) || 0, Number(b.default_jumlah) || 1, Number(b.urutan) || 1, id);
    } else if (type === 'tim_kesiswaan') {
      db.prepare(
        'UPDATE rumus_tim_kesiswaan SET nama = ?, persentase = ?, default_jumlah = ?, urutan = ? WHERE id = ?',
      ).run(nama, Number(b.persentase) || 0, Number(b.default_jumlah) || 1, Number(b.urutan) || 1, id);
    } else {
      res.status(400).json({ error: 'Tipe rumus tidak valid.' });
      return;
    }
    res.json(getAllFormulas());
  },
);

app.delete(
  '/api/kesejahteraan/rumus/:type/:id',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const type = req.params.type;
    const id = Number(req.params.id);
    const tableMap: Record<string, string> = {
      status: 'rumus_status',
      dapukan: 'rumus_dapukan',
      harian: 'rumus_harian',
      tim_kurikulum: 'rumus_tim_kurikulum',
      tim_kesiswaan: 'rumus_tim_kesiswaan',
    };
    const table = tableMap[type];
    if (!table) {
      res.status(400).json({ error: 'Tipe rumus tidak valid.' });
      return;
    }
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    res.json(getAllFormulas());
  },
);

app.get(
  '/api/kesejahteraan/bulanan',
  requireAuth,
  requireRoles('Administrator', 'Viewer'),
  (req: AuthenticatedRequest, res: Response) => {
    const periode = typeof req.query.periode === 'string' ? req.query.periode : '2026-12';
    const formulas = getAllFormulas();
    const staffRows = db
      .prepare("SELECT * FROM users WHERE role = 'Petugas' AND aktif = 1 ORDER BY no_urut ASC, id ASC")
      .all() as unknown as Array<Record<string, unknown>>;

    const savedRows = db
      .prepare('SELECT * FROM kesejahteraan_bulanan WHERE periode = ?')
      .all(periode) as unknown as Array<Record<string, unknown>>;
    const savedMap = new Map<number, Record<string, unknown>>();
    for (const r of savedRows) {
      savedMap.set(Number(r.petugas_id), r);
    }

    const result: KesejahteraanBulanan[] = staffRows.map((raw) => {
      const p = mapUserRow(raw);
      const saved = savedMap.get(p.id);
      if (saved) {
        return {
          id: Number(saved.id),
          periode,
          petugas_id: p.id,
          nama: p.nama,
          no_urut: p.no_urut,
          jk: p.jk,
          status_snapshot: String(saved.status_snapshot),
          dapukan_snapshot: String(saved.dapukan_snapshot),
          harian_snapshot: String(saved.harian_snapshot),
          tim_kurikulum_snapshot: String(saved.tim_kurikulum_snapshot),
          tim_kesiswaan_snapshot: String(saved.tim_kesiswaan_snapshot),
          via_snapshot: saved.via_snapshot === 'Cash' ? 'Cash' : 'TF',
          istri_snapshot: Number(saved.istri_snapshot),
          anak_snapshot: Number(saved.anak_snapshot),
          jml_ngajar: Number(saved.jml_ngajar),
          persen_pendampingan: Number(saved.persen_pendampingan),
          jml_pendampingan: Number(saved.jml_pendampingan),
          jml_tim_kurikulum: Number(saved.jml_tim_kurikulum),
          jml_tim_kesiswaan: Number(saved.jml_tim_kesiswaan),
          jml_harian: Number(saved.jml_harian),
          lama_masa_bakti: Number(saved.lama_masa_bakti),
          nominal_dapukan: Number(saved.nominal_dapukan),
          nominal_status: Number(saved.nominal_status),
          nominal_ngajar: Number(saved.nominal_ngajar),
          nominal_pendampingan: Number(saved.nominal_pendampingan),
          nominal_tim_kurikulum: Number(saved.nominal_tim_kurikulum),
          nominal_tim_kesiswaan: Number(saved.nominal_tim_kesiswaan),
          nominal_masa_bakti: Number(saved.nominal_masa_bakti),
          nominal_istri: Number(saved.nominal_istri),
          nominal_anak: Number(saved.nominal_anak),
          nominal_harian: Number(saved.nominal_harian),
          total: Number(saved.total),
          is_manual: Boolean(saved.is_manual),
          updated_at: String(saved.updated_at),
        };
      }
      // Return dynamic calculation preview when period not saved yet
      const harianDefault =
        formulas.harianList.find((h) => h.nama.toLowerCase() === p.harian.toLowerCase())?.default_jumlah ?? 0;
      const timKurDefault =
        formulas.timKurikulumList.find((t) => t.nama.toLowerCase() === p.tim_kurikulum.toLowerCase())?.default_jumlah ?? 0;
      const timKesDefault =
        formulas.timKesiswaanList.find((t) => t.nama.toLowerCase() === p.tim_kesiswaan.toLowerCase())?.default_jumlah ?? 0;

      return hitungKesejahteraanPetugas({
        petugas: p,
        periode,
        formulas,
        jml_ngajar: 0,
        persen_pendampingan: p.dapukan === 'Pamong' ? 100 : 0,
        jml_tim_kurikulum: timKurDefault,
        jml_tim_kesiswaan: timKesDefault,
        jml_harian: harianDefault,
        is_manual: false,
      });
    });

    res.json(result);
  },
);

app.post(
  '/api/kesejahteraan/hitung-otomatis',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const b = req.body as { periode?: unknown; petugas_id?: unknown };
    const periode = typeof b.periode === 'string' ? b.periode : '2026-12';
    const dates = getSiklusBulananDates(periode);
    if (dates.length === 0) {
      res.status(400).json({ error: 'Format periode tidak valid (YYYY-MM).' });
      return;
    }

    const startDate = dates[0].iso;
    const endDate = dates[dates.length - 1].iso;
    const formulas = getAllFormulas();

    const targetPetugasId = b.petugas_id ? Number(b.petugas_id) : null;
    const staffRows = targetPetugasId
      ? (db
          .prepare("SELECT * FROM users WHERE role = 'Petugas' AND aktif = 1 AND id = ?")
          .all(targetPetugasId) as unknown as Array<Record<string, unknown>>)
      : (db
          .prepare("SELECT * FROM users WHERE role = 'Petugas' AND aktif = 1 ORDER BY no_urut ASC, id ASC")
          .all() as unknown as Array<Record<string, unknown>>);

    // Count Sudah attendance per petugas per kategori/bidang in period
    const presensiCounts = db
      .prepare(`
        SELECT p.petugas_id, k.bidang, k.kategori, COUNT(*) as cnt
        FROM presensi p
        JOIN kegiatan k ON k.id = p.kegiatan_id
        WHERE p.tanggal >= ? AND p.tanggal <= ? AND p.status = 'Sudah'
        GROUP BY p.petugas_id, k.bidang, k.kategori
      `)
      .all(startDate, endDate) as Array<{
      petugas_id: number;
      bidang: string;
      kategori: string;
      cnt: number;
    }>;

    const countMap = new Map<string, number>();
    for (const c of presensiCounts) {
      countMap.set(`${c.petugas_id}:${c.bidang}:${c.kategori}`, Number(c.cnt));
    }

    const upsert = db.prepare(`
      INSERT INTO kesejahteraan_bulanan (
        periode, petugas_id, status_snapshot, dapukan_snapshot, harian_snapshot,
        tim_kurikulum_snapshot, tim_kesiswaan_snapshot, via_snapshot,
        istri_snapshot, anak_snapshot, jml_ngajar, persen_pendampingan,
        jml_pendampingan, jml_tim_kurikulum, jml_tim_kesiswaan, jml_harian,
        lama_masa_bakti, nominal_dapukan, nominal_status, nominal_ngajar,
        nominal_pendampingan, nominal_tim_kurikulum, nominal_tim_kesiswaan,
        nominal_masa_bakti, nominal_istri, nominal_anak, nominal_harian, total, is_manual, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'))
      ON CONFLICT (periode, petugas_id) DO UPDATE SET
        status_snapshot = excluded.status_snapshot,
        dapukan_snapshot = excluded.dapukan_snapshot,
        harian_snapshot = excluded.harian_snapshot,
        tim_kurikulum_snapshot = excluded.tim_kurikulum_snapshot,
        tim_kesiswaan_snapshot = excluded.tim_kesiswaan_snapshot,
        via_snapshot = excluded.via_snapshot,
        istri_snapshot = excluded.istri_snapshot,
        anak_snapshot = excluded.anak_snapshot,
        jml_ngajar = excluded.jml_ngajar,
        persen_pendampingan = excluded.persen_pendampingan,
        jml_pendampingan = excluded.jml_pendampingan,
        jml_tim_kurikulum = excluded.jml_tim_kurikulum,
        jml_tim_kesiswaan = excluded.jml_tim_kesiswaan,
        jml_harian = excluded.jml_harian,
        lama_masa_bakti = excluded.lama_masa_bakti,
        nominal_dapukan = excluded.nominal_dapukan,
        nominal_status = excluded.nominal_status,
        nominal_ngajar = excluded.nominal_ngajar,
        nominal_pendampingan = excluded.nominal_pendampingan,
        nominal_tim_kurikulum = excluded.nominal_tim_kurikulum,
        nominal_tim_kesiswaan = excluded.nominal_tim_kesiswaan,
        nominal_masa_bakti = excluded.nominal_masa_bakti,
        nominal_istri = excluded.nominal_istri,
        nominal_anak = excluded.nominal_anak,
        nominal_harian = excluded.nominal_harian,
        total = excluded.total,
        is_manual = 0,
        updated_at = datetime('now')
    `);

    db.exec('BEGIN');
    try {
      for (const raw of staffRows) {
        const p = mapUserRow(raw);
        const ngajarCnt = countMap.get(`${p.id}:Kurikulum:Pokok`) ?? 0;
        const memantauCnt = countMap.get(`${p.id}:Kurikulum:Tambahan`) ?? 0;
        const pendampinganCnt =
          (countMap.get(`${p.id}:Kesiswaan:Pokok`) ?? 0) +
          (countMap.get(`${p.id}:Kesiswaan:Tambahan`) ?? 0);

        const targetPend = p.jk === 'P' ? formulas.config.target_pendampingan_p : formulas.config.target_pendampingan_l;
        const persenPend = targetPend > 0 ? Math.min(100, Math.round((pendampinganCnt / targetPend) * 100)) : 0;

        const timKurDefault =
          p.tim_kurikulum === 'Pemantau'
            ? memantauCnt
            : formulas.timKurikulumList.find((t) => t.nama.toLowerCase() === p.tim_kurikulum.toLowerCase())
                ?.default_jumlah ?? 0;
        const timKesDefault =
          formulas.timKesiswaanList.find((t) => t.nama.toLowerCase() === p.tim_kesiswaan.toLowerCase())
            ?.default_jumlah ?? 0;
        const harianDefault =
          formulas.harianList.find((h) => h.nama.toLowerCase() === p.harian.toLowerCase())?.default_jumlah ?? 0;

        const calc = hitungKesejahteraanPetugas({
          petugas: p,
          periode,
          formulas,
          jml_ngajar: ngajarCnt,
          persen_pendampingan: persenPend,
          jml_pendampingan: pendampinganCnt,
          jml_tim_kurikulum: timKurDefault,
          jml_tim_kesiswaan: timKesDefault,
          jml_harian: harianDefault,
          is_manual: false,
        });

        upsert.run(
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
          calc.total,
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ calculated: staffRows.length });
  },
);

app.post(
  '/api/kesejahteraan/bulanan',
  requireAuth,
  requireRoles('Administrator'),
  (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as {
      periode?: string;
      entries?: Array<{
        petugas_id: number;
        status_snapshot?: string;
        dapukan_snapshot?: string;
        harian_snapshot?: string;
        tim_kurikulum_snapshot?: string;
        tim_kesiswaan_snapshot?: string;
        istri_snapshot?: number;
        anak_snapshot?: number;
        jml_ngajar: number;
        persen_pendampingan: number;
        jml_pendampingan?: number;
        jml_tim_kurikulum: number;
        jml_tim_kesiswaan: number;
        jml_harian: number;
        lama_masa_bakti?: number;
      }>;
    };

    const periode = typeof body.periode === 'string' ? body.periode : '2026-12';
    const entries = Array.isArray(body.entries) ? body.entries : [];
    if (entries.length === 0) {
      res.status(400).json({ error: 'Tidak ada data kesejahteraan untuk disimpan.' });
      return;
    }

    const formulas = getAllFormulas();
    const upsert = db.prepare(`
      INSERT INTO kesejahteraan_bulanan (
        periode, petugas_id, status_snapshot, dapukan_snapshot, harian_snapshot,
        tim_kurikulum_snapshot, tim_kesiswaan_snapshot, via_snapshot,
        istri_snapshot, anak_snapshot, jml_ngajar, persen_pendampingan,
        jml_pendampingan, jml_tim_kurikulum, jml_tim_kesiswaan, jml_harian,
        lama_masa_bakti, nominal_dapukan, nominal_status, nominal_ngajar,
        nominal_pendampingan, nominal_tim_kurikulum, nominal_tim_kesiswaan,
        nominal_masa_bakti, nominal_istri, nominal_anak, nominal_harian, total, is_manual, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'))
      ON CONFLICT (periode, petugas_id) DO UPDATE SET
        status_snapshot = excluded.status_snapshot,
        dapukan_snapshot = excluded.dapukan_snapshot,
        harian_snapshot = excluded.harian_snapshot,
        tim_kurikulum_snapshot = excluded.tim_kurikulum_snapshot,
        tim_kesiswaan_snapshot = excluded.tim_kesiswaan_snapshot,
        via_snapshot = excluded.via_snapshot,
        istri_snapshot = excluded.istri_snapshot,
        anak_snapshot = excluded.anak_snapshot,
        jml_ngajar = excluded.jml_ngajar,
        persen_pendampingan = excluded.persen_pendampingan,
        jml_pendampingan = excluded.jml_pendampingan,
        jml_tim_kurikulum = excluded.jml_tim_kurikulum,
        jml_tim_kesiswaan = excluded.jml_tim_kesiswaan,
        jml_harian = excluded.jml_harian,
        lama_masa_bakti = excluded.lama_masa_bakti,
        nominal_dapukan = excluded.nominal_dapukan,
        nominal_status = excluded.nominal_status,
        nominal_ngajar = excluded.nominal_ngajar,
        nominal_pendampingan = excluded.nominal_pendampingan,
        nominal_tim_kurikulum = excluded.nominal_tim_kurikulum,
        nominal_tim_kesiswaan = excluded.nominal_tim_kesiswaan,
        nominal_masa_bakti = excluded.nominal_masa_bakti,
        nominal_istri = excluded.nominal_istri,
        nominal_anak = excluded.nominal_anak,
        nominal_harian = excluded.nominal_harian,
        total = excluded.total,
        is_manual = 1,
        updated_at = datetime('now')
    `);

    db.exec('BEGIN');
    try {
      for (const entry of entries) {
        const userRow = db
          .prepare("SELECT * FROM users WHERE id = ? AND role = 'Petugas'")
          .get(entry.petugas_id) as unknown as Record<string, unknown> | undefined;
        if (!userRow) continue;
        const p = mapUserRow(userRow);

        const calc = hitungKesejahteraanPetugas({
          petugas: p,
          periode,
          formulas,
          jml_ngajar: entry.jml_ngajar,
          persen_pendampingan: entry.persen_pendampingan,
          jml_pendampingan: entry.jml_pendampingan,
          jml_tim_kurikulum: entry.jml_tim_kurikulum,
          jml_tim_kesiswaan: entry.jml_tim_kesiswaan,
          jml_harian: entry.jml_harian,
          lama_masa_bakti: entry.lama_masa_bakti,
          status_override: entry.status_snapshot,
          dapukan_override: entry.dapukan_snapshot,
          harian_override: entry.harian_snapshot,
          tim_kurikulum_override: entry.tim_kurikulum_snapshot,
          tim_kesiswaan_override: entry.tim_kesiswaan_snapshot,
          istri_override: entry.istri_snapshot,
          anak_override: entry.anak_snapshot,
          is_manual: true,
        });

        upsert.run(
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
          calc.total,
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    res.json({ saved: entries.length });
  },
);

app.get('/api/kesejahteraan/slip', requireAuth, (req: AuthenticatedRequest, res: Response) => {
  const authUser = req.authUser!;
  const periode = typeof req.query.periode === 'string' ? req.query.periode : '2026-12';
  const petugasId =
    authUser.role === 'Petugas'
      ? authUser.userId
      : Number(req.query.petugas_id) || 0;

  if (!petugasId) {
    res.status(400).json({ error: 'Pilih petugas untuk melihat Slip Ukhro.' });
    return;
  }

  const userRow = db
    .prepare("SELECT * FROM users WHERE id = ? AND role = 'Petugas'")
    .get(petugasId) as unknown as Record<string, unknown> | undefined;
  if (!userRow) {
    res.status(404).json({ error: 'Data petugas tidak ditemukan.' });
    return;
  }

  const p = mapUserRow(userRow);
  const saved = db
    .prepare('SELECT * FROM kesejahteraan_bulanan WHERE periode = ? AND petugas_id = ?')
    .get(periode, petugasId) as unknown as Record<string, unknown> | undefined;

  if (saved) {
    res.json({
      id: Number(saved.id),
      periode,
      petugas_id: p.id,
      nama: p.nama,
      no_urut: p.no_urut,
      jk: p.jk,
      status_snapshot: String(saved.status_snapshot),
      dapukan_snapshot: String(saved.dapukan_snapshot),
      harian_snapshot: String(saved.harian_snapshot),
      tim_kurikulum_snapshot: String(saved.tim_kurikulum_snapshot),
      tim_kesiswaan_snapshot: String(saved.tim_kesiswaan_snapshot),
      via_snapshot: saved.via_snapshot === 'Cash' ? 'Cash' : 'TF',
      istri_snapshot: Number(saved.istri_snapshot),
      anak_snapshot: Number(saved.anak_snapshot),
      jml_ngajar: Number(saved.jml_ngajar),
      persen_pendampingan: Number(saved.persen_pendampingan),
      jml_pendampingan: Number(saved.jml_pendampingan),
      jml_tim_kurikulum: Number(saved.jml_tim_kurikulum),
      jml_tim_kesiswaan: Number(saved.jml_tim_kesiswaan),
      jml_harian: Number(saved.jml_harian),
      lama_masa_bakti: Number(saved.lama_masa_bakti),
      nominal_dapukan: Number(saved.nominal_dapukan),
      nominal_status: Number(saved.nominal_status),
      nominal_ngajar: Number(saved.nominal_ngajar),
      nominal_pendampingan: Number(saved.nominal_pendampingan),
      nominal_tim_kurikulum: Number(saved.nominal_tim_kurikulum),
      nominal_tim_kesiswaan: Number(saved.nominal_tim_kesiswaan),
      nominal_masa_bakti: Number(saved.nominal_masa_bakti),
      nominal_istri: Number(saved.nominal_istri),
      nominal_anak: Number(saved.nominal_anak),
      nominal_harian: Number(saved.nominal_harian),
      total: Number(saved.total),
      is_manual: Boolean(saved.is_manual),
    });
    return;
  }

  // Fallback preview calculation if period hasn't been saved yet
  const formulas = getAllFormulas();
  const calc = hitungKesejahteraanPetugas({
    petugas: p,
    periode,
    formulas,
    jml_ngajar: 0,
    persen_pendampingan: 0,
    jml_tim_kurikulum: 0,
    jml_tim_kesiswaan: 0,
    jml_harian: 0,
    is_manual: false,
  });
  res.json(calc);
});

// ==========================================
// VITE / STATIC SERVING
// ==========================================

const PORT = 3000;

async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIKKU-AMBS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SIKKU-AMBS server:', err);
  process.exit(1);
});
