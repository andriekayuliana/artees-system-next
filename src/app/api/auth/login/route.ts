import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ensureSeedUsers } from '@/lib/seed';
import { SESSION_COOKIE_NAME, getSessionCookieOptions, signSessionToken, verifyPassword, invalidateUserStatusCache } from '@/lib/auth';
import {
  extractTrustedClientIp,
  checkLoginRateLimit,
  recordFailedLoginAttempt,
  clearLoginRateLimit,
} from '@/lib/rateLimit';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!username || !password) {
      return NextResponse.json({ error: 'Username dan password wajib diisi.' }, { status: 400 });
    }

    const clientIp = extractTrustedClientIp(req);
    const limitCheck = checkLoginRateLimit(clientIp, username);
    if (!limitCheck.allowed) {
      return NextResponse.json(
        { error: limitCheck.message },
        { status: 429, headers: { 'Retry-After': String(limitCheck.retryAfterSeconds) } }
      );
    }

    await ensureSeedUsers();

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || user.status !== 'Aktif') {
      recordFailedLoginAttempt(clientIp, username);
      return NextResponse.json({ error: 'Akun tidak ditemukan atau nonaktif.' }, { status: 401 });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      recordFailedLoginAttempt(clientIp, username);
      return NextResponse.json({ error: 'Username atau password salah.' }, { status: 401 });
    }

    clearLoginRateLimit(clientIp, username);
    invalidateUserStatusCache(user.id);

    const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLogin: now },
    });

    const profile = {
      userId: user.id,
      username: user.username,
      namaLengkap: user.namaLengkap,
      departemen: user.departemen,
      role: user.role,
    };

    const token = await signSessionToken(profile);
    const res = NextResponse.json({ success: true, user: profile });
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server saat login.' }, { status: 500 });
  }
}
