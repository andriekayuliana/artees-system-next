import { NextResponse } from 'next/server';
import { GAS_ASSET_VERSION } from '@/lib/assetVersion';

export const dynamic = 'force-dynamic';

/** Returns the active frontend/backend asset version for idle client update checks. */
export async function GET() {
  return NextResponse.json(
    { version: GAS_ASSET_VERSION },
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
        'X-App-Asset-Version': GAS_ASSET_VERSION,
      },
    }
  );
}
