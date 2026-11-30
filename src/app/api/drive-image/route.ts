import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const SAFE_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;
const SAFE_SIZE_RE = /^w([1-9]\d{1,3})$/;

async function fetchDriveImage(url: string): Promise<Response | null> {
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; ArteesImageProxy/1.0)',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
      },
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.startsWith('image/')) {
      return res;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Same-origin Google Drive image proxy with long-lived edge cache headers.
 * Prevents iOS Safari cross-site redirect / ITP failures and burst 429s on thumbnails.
 */
export async function GET(req: NextRequest) {
  const id = (req.nextUrl.searchParams.get('id') || '').trim();
  if (!SAFE_DRIVE_ID_RE.test(id)) {
    return NextResponse.json({ error: 'Invalid Drive file id' }, { status: 400 });
  }

  const rawSz = (req.nextUrl.searchParams.get('sz') || 'w480').trim();
  const szMatch = rawSz.match(SAFE_SIZE_RE);
  const clampedWidth = szMatch ? Math.min(1600, Math.max(120, Number(szMatch[1]))) : 480;
  const sz = `w${clampedWidth}`;

  const upstream =
    (await fetchDriveImage(`https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=${sz}`)) ||
    (await fetchDriveImage(`https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=${sz}`));

  if (!upstream) {
    return NextResponse.json({ error: 'Image unavailable' }, { status: 404 });
  }

  const body = await upstream.arrayBuffer();
  const contentType = upstream.headers.get('content-type') || 'image/jpeg';

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
