import { prisma } from '@/lib/prisma';
import {
  isUserActiveInDb,
  invalidateUserStatusCache,
  completeLoginSecurityUpdate,
  generateStrongTempPassword,
  hashPasswordBcrypt,
  isBcryptHash,
} from '@/lib/auth';
import {
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  clearLoginRateLimit,
} from '@/lib/rateLimit';
import {
  GasUser,
  formatWibDateTime,
  formatWibCompactDate,
  verifyUserPassword,
  signGasToken,
  verifyGasToken,
  requireGasUser,
  isOwnerRole,
  isOwnerOrAdminRole,
  isKepalaProduksiRole,
  logGasActivity,
  getSettingJson,
  setSettingJson,
} from './context';
import { ensureSeedUsers } from '@/lib/seed';
import {
  getAppBrandingLogoMeta,
  getAppSignatureMeta,
  getUserAvatarMetaMap,
  dehydrateRawPhotoValue,
  withServerMicroCache,
} from './mediaCache';
import {
  MAX_COMPACT_IMAGE_BYTES,
  canAccessSignatureOrPaymentRole,
  validateAndNormalizeDataUri,
} from '@/lib/mediaSecurity';

export const DEFAULT_BUSINESS_PROFILE = {
  namaUsaha: 'ARTEES SUBLIME PRINTING',
  tagline: 'Custom Jersey & Sublimation',
  whatsapp: '0819-0220-0744',
  alamat: 'RUKO B, Jl. Nagrog No.30, RT.03/RW.02, Kel. Pasirwangi, Kec. Ujung Berung, Kota Bandung, Jawa Barat 40618',
  bankName: 'Bank BCA',
  bankAccount: '2832989089',
  bankHolder: 'Fitria Noviani',
  termsPelanggan: 'Pembayaran DP minimal 50% sebelum produksi dimulai. Pelunasan wajib dilakukan sebelum pengiriman barang.',
  termsJahit: 'Pembayaran upah jahit mingguan dihitung berdasarkan akumulasi global per model dari seluruh Surat Jalan yang telah diterima dan lolos verifikasi bagian Packing.',
};

function sanitizeBusinessProfileInput(raw: any) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const pick = (key: keyof typeof DEFAULT_BUSINESS_PROFILE) => {
    const v = String(src[key] ?? '').trim();
    return v || DEFAULT_BUSINESS_PROFILE[key];
  };
  return {
    namaUsaha: pick('namaUsaha'),
    tagline: pick('tagline'),
    whatsapp: pick('whatsapp'),
    alamat: pick('alamat'),
    bankName: pick('bankName'),
    bankAccount: pick('bankAccount'),
    bankHolder: pick('bankHolder'),
    termsPelanggan: pick('termsPelanggan'),
    termsJahit: pick('termsJahit'),
  };
}

function normalizeImageDataUri(base64Data: unknown, mimeType?: unknown): string {
  return validateAndNormalizeDataUri(base64Data, 'RASTER_IMAGE_ONLY', {
    mimeHint: mimeType || 'image/png',
    maxBytes: MAX_COMPACT_IMAGE_BYTES,
  }).dataUri;
}

