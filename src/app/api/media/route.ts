import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { verifyGasToken } from '@/lib/gas-rpc/context';
import { MediaSlot } from '@/lib/gas-rpc/mediaCache';

export const runtime = 'nodejs';

const ALLOWED_SLOTS = new Set<MediaSlot>(['fotoDepan', 'fotoBelakang', 'fotoKerah', 'fotoBawah']);

function decodeDataUri(raw: string): { buffer: Buffer; mime: string } | null {
  const s = String(raw || '').trim();
  if (!s.startsWith('data:')) return null;
  const commaIdx = s.indexOf(',');
  if (commaIdx === -1) return null;
  const meta = s.slice(5, commaIdx);
  const b64Part = s.slice(commaIdx + 1);
  if (!b64Part) return null;
  const mime = (meta.split(';')[0] || 'image/jpeg').trim() || 'image/jpeg';
  try {
    return { buffer: Buffer.from(b64Part, 'base64'), mime };
  } catch {
    return null;
  }
}

/**
 * Serves individual cached binary images extracted from stored Postgres data URIs
 * so list endpoints transfer ~37-byte URL tokens instead of megabytes of inline base64.
 */
export async function GET(req: NextRequest) {
  const type = (req.nextUrl.searchParams.get('type') || '').trim();
  const id = (req.nextUrl.searchParams.get('id') || '').trim();
  const slot = (req.nextUrl.searchParams.get('slot') || 'fotoDepan').trim() as MediaSlot;

  if (!type || !id) {
    return NextResponse.json({ error: 'Missing media params' }, { status: 400 });
  }

  let rawVal = '';
  let isPrivate = false;

  if (type === 'item') {
    if (!ALLOWED_SLOTS.has(slot)) {
      return NextResponse.json({ error: 'Invalid slot' }, { status: 400 });
    }
    const row = await prisma.orderItem.findUnique({
      where: { id },
      select: {
        fotoDepan: slot === 'fotoDepan',
        fotoBelakang: slot === 'fotoBelakang',
        fotoKerah: slot === 'fotoKerah',
        fotoBawah: slot === 'fotoBawah',
      },
    });
    if (row) {
      rawVal = String((row as Record<string, string | null>)[slot] || '');
    }
  } else if (type === 'retur') {
    const row = await prisma.returStock.findUnique({
      where: { id },
      select: { fotoDepan: true },
    });
    rawVal = String(row?.fotoDepan || '');
  } else if (type === 'payment') {
    isPrivate = true;
    const token = req.nextUrl.searchParams.get('token') || '';
    const user = (token ? await verifyGasToken(token) : null) || (await getCurrentUser());
    if (!user || !user.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const row = await prisma.orderPayment.findUnique({
      where: { id },
      select: { buktiUrl: true },
    });
    rawVal = String(row?.buktiUrl || '');
  } else if (type === 'branding') {
    const key =
      id === 'BRAND_LOGO_DATA_URI'
        ? 'BRAND_LOGO_DATA_URI'
        : id === 'APP_SIGNATURE_URL'
          ? 'APP_SIGNATURE_URL'
          : 'APP_LOGO_URL';
    const row = await prisma.appSetting.findUnique({
      where: { key },
      select: { value: true },
    });
    rawVal = String(row?.value || '');
  } else if (type === 'avatar') {
    if (!/^[a-zA-Z0-9_.:-]{1,120}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid avatar id' }, { status: 400 });
    }
    const row = await prisma.appSetting.findUnique({
      where: { key: `USER_AVATAR_${id}` },
      select: { value: true },
    });
    rawVal = String(row?.value || '');
  } else if (type === 'makloonPanel') {
    if (!/^[a-zA-Z0-9_.:-]{1,140}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid makloonPanel id' }, { status: 400 });
    }
    const row = await prisma.appSetting.findUnique({
      where: { key: `MKL_IMG_${id}` },
      select: { value: true },
    });
    rawVal = String(row?.value || '');
  } else if (type === 'readyJersey') {
    if (!/^[a-zA-Z0-9_.:-]{1,140}$/.test(id)) {
      return NextResponse.json({ error: 'Invalid readyJersey id' }, { status: 400 });
    }
    const row = await prisma.appSetting.findUnique({
      where: { key: `RDY_IMG_${id}` },
      select: { value: true },
    });
    rawVal = String(row?.value || '');
  } else {
    return NextResponse.json({ error: 'Invalid media type' }, { status: 400 });
  }

  if (!rawVal || rawVal === '-') {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  if (rawVal.startsWith('http://') || rawVal.startsWith('https://') || rawVal.startsWith('/')) {
    return NextResponse.redirect(rawVal, { status: 302 });
  }

  const decoded = decodeDataUri(rawVal);
  if (!decoded) {
    return NextResponse.json({ error: 'Invalid image payload' }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(decoded.buffer), {
    status: 200,
    headers: {
      'Content-Type': decoded.mime,
      'Cache-Control': isPrivate
        ? 'private, max-age=86400'
        : 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
