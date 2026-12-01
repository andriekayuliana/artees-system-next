import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { verifyGasToken } from '@/lib/gas-rpc/context';
import { createAblyTokenRequestForUser, isAblyConfigured } from '@/lib/realtime/ablyServer';

export const dynamic = 'force-dynamic';

async function resolveAuthenticatedUser(req: NextRequest, bodyToken?: string | null) {
  const authHdr = req.headers.get('authorization') || '';
  const bearer = authHdr.toLowerCase().startsWith('bearer ') ? authHdr.slice(7).trim() : '';
  const token = (bodyToken && String(bodyToken).trim()) || bearer || req.nextUrl.searchParams.get('token') || '';
  if (token) {
    const u = await verifyGasToken(token);
    if (u && u.userId) return u;
  }
  const cookieUser = await getCurrentUser();
  if (cookieUser && cookieUser.userId) return cookieUser;
  return null;
}

export async function GET(req: NextRequest) {
  try {
    if (!isAblyConfigured()) {
      return NextResponse.json({ error: 'Realtime Ably belum aktif di server.' }, { status: 503 });
    }
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { tokenRequest } = await createAblyTokenRequestForUser({
      userId: user.userId,
      role: user.role,
    });
    // Ably client authUrl expects TokenRequest JSON directly at root
    return NextResponse.json(tokenRequest);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    if (!isAblyConfigured()) {
      return NextResponse.json({ error: 'Realtime Ably belum aktif di server.' }, { status: 503 });
    }
    const body = await req.json().catch(() => ({}));
    const user = await resolveAuthenticatedUser(req, body?.token);
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const { tokenRequest } = await createAblyTokenRequestForUser({
      userId: user.userId,
      role: user.role,
    });
    return NextResponse.json(tokenRequest);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