export async function handleAuthLogin(username: string, password: string, clientIp = 'direct-local') {
  await ensureSeedUsers();
  if (!username || !password) {
    return { success: false, message: 'Username dan password wajib diisi.' };
  }

  const uLower = String(username).trim().toLowerCase();
  const limitCheck = checkLoginRateLimit(clientIp, uLower);
  if (!limitCheck.allowed) {
    return { success: false, message: limitCheck.message };
  }

  const user = await prisma.user.findUnique({ where: { username: uLower } });
  if (!user) {
    recordFailedLoginAttempt(clientIp, uLower);
    return { success: false, message: 'Username tidak ditemukan.' };
  }
  if (user.status !== 'Aktif') {
    recordFailedLoginAttempt(clientIp, uLower);
    return { success: false, message: 'Akun Anda dinonaktifkan. Silakan hubungi Administrator/Owner.' };
  }

  const ok = await verifyUserPassword(password, user.passwordHash);
  if (!ok) {
    recordFailedLoginAttempt(clientIp, uLower);
    return { success: false, message: 'Password salah. Periksa kembali huruf besar/kecil Anda.' };
  }

  clearLoginRateLimit(clientIp, uLower);
  invalidateUserStatusCache(user.id);

  const nowStr = formatWibDateTime();
  await completeLoginSecurityUpdate(user, password, nowStr);

  const avatarMap = await getUserAvatarMetaMap();
  const sessionProfile: GasUser & { avatarUrl?: string } = {
    userId: user.id,
    username: user.username,
    namaLengkap: user.namaLengkap,
    departemen: user.departemen,
    role: user.role,
    loginAt: nowStr,
    avatarUrl: avatarMap[user.id] || '',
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
  const resolved = (token ? await verifyGasToken(token) : null) || cookieUser || null;
  if (!resolved || !resolved.userId) return null;
  if (!(await isUserActiveInDb(resolved.userId))) return null;
  const avatarMap = await getUserAvatarMetaMap();
  return {
    ...resolved,
    avatarUrl: avatarMap[resolved.userId] || '',
  };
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

  const cleanNew = String(newPass || '');
  if (cleanNew.trim().length < 6) {
    return { success: false, message: 'Password baru minimal 6 karakter.' };
  }

  const newBcryptHash = await hashPasswordBcrypt(cleanNew);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: newBcryptHash, loginPwdRef: null },
  });
  await logGasActivity(user.userId, user.username, 'Ubah Password', 'Users', userId, 'Hash Lama', 'Bcrypt', 'Pengguna mengganti sandi mandiri');
  return { success: true, message: 'Password berhasil diubah!' };
}

export async function handleGetTeamChatContacts(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const canInitiateDmAll = isOwnerOrAdminRole(user.role);
  const rows = await prisma.user.findMany({
    where: { status: 'Aktif' },
    select: { id: true, username: true, namaLengkap: true, role: true },
  });

  const roleRank = (r: string) => {
    const up = String(r || '').toUpperCase();
    if (up === 'OWNER' || up === 'SUPERADMIN') return 0;
    if (up === 'ADMIN' || up === 'ADMIN_OPERASIONAL') return 1;
    if (up === 'KEPALA_PRODUKSI' || up === 'HEAD_OF_PRODUCTION') return 2;
    if (up === 'SUBLIM') return 3;
    if (up === 'CUTTING') return 4;
    if (up === 'QC') return 5;
    if (up === 'PACKING') return 6;
    return 9;
  };

  const sanitizeKey = (s: string) => String(s || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  const myKey = sanitizeKey(user.userId || user.username);

  const contacts = rows
    .filter((u) => u.id !== user.userId)
    .filter((u) => canInitiateDmAll || isOwnerOrAdminRole(u.role))
    .sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.namaLengkap.localeCompare(b.namaLengkap, 'id'))
    .map((u) => {
      const targetKey = sanitizeKey(u.id || u.username);
      const dmRoomId = [myKey, targetKey].sort().join('__');
      return {
        userId: u.id,
        username: u.username,
        namaLengkap: u.namaLengkap,
        role: u.role,
        dmRoomId,
      };
    });

  return { canInitiateDmAll, contacts };
}

