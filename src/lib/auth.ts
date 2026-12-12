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

export async function hashPasswordBcrypt(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(plain: string, storedHash: string): Promise<boolean> {
  if (!plain || !storedHash) return false;
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compare(plain, storedHash);
  }
  return hashGasPassword(plain) === storedHash;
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
