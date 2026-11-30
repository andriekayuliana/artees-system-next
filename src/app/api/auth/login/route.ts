import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { ensureSeedUsers } from '@/lib/seed';
import { SESSION_COOKIE_NAME, signSessionToken, verifyPassword } from '@/lib/auth';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const username = String(body.username || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!username || !password) {
      return NextResponse.json({ error: 'Username dan password wajib diisi.' }, { status: 400 });
    }

    await ensureSeedUsers();

    const user = await prisma.user.findUnique({ where: { username } });
    if (!user || user.status !== 'Aktif') {
      return NextResponse.json({ error: 'Akun tidak ditemukan atau nonaktif.' }, { status: 401 });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: 'Username atau password salah.' }, { status: 401 });
    }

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
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Terjadi kesalahan server saat login.' }, { status: 500 });
  }
}
