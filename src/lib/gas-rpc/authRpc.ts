import { prisma } from '@/lib/prisma';
import {
  GasUser,
  formatWibDateTime,
  formatWibCompactDate,
  hashGasPassword,
  verifyUserPassword,
  signGasToken,
  verifyGasToken,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  logGasActivity,
  getSettingJson,
  setSettingJson,
} from './context';
import { ensureSeedUsers } from '@/lib/seed';

export async function handleAuthLogin(username: string, password: string) {
  await ensureSeedUsers();
  if (!username || !password) {
    return { success: false, message: 'Username dan password wajib diisi.' };
  }

  const uLower = String(username).trim().toLowerCase();
  const user = await prisma.user.findUnique({ where: { username: uLower } });
  if (!user) {
    return { success: false, message: 'Username tidak ditemukan.' };
  }
  if (user.status !== 'Aktif') {
    return { success: false, message: 'Akun Anda dinonaktifkan. Silakan hubungi Administrator/Owner.' };
  }

  const ok = await verifyUserPassword(password, user.passwordHash);
  if (!ok) {
    return { success: false, message: 'Password salah. Periksa kembali huruf besar/kecil Anda.' };
  }

  const nowStr = formatWibDateTime();
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLogin: nowStr, loginPwdRef: password },
  });

  const sessionProfile: GasUser = {
    userId: user.id,
    username: user.username,
    namaLengkap: user.namaLengkap,
    departemen: user.departemen,
    role: user.role,
    loginAt: nowStr,
  };

  const token = await signGasToken(sessionProfile);
  await logGasActivity(user.id, user.username, 'Login Berhasil', 'Auth', user.id, '-', 'Sesi Aktif', 'Pengguna masuk ke sistem');

  return {
    success: true,
    message: 'Login berhasil. Selamat datang, ' + user.namaLengkap + '!',
    token,
    user: sessionProfile,
  };
}

export async function handleVerifySession(token?: string | null, cookieUser?: GasUser | null) {
  if (token) {
    const v = await verifyGasToken(token);
    if (v) return v;
  }
  return cookieUser || null;
}

export async function handleLogout(token?: string | null, cookieUser?: GasUser | null) {
  const user = (await verifyGasToken(token)) || cookieUser;
  if (user) {
    await logGasActivity(user.userId, user.username, 'Logout', 'Auth', user.userId, 'Sesi Aktif', 'Sesi Berakhir', 'Pengguna keluar sistem');
  }
  return { success: true, message: 'Logout berhasil.' };
}

export async function handleChangePassword(
  userId: string,
  oldPass: string,
  newPass: string,
  token?: string | null,
  cookieUser?: GasUser | null
) {
  const user = await requireGasUser(token, cookieUser);
  if (user.userId !== userId) {
    return { success: false, message: 'Sesi tidak valid.' };
  }
  const dbUser = await prisma.user.findUnique({ where: { id: userId } });
  if (!dbUser) return { success: false, message: 'Pengguna tidak ditemukan.' };
  const ok = await verifyUserPassword(oldPass, dbUser.passwordHash);
  if (!ok) return { success: false, message: 'Password lama salah.' };

  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: hashGasPassword(newPass), loginPwdRef: newPass },
  });
  await logGasActivity(user.userId, user.username, 'Ubah Password', 'Users', userId, 'Hash Lama', 'Hash Baru', 'Pengguna mengganti sandi mandiri');
  return { success: true, message: 'Password berhasil diubah!' };
}

export async function handleGetUsers(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengelola pengguna.');
  }
  const isOwner = isOwnerRole(user.role);
  const rows = await prisma.user.findMany({ orderBy: { id: 'asc' } });
  return rows.map((u) => {
    const obj: Record<string, unknown> = {
      userId: u.id,
      username: u.username,
      namaLengkap: u.namaLengkap,
      nomorHp: u.nomorHp || '-',
      departemen: u.departemen,
      role: u.role,
      status: u.status,
      createdAt: u.createdAt || '-',
      lastLogin: u.lastLogin || '-',
    };
    if (isOwner) {
      obj.loginPassword = u.loginPwdRef || '';
    }
    return obj;
  });
}

