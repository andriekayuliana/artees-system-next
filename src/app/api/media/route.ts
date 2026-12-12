import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { MediaSlot } from '@/lib/gas-rpc/mediaCache';
import { isOwnerOrAdminRole } from '@/lib/gas-rpc/context';
import {
  canAccessMakloonPanelRole,
  canAccessReadyJerseyMediaRole,
  canAccessReturMediaRole,
  canAccessSignatureOrPaymentRole,
  decodeSafeStoredMedia,
  MediaValidationProfile,
  normalizeAppSettingImageValue,
  resolveAuthenticatedMediaUser,
  SAFE_MEDIA_ID_RE,
  validateSafeExternalUrl,
} from '@/lib/mediaSecurity';

export const runtime = 'nodejs';

const ALLOWED_SLOTS = new Set<MediaSlot>(['fotoDepan', 'fotoBelakang', 'fotoKerah', 'fotoBawah']);

function buildSafeFilename(type: string, id: string, ext: string): string {
  const cleanType = type.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'media';
  const cleanId = id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'file';
  return `artees-${cleanType}-${cleanId}.${ext}`;
}

/**
 * Serves stored binary images and authorized payment PDFs from PostgreSQL with strict
 * server-side session & role authorization, magic-byte validation, and Nginx cache bypass.
 */
export async function GET(req: NextRequest) {
  const type = (req.nextUrl.searchParams.get('type') || '').trim();
  const id = (req.nextUrl.searchParams.get('id') || '').trim();
  const slot = (req.nextUrl.searchParams.get('slot') || 'fotoDepan').trim() as MediaSlot;
  const isDownload = req.nextUrl.searchParams.get('download') === '1';

  if (!type || !id) {
    return NextResponse.json({ error: 'Missing media params' }, { status: 400 });
  }

  let rawVal = '';
  let isPrivate = true;
  let profile: MediaValidationProfile = 'RASTER_IMAGE_ONLY';

  if (type === 'branding') {
    if (id === 'APP_LOGO_URL' || id === 'BRAND_LOGO_DATA_URI') {
      isPrivate = false;
      const row = await prisma.appSetting.findUnique({
        where: { key: id },
        select: { value: true },
      });
      rawVal = normalizeAppSettingImageValue(row?.value);
    } else if (id === 'APP_SIGNATURE_URL') {
      const user = await resolveAuthenticatedMediaUser(req);
      if (!user || !user.userId) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      if (!canAccessSignatureOrPaymentRole(user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const row = await prisma.appSetting.findUnique({
        where: { key: 'APP_SIGNATURE_URL' },
        select: { value: true },
      });
      rawVal = normalizeAppSettingImageValue(row?.value);
    } else {
      return NextResponse.json({ error: 'Invalid branding id' }, { status: 400 });
    }
  } else {
    const user = await resolveAuthenticatedMediaUser(req);
    if (!user || !user.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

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
          order: { select: { isDeleted: true } },
        },
      });
      if (row) {
        if (row.order?.isDeleted && !isOwnerOrAdminRole(user.role)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        rawVal = String((row as Record<string, unknown>)[slot] || '');
      }
    } else if (type === 'retur') {
      if (!canAccessReturMediaRole(user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const row = await prisma.returStock.findUnique({
        where: { id },
        select: { fotoDepan: true, isDeleted: true },
      });
      if (row) {
        if (row.isDeleted && !isOwnerOrAdminRole(user.role)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        rawVal = String(row.fotoDepan || '');
      }
    } else if (type === 'payment') {
      if (!canAccessSignatureOrPaymentRole(user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      profile = 'PAYMENT_PROOF';
      const row = await prisma.orderPayment.findUnique({
        where: { id },
        select: { buktiUrl: true },
      });
      rawVal = String(row?.buktiUrl || '');
    } else if (type === 'avatar') {
      if (!SAFE_MEDIA_ID_RE.test(id) || id.length > 120) {
        return NextResponse.json({ error: 'Invalid avatar id' }, { status: 400 });
      }
      const row = await prisma.appSetting.findUnique({
        where: { key: `USER_AVATAR_${id}` },
        select: { value: true },
      });
      rawVal = normalizeAppSettingImageValue(row?.value);
    } else if (type === 'makloonPanel') {
      if (!canAccessMakloonPanelRole(user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!SAFE_MEDIA_ID_RE.test(id)) {
        return NextResponse.json({ error: 'Invalid makloonPanel id' }, { status: 400 });
      }
      const row = await prisma.appSetting.findUnique({
        where: { key: `MKL_IMG_${id}` },
        select: { value: true },
      });
      rawVal = normalizeAppSettingImageValue(row?.value);
    } else if (type === 'readyJersey') {
      if (!canAccessReadyJerseyMediaRole(user.role)) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      if (!SAFE_MEDIA_ID_RE.test(id)) {
        return NextResponse.json({ error: 'Invalid readyJersey id' }, { status: 400 });
      }
      const row = await prisma.appSetting.findUnique({
        where: { key: `RDY_IMG_${id}` },
        select: { value: true },
      });
      rawVal = normalizeAppSettingImageValue(row?.value);
    } else {
      return NextResponse.json({ error: 'Invalid media type' }, { status: 400 });
    }
  }

  if (!rawVal || rawVal === '-') {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  if (/^(https?:|\/\/|\/)/i.test(rawVal)) {
    const safeExternal = validateSafeExternalUrl(rawVal);
    if (!safeExternal) {
      return NextResponse.json({ error: 'Unsafe redirect target blocked' }, { status: 400 });
    }
    return NextResponse.redirect(safeExternal.toString(), {
      status: 302,
      headers: {
        'Cache-Control': isPrivate ? 'private, no-store, max-age=0' : 'public, max-age=300',
        'Referrer-Policy': 'no-referrer',
        ...(isPrivate ? { Vary: 'Cookie, Authorization' } : {}),
      },
    });
  }

  const decoded = decodeSafeStoredMedia(rawVal, profile);
  if (!decoded) {
    return NextResponse.json({ error: 'Invalid or disallowed media format' }, { status: 415 });
  }

  const filename = buildSafeFilename(type, id, decoded.ext);
  const headers: Record<string, string> = {
    'Content-Type': decoded.mime,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': isPrivate
      ? 'private, no-store, max-age=0'
      : 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
    'Content-Disposition': isDownload
      ? `attachment; filename="${filename}"`
      : `inline; filename="${filename}"`,
    'Content-Security-Policy':
      decoded.mime === 'application/pdf'
        ? "default-src 'none'; object-src 'self'; frame-ancestors 'self'"
        : "default-src 'none'; sandbox",
  };
  if (isPrivate) {
    headers['Vary'] = 'Cookie, Authorization';
  }

  return new NextResponse(new Uint8Array(decoded.buffer), {
    status: 200,
    headers,
  });
}
