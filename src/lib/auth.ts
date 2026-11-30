import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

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

function getSecretKey() {
  const secret = process.env.AUTH_SECRET || 'artees-dev-fallback-secret-change-in-prod-32chars';
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(user: SessionUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecretKey());
}

export async function verifySessionToken(token: string): Promise<SessionUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    return {
      userId: String(payload.userId || ''),
      username: String(payload.username || ''),
      namaLengkap: String(payload.namaLengkap || ''),
      departemen: String(payload.departemen || ''),
      role: String(payload.role || ''),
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