export async function handleGetUsers(token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengelola pengguna.');
  }
  const isOwner = isOwnerRole(user.role);
  const [rows, avatarMap] = await Promise.all([
    prisma.user.findMany({ orderBy: { id: 'asc' } }),
    getUserAvatarMetaMap(),
  ]);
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
      avatarUrl: avatarMap[u.id] || '',
    };
    if (isOwner) {
      obj.hasBcrypt = isBcryptHash(u.passwordHash);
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
    const pwd = userData.password && String(userData.password).trim() !== '' ? String(userData.password).trim() : null;
    const pwdHash = pwd ? await hashPasswordBcrypt(pwd) : undefined;
    await prisma.user.update({
      where: { id: userData.userId },
      data: {
        namaLengkap: userData.namaLengkap ?? existing.namaLengkap,
        nomorHp: userData.nomorHp ?? existing.nomorHp,
        departemen: userData.departemen ?? existing.departemen,
        role: userData.role ?? existing.role,
        status: userData.status ?? existing.status,
        loginPwdRef: null,
        ...(pwdHash ? { passwordHash: pwdHash } : {}),
      },
    });
    invalidateUserStatusCache(userData.userId);
    let avatarUrl: string | undefined;
    if (userData?.resetAvatar) {
      await prisma.appSetting.deleteMany({ where: { key: `USER_AVATAR_${userData.userId}` } });
      avatarUrl = '';
    } else if (userData?.avatarBase64) {
      const dataUri = normalizeImageDataUri(userData.avatarBase64, userData.avatarMimeType);
      await setSettingJson(`USER_AVATAR_${userData.userId}`, dataUri);
      avatarUrl = dehydrateRawPhotoValue(dataUri, { type: 'avatar', id: userData.userId });
    }
    await logGasActivity(user.userId, user.username, 'Edit Pengguna', 'Users', userData.userId, '-', existing.username, pwdHash ? 'Update profil & sandi bcrypt pengguna' : 'Update profil pengguna');
    return { success: true, userId: userData.userId, avatarUrl, message: 'Data pengguna berhasil diperbarui.' };
  }

  const uname = String(userData.username || '').trim().toLowerCase();
  if (!uname) throw new Error('Username wajib diisi.');
  const dup = await prisma.user.findUnique({ where: { username: uname } });
  if (dup) throw new Error('Username "' + uname + '" sudah dipakai.');

  const count = await prisma.user.count();
  const newId = 'USR-' + formatWibCompactDate() + '-' + String(count + 1).padStart(3, '0');
  const providedPass = userData.password && String(userData.password).trim() !== '' ? String(userData.password).trim() : '';
  const generatedPass = providedPass ? '' : generateStrongTempPassword(12);
  const initPass = providedPass || generatedPass;
  const initHash = await hashPasswordBcrypt(initPass);
  await prisma.user.create({
    data: {
      id: newId,
      username: uname,
      passwordHash: initHash,
      loginPwdRef: null,
      namaLengkap: userData.namaLengkap || uname,
      nomorHp: userData.nomorHp || '-',
      departemen: userData.departemen || 'Umum',
      role: userData.role || 'ADMIN',
      status: 'Aktif',
      createdAt: now,
      lastLogin: '-',
    },
  });
  let newAvatarUrl = '';
  if (userData?.avatarBase64) {
    const dataUri = normalizeImageDataUri(userData.avatarBase64, userData.avatarMimeType);
    await setSettingJson(`USER_AVATAR_${newId}`, dataUri);
    newAvatarUrl = dehydrateRawPhotoValue(dataUri, { type: 'avatar', id: newId });
  }
  await logGasActivity(user.userId, user.username, 'Tambah Pengguna', 'Users', newId, '-', uname, 'Membuat akun baru');
  return {
    success: true,
    userId: newId,
    avatarUrl: newAvatarUrl,
    ...(generatedPass ? { tempPassword: generatedPass } : {}),
    message: 'Pengguna baru berhasil ditambahkan dengan ID: ' + newId,
  };
}

/**
 * Generates a cryptographically strong temporary password (Owner-only), stores only its
 * bcrypt hash, clears loginPwdRef, logs the reset event without logging secrets, and
 * returns the one-time password to the Owner UI.
 */
export async function handleResetUserPassword(targetUserId: string, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner yang berhak melakukan Reset Sandi Cepat.');
  }

  const id = String(targetUserId || '').trim();
  if (!id) throw new Error('ID pengguna wajib diisi.');

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, username: true, namaLengkap: true },
  });
  if (!target) throw new Error('Akun pengguna tidak ditemukan.');

  const tempPassword = generateStrongTempPassword(12);
  const newHash = await hashPasswordBcrypt(tempPassword);

  await prisma.user.update({
    where: { id: target.id },
    data: { passwordHash: newHash, loginPwdRef: null },
  });
  invalidateUserStatusCache(target.id);

  await logGasActivity(
    user.userId,
    user.username,
    'Reset Sandi Cepat',
    'Users',
    target.id,
    '-',
    target.username,
    `Owner mereset sandi sementara untuk akun ${target.username}`
  );

  return {
    success: true,
    userId: target.id,
    username: target.username,
    namaLengkap: target.namaLengkap,
    tempPassword,
    message: `Sandi baru untuk ${target.username} berhasil dibuat (hanya ditampilkan satu kali).`,
  };
}

