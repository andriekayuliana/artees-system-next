import { NextRequest, NextResponse } from 'next/server';
import {
  canUserAccessDriveScope,
  fetchSafeExternalImage,
  resolveAuthenticatedMediaUser,
  resolveDriveAssetScope,
  SAFE_DRIVE_ID_RE,
} from '@/lib/mediaSecurity';

export const runtime = 'nodejs';

const SAFE_SIZE_RE = /^w([1-9]\d{1,3})$/;

/**
 * Same-origin Google Drive image proxy with strict authentication, DB asset ownership verification,
 * SSRF/DNS validation, magic-byte enforcement (blocking SVG), and private cache-bypass headers.
 */
export async function GET(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!SAFE_DRIVE_ID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid Drive file id' }, { status: 400 });
  }

  const scope = await resolveDriveAssetScope(id);
  if (!scope) {
    return NextResponse.json({ error: 'Drive image not registered' }, { status: 404 });
  }

  const isPublicLogo = scope === 'PUBLIC_LOGO';
  if (!isPublicLogo) {
    const user = await resolveAuthenticatedMediaUser(req);
    if (!user || !user.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    if (!canUserAccessDriveScope(user.role, scope)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const rawSz = (req.nextUrl.searchParams.get('sz') || 'w480').trim();
  const szMatch = rawSz.match(SAFE_SIZE_RE);
  const clampedWidth = szMatch ? Math.min(1600, Math.max(120, Number(szMatch[1]))) : 480;
  const sz = `w${clampedWidth}`;
  const isDownload = req.nextUrl.searchParams.get('download') === '1';

  const fetched =
    (await fetchSafeExternalImage(`https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=${sz}`)) ||
    (await fetchSafeExternalImage(`https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=${sz}`));

  if (!fetched) {
    return NextResponse.json({ error: 'Image unavailable' }, { status: 404 });
  }

  const filename = `artees-drive-${id.slice(0, 24)}.${fetched.ext}`;
  const headers: Record<string, string> = {
    'Content-Type': fetched.mime,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
    'Cache-Control': isPublicLogo
      ? 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400'
      : 'private, no-store, max-age=0',
    'Content-Disposition': isDownload
      ? `attachment; filename="${filename}"`
      : `inline; filename="${filename}"`,
  };
  if (!isPublicLogo) {
    headers['Vary'] = 'Cookie, Authorization';
  }

  return new NextResponse(new Uint8Array(fetched.buffer), {
    status: 200,
    headers,
  });
}
