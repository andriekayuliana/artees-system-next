import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';

export const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  ADMIN_ORDER: 'ADMIN_ORDER',
  SUBLIM: 'SUBLIM',
  CUTTING: 'CUTTING',
  QC: 'QC',
  FINANCE: 'FINANCE',
  HRD: 'HRD',
  PACKING: 'PACKING',
} as const;

export type SessionUser = {
  userId: string;
  username: string;
  namaLengkap: string;
  departemen: string;
  role: string;
};

const COOKIE_NAME = 'artees_session';
const GAS_AUTH_SALT = 'artees_salt_2026';
export const BCRYPT_COST = 10;
const DEV_FALLBACK_SECRET = 'artees-dev-fallback-secret-change-in-prod-32chars';
const USER_ACTIVE_TTL_MS = 30_000;
const USER_ACTIVE_CACHE_MAX = 500;

type UserStatusCacheEntry = {
  active: boolean;
  expiresAt: number;
};

const globalForUserStatus = globalThis as unknown as {
  __arteesUserStatusCache?: Map<string, UserStatusCacheEntry>;
};

function getUserStatusCache(): Map<string, UserStatusCacheEntry> {
  if (!globalForUserStatus.__arteesUserStatusCache) {
    globalForUserStatus.__arteesUserStatusCache = new Map<string, UserStatusCacheEntry>();
  }
  return globalForUserStatus.__arteesUserStatusCache;
}

/** Invalidates the short-lived active-user status cache (used when user status changes or in tests). */
export function invalidateUserStatusCache(userId?: string): void {
  const cache = getUserStatusCache();
  if (userId) {
    cache.delete(userId);
  } else {
    cache.clear();
  }
}

/** Verifies that userId exists in DB and has status "Aktif" (cached for at most 30 seconds). */
export async function isUserActiveInDb(userId: string): Promise<boolean> {
  const id = String(userId || '').trim();
  if (!id) return false;

  const now = Date.now();
  const cache = getUserStatusCache();
  const cached = cache.get(id);
  if (cached && cached.expiresAt > now) {
    return cached.active;
  }

  const row = await prisma.user.findUnique({
    where: { id },
    select: { status: true },
  });
  const active = row?.status === 'Aktif';

  if (cache.size >= USER_ACTIVE_CACHE_MAX) {
    for (const [k, v] of cache.entries()) {
      if (v.expiresAt <= now) cache.delete(k);
    }
    while (cache.size >= USER_ACTIVE_CACHE_MAX) {
      const oldest = cache.keys().next().value;
      if (!oldest) break;
      cache.delete(oldest);
    }
  }
  cache.set(id, { active, expiresAt: now + USER_ACTIVE_TTL_MS });
  return active;
}

export function hashGasPassword(password: string): string {
  return crypto.createHash('sha256').update(password + GAS_AUTH_SALT).digest('base64');
}

/** Returns true when storedHash uses the bcrypt format ($2a$/$2b$/$2y$). */
export function isBcryptHash(storedHash?: string | null): boolean {
  const s = String(storedHash || '');
  return s.startsWith('$2a$') || s.startsWith('$2b$') || s.startsWith('$2y$');
}

export async function hashPasswordBcrypt(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_COST);
}

/** Verifies plain password against bcrypt or legacy salted SHA-256 hash using timing-safe equality. */
export async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  if (!plain || !storedHash) return false;
  if (isBcryptHash(storedHash)) {
    return bcrypt.compare(plain, storedHash);
  }
  const actualBuf = Buffer.from(hashGasPassword(plain), 'utf8');
  const expectedBuf = Buffer.from(storedHash, 'utf8');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/** Generates a cryptographically strong unbiased random temporary password (min 12 chars). */
export function generateStrongTempPassword(length = 12): string {
  const targetLen = Math.max(12, length);
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%*-_';
  const all = upper + lower + digits + symbols;

  const pickChar = (alphabet: string): string => {
    const limit = Math.floor(256 / alphabet.length) * alphabet.length;
    while (true) {
      const byte = crypto.randomBytes(1)[0];
      if (byte < limit) return alphabet[byte % alphabet.length];
    }
  };

  const chars = [pickChar(upper), pickChar(lower), pickChar(digits), pickChar(symbols)];
  while (chars.length < targetLen) {
    chars.push(pickChar(all));
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const limit = Math.floor(256 / (i + 1)) * (i + 1);
    let rand = 256;
    while (rand >= limit) {
      rand = crypto.randomBytes(1)[0];
    }
    const j = rand % (i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

/**
 * Updates lastLogin and non-blockingly upgrades legacy SHA-256 hashes to bcrypt
 * while clearing any leftover plaintext loginPwdRef. Failures never lock out valid logins.
 */
export async function completeLoginSecurityUpdate(
  user: { id: string; passwordHash: string; loginPwdRef: string | null },
  plainPassword: string,
  nowStr: string
): Promise<void> {
  const needsBcrypt = !isBcryptHash(user.passwordHash);
  let upgradedHash: string | undefined;

  if (needsBcrypt) {
    try {
      upgradedHash = await hashPasswordBcrypt(plainPassword);
    } catch {
      console.warn('[AuthBcryptUpgradeFallback] Hash upgrade skipped for user:', user.id);
    }
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLogin: nowStr,
        ...(upgradedHash ? { passwordHash: upgradedHash } : {}),
        ...(user.loginPwdRef !== null || upgradedHash ? { loginPwdRef: null } : {}),
      },
    });
  } catch {
    console.warn('[AuthLoginUpdateFallback] Failed to persist login security update for user:', user.id);
  }
}

/** Returns the HS256 signing key, failing closed in production when AUTH_SECRET is missing or < 32 chars. */
export function getAuthSecretKey(): Uint8Array {
  const envSecret = (process.env.AUTH_SECRET || '').trim();
  if (process.env.NODE_ENV === 'production') {
    if (!envSecret || envSecret.length < 32) {
      throw new Error('Konfigurasi keamanan server tidak valid: AUTH_SECRET wajib diset minimal 32 karakter di production.');
    }
    return new TextEncoder().encode(envSecret);
  }
  return new TextEncoder().encode(envSecret || DEV_FALLBACK_SECRET);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getAuthSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecretKey(), { algorithms: ['HS256'] });
    const userId = String(payload.userId || '').trim();
    const role = String(payload.role || '').trim();
    if (!userId || !role) return null;
    const isActive = await isUserActiveInDb(userId);
    if (!isActive) return null;
    return {
      userId,
      username: String(payload.username || ''),
      namaLengkap: String(payload.namaLengkap || ''),
      departemen: String(payload.departemen || ''),
      role,
    };
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export const SESSION_COOKIE_NAME = COOKIE_NAME;

/** Shared HttpOnly cookie options for artees_session across login and session-refresh routes. */
export function getSessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    path: '/',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 60 * 60 * 24 * 7,
  };
}