export async function handleSaveUserAvatar(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const targetUserId = String(payload?.userId || user.userId || '').trim();
  if (!targetUserId) throw new Error('ID pengguna tidak ditemukan.');
  if (!isOwnerRole(user.role) && user.userId !== targetUserId) {
    throw new Error('Akses ditolak: Hanya Owner atau pemilik akun yang dapat mengganti foto profil ini.');
  }
  const targetUser = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true, username: true } });
  if (!targetUser) throw new Error('Akun pengguna tidak ditemukan.');

  const key = `USER_AVATAR_${targetUserId}`;
  if (payload?.reset) {
    await prisma.appSetting.deleteMany({ where: { key } });
    await logGasActivity(user.userId, user.username, 'Hapus Foto Role', 'Users', targetUserId, '-', 'Default Inisial', `Reset foto profil ${targetUser.username}`);
    return { success: true, userId: targetUserId, avatarUrl: '', message: 'Foto profil berhasil dihapus.' };
  }

  const dataUri = normalizeImageDataUri(payload?.base64Data, payload?.mimeType);
  await setSettingJson(key, dataUri);
  const avatarUrl = dehydrateRawPhotoValue(dataUri, { type: 'avatar', id: targetUserId });
  await logGasActivity(user.userId, user.username, 'Upload Foto Role', 'Users', targetUserId, '-', 'Custom Avatar', `Update foto profil ${targetUser.username}`);
  return { success: true, userId: targetUserId, avatarUrl, message: `Foto profil @${targetUser.username} berhasil disimpan!` };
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
  await prisma.appSetting.deleteMany({ where: { key: `USER_AVATAR_${userId}` } });
  await logGasActivity(user.userId, user.username, 'Hapus Pengguna', 'Users', userId, target.namaLengkap, 'Dihapus', 'Hapus akun pengguna');
  return { success: true, message: 'Akun "' + target.namaLengkap + '" berhasil dihapus.' };
}

export async function handleGetAppBranding(token?: string | null, cookieUser?: GasUser | null) {
  const verified = (token ? await verifyGasToken(token) : null) || cookieUser || null;
  const activeUser = verified && verified.userId && (await isUserActiveInDb(verified.userId)) ? verified : null;
  const base = await withServerMicroCache('appBranding', ['master'], 60000, async () => {
    const [logoUrl, signatureUrl, savedProfile, avatarMap] = await Promise.all([
      getAppBrandingLogoMeta(),
      getAppSignatureMeta(),
      getSettingJson<Record<string, unknown> | null>('APP_BUSINESS_PROFILE', null),
      getUserAvatarMetaMap(),
    ]);
    return {
      logoUrl,
      signatureUrl,
      businessProfile: sanitizeBusinessProfileInput(savedProfile),
      roleAvatars: avatarMap,
    };
  });

  if (!activeUser) {
    return {
      logoUrl: base.logoUrl,
      signatureUrl: '',
      businessProfile: {
        namaUsaha: base.businessProfile.namaUsaha,
        tagline: base.businessProfile.tagline,
      },
      roleAvatars: {},
    };
  }

  return {
    logoUrl: base.logoUrl,
    signatureUrl: canAccessSignatureOrPaymentRole(activeUser.role) ? base.signatureUrl : '',
    businessProfile: base.businessProfile,
    roleAvatars: base.roleAvatars,
  };
}

export async function handleSaveSignatureLogo(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah tanda tangan / stempel invoice.');
  }
  if (payload && payload.reset) {
    await prisma.appSetting.deleteMany({ where: { key: 'APP_SIGNATURE_URL' } });
    await logGasActivity(user.userId, user.username, 'Reset Tanda Tangan Invoice', 'Settings', 'APP_SIGNATURE', '-', 'Kosong', 'Reset tanda tangan invoice');
    return { success: true, signatureUrl: '', message: 'Gambar tanda tangan/stempel invoice dihapus.' };
  }
  const dataUri = normalizeImageDataUri(payload?.base64Data, payload?.mimeType);
  await setSettingJson('APP_SIGNATURE_URL', dataUri);
  await logGasActivity(user.userId, user.username, 'Upload Tanda Tangan Invoice', 'Settings', 'APP_SIGNATURE', '-', 'Custom Signature', 'Update tanda tangan/stempel invoice');
  return {
    success: true,
    signatureUrl: dehydrateRawPhotoValue(dataUri, { type: 'branding', id: 'APP_SIGNATURE_URL' }),
    message: 'Tanda tangan / stempel invoice berhasil disimpan!',
  };
}