export async function handleSaveUser(userData: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang berhak menambah atau mengubah akun pengguna.');
  }

  const now = formatWibDateTime();
  if (userData?.userId) {
    const existing = await prisma.user.findUnique({ where: { id: userData.userId } });
    if (!existing) return { success: false, message: 'ID pengguna tidak ditemukan.' };
    const pwd = userData.password && String(userData.password).trim() !== '' ? String(userData.password) : null;
    await prisma.user.update({
      where: { id: userData.userId },
      data: {
        namaLengkap: userData.namaLengkap ?? existing.namaLengkap,
        nomorHp: userData.nomorHp ?? existing.nomorHp,
        departemen: userData.departemen ?? existing.departemen,
        role: userData.role ?? existing.role,
        status: userData.status ?? existing.status,
        ...(pwd ? { passwordHash: hashGasPassword(pwd), loginPwdRef: pwd } : {}),
      },
    });
    await logGasActivity(user.userId, user.username, 'Edit Pengguna', 'Users', userData.userId, '-', JSON.stringify(userData), 'Update profil pengguna');
    return { success: true, message: 'Data pengguna berhasil diperbarui.' };
  }

  const uname = String(userData.username || '').trim().toLowerCase();
  if (!uname) throw new Error('Username wajib diisi.');
  const dup = await prisma.user.findUnique({ where: { username: uname } });
  if (dup) throw new Error('Username "' + uname + '" sudah dipakai.');

  const count = await prisma.user.count();
  const newId = 'USR-' + formatWibCompactDate() + '-' + String(count + 1).padStart(3, '0');
  const initPass = userData.password || 'artees123';
  await prisma.user.create({
    data: {
      id: newId,
      username: uname,
      passwordHash: hashGasPassword(initPass),
      loginPwdRef: initPass,
      namaLengkap: userData.namaLengkap || uname,
      nomorHp: userData.nomorHp || '-',
      departemen: userData.departemen || 'Umum',
      role: userData.role || 'ADMIN',
      status: 'Aktif',
      createdAt: now,
      lastLogin: '-',
    },
  });
  await logGasActivity(user.userId, user.username, 'Tambah Pengguna', 'Users', newId, '-', uname, 'Membuat akun baru');
  return { success: true, message: 'Pengguna baru berhasil ditambahkan dengan ID: ' + newId };
}

export async function handleDeleteUser(userId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang berhak menghapus/menonaktifkan akun pengguna.');
  }
  if (user.userId === userId) {
    throw new Error('Tidak dapat menghapus akun yang sedang Anda gunakan.');
  }
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target) throw new Error('Pengguna tidak ditemukan.');
  if (target.role === 'OWNER') throw new Error('Akun Owner utama tidak dapat dihapus.');

  await prisma.user.delete({ where: { id: userId } });
  await logGasActivity(user.userId, user.username, 'Hapus Pengguna', 'Users', userId, target.namaLengkap, 'Dihapus', 'Hapus akun pengguna');
  return { success: true, message: 'Akun "' + target.namaLengkap + '" berhasil dihapus.' };
}

export async function handleGetAppBranding() {
  const [appLogoRow, brandLogoRow] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: 'APP_LOGO_URL' } }),
    prisma.appSetting.findUnique({ where: { key: 'BRAND_LOGO_DATA_URI' } }),
  ]);
  return { logoUrl: appLogoRow?.value || brandLogoRow?.value || '/gas/logo.svg' };
}

export async function handleSaveAppLogo(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah logo aplikasi.');
  }
  if (payload && payload.reset) {
    await prisma.appSetting.deleteMany({ where: { key: 'APP_LOGO_URL' } });
    const brandLogoRow = await prisma.appSetting.findUnique({ where: { key: 'BRAND_LOGO_DATA_URI' } });
    await logGasActivity(user.userId, user.username, 'Reset Logo Aplikasi', 'Settings', 'APP_LOGO', '-', 'Default', 'Reset logo aplikasi');
    return { success: true, logoUrl: brandLogoRow?.value || '/gas/logo.svg', message: 'Logo aplikasi dikembalikan ke default!' };
  }
  const base64Data = String(payload?.base64Data || '');
  if (!base64Data) throw new Error('Data gambar logo tidak ditemukan.');
  const mime = payload?.mimeType || 'image/png';
  const dataUri = base64Data.includes('base64,') ? base64Data : `data:${mime};base64,${base64Data}`;
  await setSettingJson('APP_LOGO_URL', dataUri);
  await logGasActivity(user.userId, user.username, 'Ganti Logo Aplikasi', 'Settings', 'APP_LOGO', '-', 'Custom Logo', 'Update logo aplikasi');
  return { success: true, logoUrl: dataUri, message: 'Logo aplikasi berhasil diperbarui!' };
}

