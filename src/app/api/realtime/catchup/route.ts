import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { verifyGasToken } from '@/lib/gas-rpc/context';
import { getAllowedChannelsForRole, getMissedRealtimeEvents, isAblyConfigured } from '@/lib/realtime/ablyServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const authHdr = req.headers.get('authorization') || '';
    const bearer = authHdr.toLowerCase().startsWith('bearer ') ? authHdr.slice(7).trim() : '';
    const token = bearer || req.nextUrl.searchParams.get('token') || '';
    const user = (token ? await verifyGasToken(token) : null) || (await getCurrentUser());
    if (!user || !user.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (!isAblyConfigured()) {
      return NextResponse.json({ events: [], latestSeq: 0, needsFullSync: false, enabled: false });
    }

    const sinceSeq = Math.max(0, Number(req.nextUrl.searchParams.get('sinceSeq') || '0') || 0);
    const chParam = req.nextUrl.searchParams.get('channels') || '';
    const requestedChannels = chParam
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const res = await getMissedRealtimeEvents({
      role: user.role,
      sinceSeq,
      requestedChannels,
    });

    return NextResponse.json({
      enabled: true,
      allowedChannels: getAllowedChannelsForRole(user.role),
      ...res,
    });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