export async function handleSaveBusinessProfile(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah profil usaha.');
  }
  const clean = sanitizeBusinessProfileInput(payload);
  await setSettingJson('APP_BUSINESS_PROFILE', clean);
  await logGasActivity(user.userId, user.username, 'Update Profil Usaha', 'Settings', 'APP_BUSINESS_PROFILE', '-', clean.namaUsaha, 'Update identitas usaha & rekening invoice');
  return {
    success: true,
    businessProfile: clean,
    message: 'Identitas usaha, kontak workshop & info rekening berhasil disimpan!',
  };
}

export async function handleSaveAppLogo(payload: any, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  if (!isOwnerOrAdminRole(user.role)) {
    throw new Error('Akses ditolak: Hanya Owner dan Admin yang dapat mengubah logo aplikasi.');
  }
  if (payload && payload.reset) {
    await prisma.appSetting.deleteMany({ where: { key: 'APP_LOGO_URL' } });
    const logoUrl = await getAppBrandingLogoMeta();
    await logGasActivity(user.userId, user.username, 'Reset Logo Aplikasi', 'Settings', 'APP_LOGO', '-', 'Default', 'Reset logo aplikasi');
    return { success: true, logoUrl, message: 'Logo aplikasi dikembalikan ke default!' };
  }
  const dataUri = normalizeImageDataUri(payload?.base64Data, payload?.mimeType);
  await setSettingJson('APP_LOGO_URL', dataUri);
  await logGasActivity(user.userId, user.username, 'Ganti Logo Aplikasi', 'Settings', 'APP_LOGO', '-', 'Custom Logo', 'Update logo aplikasi');
  return { success: true, logoUrl: dehydrateRawPhotoValue(dataUri, { type: 'branding', id: 'APP_LOGO_URL' }), message: 'Logo aplikasi berhasil diperbarui!' };
}