export async function handleGetActivityLogs(limitOrOpts: unknown, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat melihat riwayat aktivitas.');
  }

  const mapLogRow = (r: any) => ({
    logId: r.id,
    waktu: r.waktu,
    userId: r.userId || '-',
    username: r.username || '-',
    aktivitas: r.aktivitas,
    modul: r.modul,
    dataTerkaitId: r.refId || '-',
    nilaiSebelum: r.nilaiSebelum || '-',
    nilaiSesudah: r.nilaiSesudah || '-',
    alasan: r.alasan || '-',
  });

  if (limitOrOpts && typeof limitOrOpts === 'object' && !Array.isArray(limitOrOpts)) {
    const opts = limitOrOpts as { page?: unknown; pageSize?: unknown; search?: unknown };
    const allowedSizes = [10, 25, 50, 100];
    const parsedSize = Number(opts.pageSize) || 25;
    const pageSize = allowedSizes.includes(parsedSize) ? parsedSize : 25;
    const q = opts.search ? String(opts.search).trim() : '';
    const where = q
      ? {
          OR: [
            { username: { contains: q, mode: 'insensitive' as const } },
            { aktivitas: { contains: q, mode: 'insensitive' as const } },
            { modul: { contains: q, mode: 'insensitive' as const } },
            { alasan: { contains: q, mode: 'insensitive' as const } },
            { refId: { contains: q, mode: 'insensitive' as const } },
          ],
        }
      : undefined;

    const totalItems = await prisma.activityLog.count({ where });
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const reqPage = Number(opts.page) || 1;
    const page = Math.min(Math.max(1, reqPage), totalPages);
    const rows = await prisma.activityLog.findMany({
      where,
      orderBy: { waktu: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });
    return {
      items: rows.map(mapLogRow),
      pagination: { page, pageSize, totalItems, totalPages },
    };
  }

  const maxRows = typeof limitOrOpts === 'number' && limitOrOpts > 0 ? Math.min(limitOrOpts, 500) : 150;
  const rows = await prisma.activityLog.findMany({
    orderBy: { waktu: 'desc' },
    take: maxRows,
  });
  return rows.map(mapLogRow);
}

export async function handleGetDriveStatus(token?: string | null, cookieUser?: GasUser | null) {
  await requireGasUser(token, cookieUser);
  const itemPhotos = await prisma.orderItem.count({
    where: { NOT: { fotoDepan: '' } },
  });
  const backupCount = await getSettingJson<number>('BACKUP_SNAPSHOT_COUNT', 1);
  return {
    success: true,
    connected: true,
    rootFolderUrl: '/migration',
    rootFolderName: 'Neon PostgreSQL + Cloud Storage (Klik Buka untuk Migrasi/Sync)',
    totalFoto: itemPhotos,
    totalBackup: backupCount,
  };
}

export async function handleBackupDatabase(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang berhak membuat backup database.');
  }
  const count = (await getSettingJson<number>('BACKUP_SNAPSHOT_COUNT', 0)) + 1;
  await setSettingJson('BACKUP_SNAPSHOT_COUNT', count);
  const backupName = 'BACKUP_NEON_ARTEES_' + formatWibCompactDate() + '_' + Date.now().toString().slice(-6);
  await logGasActivity(user.userId, user.username, 'Backup Database', 'Backup', backupName, '-', 'Neon Snapshot', 'Snapshot backup #' + count);
  return {
    success: true,
    message: 'Snapshot database Neon PostgreSQL tercatat!',
    backupName,
    url: '/migration',
    date: formatWibDateTime(),
  };
}