export async function handleGetActivityLogs(limitOrOpts: unknown, token?: string | null, cookieUser?: GasUser | null) {
  const user = await requireGasUser(token, cookieUser);
  const isKpOnly = isKepalaProduksiRole(user.role) && !isOwnerOrAdminRole(user.role);
  if (!isOwnerOrAdminRole(user.role) && !isKpOnly) {
    throw new Error('Akses ditolak: Anda tidak berwenang melihat riwayat aktivitas.');
  }

  const prodModules = ['Produksi', 'QC', 'Konveksi', 'Pengiriman', 'Inventory', 'Purchasing', 'Checklist Harian'];
  const redactRp = (s: unknown) => {
    const txt = String(s || '-');
    return isKpOnly ? txt.replace(/Rp\s*[\d.,]+/gi, 'Rp [Rahasia]') : txt;
  };

  type ActivityRowShape = {
    id: string;
    waktu: string;
    userId: string | null;
    username: string | null;
    aktivitas: string;
    modul: string;
    refId: string | null;
    nilaiSebelum: string | null;
    nilaiSesudah: string | null;
    alasan: string | null;
  };
  type OrderRefMeta = { id: string; nomorOrder: string; namaPelanggan: string; tipeOrder: string };

  const mapLogRow = (r: ActivityRowShape, orderRefMap: Record<string, OrderRefMeta> = {}) => {
    const refKey = String(r.refId || '').trim();
    const ordMeta = refKey ? orderRefMap[refKey] : undefined;
    return {
      logId: r.id,
      waktu: r.waktu,
      userId: r.userId || '-',
      username: r.username || '-',
      aktivitas: r.aktivitas,
      modul: r.modul,
      dataTerkaitId: r.refId || '-',
      nomorOrder: ordMeta?.nomorOrder || '',
      namaPelanggan: ordMeta?.namaPelanggan || '',
      tipeOrder: ordMeta?.tipeOrder || '',
      nilaiSebelum: redactRp(r.nilaiSebelum),
      nilaiSesudah: redactRp(r.nilaiSesudah),
      alasan: redactRp(r.alasan),
    };
  };

  const enrichOrderRefs = async (rows: ActivityRowShape[]): Promise<Record<string, OrderRefMeta>> => {
    const refIds = Array.from(
      new Set(rows.map((r) => String(r.refId || '').trim()).filter((v) => v && v !== '-'))
    );
    if (refIds.length === 0) return {};
    const ords = await prisma.order.findMany({
      where: {
        OR: [
          { id: { in: refIds } },
          { nomorOrder: { in: refIds } },
        ],
      },
      select: { id: true, nomorOrder: true, namaPelanggan: true, tipeOrder: true },
    });
    const map: Record<string, OrderRefMeta> = {};
    for (const o of ords) {
      map[o.id] = o;
      if (o.nomorOrder) map[o.nomorOrder] = o;
    }
    return map;
  };

  if (limitOrOpts && typeof limitOrOpts === 'object' && !Array.isArray(limitOrOpts)) {
    const opts = limitOrOpts as { page?: unknown; pageSize?: unknown; search?: unknown; modul?: unknown };
    const allowedSizes = [10, 25, 50, 100];
    const parsedSize = Number(opts.pageSize) || 25;
    const pageSize = allowedSizes.includes(parsedSize) ? parsedSize : 25;
    const q = opts.search ? String(opts.search).trim() : '';
    const modulFilter = opts.modul ? String(opts.modul).trim() : '';

    if (isKpOnly && modulFilter && !prodModules.some((m) => m.toLowerCase() === modulFilter.toLowerCase())) {
      return {
        items: [],
        pagination: { page: 1, pageSize, totalItems: 0, totalPages: 1 },
      };
    }

    // Global relational lookup: allow tracking logs by Nomor Order / Resi / Nama Pelanggan / No. Surat Jalan
    let extraRefs: string[] = [];
    if (q.length >= 2) {
      const matchedOrders = await prisma.order.findMany({
        where: {
          OR: [
            { id: { contains: q, mode: 'insensitive' as const } },
            { nomorOrder: { contains: q, mode: 'insensitive' as const } },
            { namaPelanggan: { contains: q, mode: 'insensitive' as const } },
          ],
        },
        select: { id: true, nomorOrder: true },
        take: 150,
      });
      const matchedOrderIds = matchedOrders.map((o) => o.id);
      const matchedOrderNums = matchedOrders.map((o) => o.nomorOrder).filter(Boolean);
      let matchedSjNos: string[] = [];
      if (matchedOrderIds.length > 0) {
        const sjLinks = await prisma.konveksiKirim.findMany({
          where: { orderId: { in: matchedOrderIds } },
          select: { noSuratJalan: true },
          distinct: ['noSuratJalan'],
          take: 100,
        });
        matchedSjNos = sjLinks.map((k) => k.noSuratJalan).filter(Boolean);
      }
      extraRefs = Array.from(new Set([...matchedOrderIds, ...matchedOrderNums, ...matchedSjNos]));
    }

    const searchWhere = q
      ? {
        OR: [
          { username: { contains: q, mode: 'insensitive' as const } },
          { aktivitas: { contains: q, mode: 'insensitive' as const } },
          { modul: { contains: q, mode: 'insensitive' as const } },
          { alasan: { contains: q, mode: 'insensitive' as const } },
          { refId: { contains: q, mode: 'insensitive' as const } },
          { nilaiSebelum: { contains: q, mode: 'insensitive' as const } },
          { nilaiSesudah: { contains: q, mode: 'insensitive' as const } },
          ...(extraRefs.length > 0 ? [{ refId: { in: extraRefs } }] : []),
        ],
      }
      : undefined;

    const filters = [
      ...(isKpOnly ? [{ modul: { in: prodModules } }] : []),
      ...(modulFilter ? [{ modul: { equals: modulFilter, mode: 'insensitive' as const } }] : []),
      ...(searchWhere ? [searchWhere] : []),
    ];
    const where = filters.length > 1 ? { AND: filters } : filters[0];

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
    const orderRefMap = await enrichOrderRefs(rows);
    return {
      items: rows.map((r) => mapLogRow(r, orderRefMap)),
      pagination: { page, pageSize, totalItems, totalPages },
    };
  }

  const maxRows = typeof limitOrOpts === 'number' && limitOrOpts > 0 ? Math.min(limitOrOpts, 500) : 150;
  const rows = await prisma.activityLog.findMany({
    where: isKpOnly ? { modul: { in: prodModules } } : undefined,
    orderBy: { waktu: 'desc' },
    take: maxRows,
  });
  const orderRefMap = await enrichOrderRefs(rows);
  return rows.map((r) => mapLogRow(r, orderRefMap));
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
