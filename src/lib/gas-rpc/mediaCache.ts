import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';

export type MediaSlot = 'fotoDepan' | 'fotoBelakang' | 'fotoKerah' | 'fotoBawah';
export type MediaRefType = 'item' | 'retur' | 'payment' | 'branding' | 'avatar';

export type OrderItemPhotoUrls = {
  fotoDepan: string;
  fotoBelakang: string;
  fotoKerah: string;
  fotoBawah: string;
};

export const ORDER_ITEM_LIGHT_SELECT = {
  id: true,
  orderId: true,
  namaModel: true,
  jenisProduk: true,
  bawahanType: true,
  materialKain: true,
  modelLengan: true,
  modelKerah: true,
  modelBawah: true,
  warna: true,
  ukuran: true,
  totalPcs: true,
  hargaSatuan: true,
  subtotal: true,
  stageProgress: true,
  catatanItem: true,
} as const;

const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_.:-]{1,140}$/;

/**
 * Converts a Postgres photo column token returned from SQL `CASE WHEN ... LIKE 'data:%' THEN 'DATA:' || md5(...) ELSE col END`
 * into either the original short external URL or a cacheable `/api/media?...&v=<hash>` endpoint URL.
 */
export function dehydratePhotoMeta(
  metaVal: string | null | undefined,
  ref: { type: MediaRefType; id: string; slot?: MediaSlot }
): string {
  const s = String(metaVal || '').trim();
  if (!s || s === '-') return metaVal ? String(metaVal) : '';
  if (s.startsWith('DATA:')) {
    const v = s.slice(5, 17) || '1';
    const slotPart = ref.slot ? `&slot=${encodeURIComponent(ref.slot)}` : '';
    return `/api/media?type=${encodeURIComponent(ref.type)}&id=${encodeURIComponent(ref.id)}${slotPart}&v=${encodeURIComponent(v)}`;
  }
  return s;
}

/**
 * Converts a raw stored string (when already in memory, e.g. from a mutation or single-row read)
 * into a light `/api/media` URL if it is an inline `data:image/...` payload.
 */
export function dehydrateRawPhotoValue(
  raw: string | null | undefined,
  ref: { type: MediaRefType; id: string; slot?: MediaSlot }
): string {
  const s = String(raw || '').trim();
  if (!s || s === '-') return raw ? String(raw) : '';
  if (s.startsWith('data:')) {
    const sig = `${s.length}`;
    const slotPart = ref.slot ? `&slot=${encodeURIComponent(ref.slot)}` : '';
    return `/api/media?type=${encodeURIComponent(ref.type)}&id=${encodeURIComponent(ref.id)}${slotPart}&v=${sig}`;
  }
  return s;
}

/**
 * Parses `/api/media?type=...&id=...&slot=...` references sent back by Edit Order UI
 * so the backend can preserve original database photo bytes during saves.
 */
export function parseMediaRefFromUrl(rawUrl: string | null | undefined): { type: string; id: string; slot?: string } | null {
  const s = String(rawUrl || '').trim();
  if (!s) return null;
  const idx = s.indexOf('/api/media?');
  if (idx === -1) return null;
  try {
    const u = new URL(s.slice(idx), 'https://artees.local');
    const type = u.searchParams.get('type') || '';
    const id = u.searchParams.get('id') || '';
    const slot = u.searchParams.get('slot') || undefined;
    if (!type || !id || !SAFE_MEDIA_ID_RE.test(id)) return null;
    return { type, id, slot };
  } catch {
    return null;
  }
}

/**
 * Fetches lightweight photo metadata tokens (external URL or 37-byte `'DATA:' + md5`) for OrderItems
 * inside PostgreSQL so megabytes of base64 image text never leave Neon during list queries.
 */
export async function getOrderItemPhotoMetaMap(orderIds?: string[]): Promise<Record<string, OrderItemPhotoUrls>> {
  const map: Record<string, OrderItemPhotoUrls> = {};
  if (Array.isArray(orderIds) && orderIds.length === 0) return map;

  const rows = Array.isArray(orderIds)
    ? await prisma.$queryRaw<
        Array<{ id: string; fd: string; fb: string; fk: string; fw: string }>
      >(Prisma.sql`
        SELECT
          "id",
          CASE WHEN COALESCE("fotoDepan", '') = '' THEN '' WHEN "fotoDepan" LIKE 'data:%' THEN 'DATA:' || md5("fotoDepan") ELSE "fotoDepan" END AS fd,
          CASE WHEN COALESCE("fotoBelakang", '') = '' THEN '' WHEN "fotoBelakang" LIKE 'data:%' THEN 'DATA:' || md5("fotoBelakang") ELSE "fotoBelakang" END AS fb,
          CASE WHEN COALESCE("fotoKerah", '') = '' THEN '' WHEN "fotoKerah" LIKE 'data:%' THEN 'DATA:' || md5("fotoKerah") ELSE "fotoKerah" END AS fk,
          CASE WHEN COALESCE("fotoBawah", '') = '' THEN '' WHEN "fotoBawah" LIKE 'data:%' THEN 'DATA:' || md5("fotoBawah") ELSE "fotoBawah" END AS fw
        FROM "OrderItem"
        WHERE "orderId" IN (${Prisma.join(orderIds)})
      `)
    : await prisma.$queryRaw<
        Array<{ id: string; fd: string; fb: string; fk: string; fw: string }>
      >(Prisma.sql`
        SELECT
          oi."id",
          CASE WHEN COALESCE(oi."fotoDepan", '') = '' THEN '' WHEN oi."fotoDepan" LIKE 'data:%' THEN 'DATA:' || md5(oi."fotoDepan") ELSE oi."fotoDepan" END AS fd,
          CASE WHEN COALESCE(oi."fotoBelakang", '') = '' THEN '' WHEN oi."fotoBelakang" LIKE 'data:%' THEN 'DATA:' || md5(oi."fotoBelakang") ELSE oi."fotoBelakang" END AS fb,
          CASE WHEN COALESCE(oi."fotoKerah", '') = '' THEN '' WHEN oi."fotoKerah" LIKE 'data:%' THEN 'DATA:' || md5(oi."fotoKerah") ELSE oi."fotoKerah" END AS fk,
          CASE WHEN COALESCE(oi."fotoBawah", '') = '' THEN '' WHEN oi."fotoBawah" LIKE 'data:%' THEN 'DATA:' || md5(oi."fotoBawah") ELSE oi."fotoBawah" END AS fw
        FROM "OrderItem" oi
        INNER JOIN "Order" o ON o."id" = oi."orderId"
        WHERE o."isDeleted" = false
      `);

  for (const r of rows) {
    map[r.id] = {
      fotoDepan: dehydratePhotoMeta(r.fd, { type: 'item', id: r.id, slot: 'fotoDepan' }),
      fotoBelakang: dehydratePhotoMeta(r.fb, { type: 'item', id: r.id, slot: 'fotoBelakang' }),
      fotoKerah: dehydratePhotoMeta(r.fk, { type: 'item', id: r.id, slot: 'fotoKerah' }),
      fotoBawah: dehydratePhotoMeta(r.fw, { type: 'item', id: r.id, slot: 'fotoBawah' }),
    };
  }
  return map;
}

export async function getReturPhotoMetaMap(): Promise<Record<string, string>> {
  const rows = await prisma.$queryRaw<Array<{ id: string; fd: string }>>(Prisma.sql`
    SELECT
      "id",
      CASE WHEN COALESCE("fotoDepan", '') = '' THEN '' WHEN "fotoDepan" LIKE 'data:%' THEN 'DATA:' || md5("fotoDepan") ELSE "fotoDepan" END AS fd
    FROM "ReturStock"
    WHERE "isDeleted" = false
  `);
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.id] = dehydratePhotoMeta(r.fd, { type: 'retur', id: r.id });
  }
  return map;
}

export async function getOrderPaymentBuktiMetaMap(orderId: string): Promise<Record<string, string>> {
  if (!orderId) return {};
  const rows = await prisma.$queryRaw<Array<{ id: string; bu: string }>>(Prisma.sql`
    SELECT
      "id",
      CASE
        WHEN COALESCE("buktiUrl", '') IN ('', '-') THEN COALESCE("buktiUrl", '-')
        WHEN "buktiUrl" LIKE 'data:application/pdf%' THEN 'PDF:' || md5("buktiUrl")
        WHEN "buktiUrl" LIKE 'data:%' THEN 'DATA:' || md5("buktiUrl")
        ELSE "buktiUrl"
      END AS bu
    FROM "OrderPayment"
    WHERE "orderId" = ${orderId}
  `);
  const map: Record<string, string> = {};
  for (const r of rows) {
    if (String(r.bu || '').startsWith('PDF:')) {
      const v = r.bu.slice(4, 16) || '1';
      map[r.id] = `/api/media?type=payment&id=${encodeURIComponent(r.id)}&fmt=pdf&v=${encodeURIComponent(v)}`;
    } else {
      map[r.id] = dehydratePhotoMeta(r.bu, { type: 'payment', id: r.id });
    }
  }
  return map;
}

export async function getAppBrandingLogoMeta(): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ key: string; val: string }>>(Prisma.sql`
    SELECT
      "key",
      CASE WHEN COALESCE("value", '') = '' THEN '' WHEN "value" LIKE 'data:%' THEN 'DATA:' || md5("value") ELSE "value" END AS val
    FROM "AppSetting"
    WHERE "key" IN ('APP_LOGO_URL', 'BRAND_LOGO_DATA_URI')
  `);
  let appLogo = '';
  let brandLogo = '';
  for (const r of rows) {
    if (r.key === 'APP_LOGO_URL') appLogo = r.val || '';
    else if (r.key === 'BRAND_LOGO_DATA_URI') brandLogo = r.val || '';
  }
  const chosen = appLogo || brandLogo;
  if (!chosen) return '/gas/logo.svg';
  const chosenKey = appLogo ? 'APP_LOGO_URL' : 'BRAND_LOGO_DATA_URI';
  return dehydratePhotoMeta(chosen, { type: 'branding', id: chosenKey });
}

export async function getAppSignatureMeta(): Promise<string> {
  const rows = await prisma.$queryRaw<Array<{ val: string }>>(Prisma.sql`
    SELECT
      CASE WHEN COALESCE("value", '') = '' THEN '' WHEN "value" LIKE 'data:%' THEN 'DATA:' || md5("value") ELSE "value" END AS val
    FROM "AppSetting"
    WHERE "key" = 'APP_SIGNATURE_URL'
    LIMIT 1
  `);
  const val = rows[0]?.val || '';
  if (!val) return '';
  return dehydratePhotoMeta(val, { type: 'branding', id: 'APP_SIGNATURE_URL' });
}

export async function getUserAvatarMetaMap(): Promise<Record<string, string>> {
  const rows = await prisma.$queryRaw<Array<{ key: string; val: string }>>(Prisma.sql`
    SELECT
      "key",
      CASE WHEN COALESCE("value", '') = '' THEN '' WHEN "value" LIKE 'data:%' THEN 'DATA:' || md5("value") ELSE "value" END AS val
    FROM "AppSetting"
    WHERE "key" LIKE 'USER_AVATAR_%'
  `);
  const map: Record<string, string> = {};
  for (const r of rows) {
    const uid = String(r.key || '').slice('USER_AVATAR_'.length);
    if (!uid || !r.val) continue;
    map[uid] = dehydratePhotoMeta(r.val, { type: 'avatar', id: uid });
  }
  return map;
}

// ============================================================================
// SERVER RAM MICRO-CACHE + IN-FLIGHT COALESCING (10-15s TTL, AUTO-INVALIDATED)
// ============================================================================
type MicroCacheEntry = {
  expiresAt: number;
  domains: string[];
  value: unknown;
};

type MicroCacheStore = {
  entries: Map<string, MicroCacheEntry>;
  inFlight: Map<string, Promise<unknown>>;
};

const globalForMicroCache = globalThis as unknown as {
  __arteesMicroCache?: MicroCacheStore;
};

function getMicroCacheStore(): MicroCacheStore {
  if (!globalForMicroCache.__arteesMicroCache) {
    globalForMicroCache.__arteesMicroCache = {
      entries: new Map<string, MicroCacheEntry>(),
      inFlight: new Map<string, Promise<unknown>>(),
    };
  }
  return globalForMicroCache.__arteesMicroCache;
}

/**
 * Caches heavy read RPC results in warm serverless memory for `ttlMs` (default 15s)
 * and coalesces concurrent identical requests so multiple devices share 1 Neon query.
 */
export async function withServerMicroCache<T>(
  cacheKey: string,
  domains: string[],
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const store = getMicroCacheStore();
  const now = Date.now();
  const hit = store.entries.get(cacheKey);
  if (hit && hit.expiresAt > now) {
    return hit.value as T;
  }

  const running = store.inFlight.get(cacheKey);
  if (running) {
    return (await running) as T;
  }

  const p = (async () => {
    try {
      const data = await loader();
      if (store.entries.size > 120) {
        // Bound RAM cache size cleanly
        const oldestKey = store.entries.keys().next().value;
        if (oldestKey) store.entries.delete(oldestKey);
      }
      store.entries.set(cacheKey, {
        expiresAt: Date.now() + ttlMs,
        domains,
        value: data,
      });
      return data;
    } finally {
      store.inFlight.delete(cacheKey);
    }
  })();

  store.inFlight.set(cacheKey, p);
  return (await p) as T;
}

/**
 * Drops all cached entries matching any mutated domain (or all entries if `'global'`).
 * Clears `inFlight` too so concurrent post-mutation reads never receive pre-mutation snapshots.
 */
export function invalidateServerMicroCache(mutatedDomains: string[]): void {
  const store = getMicroCacheStore();
  if (!Array.isArray(mutatedDomains) || mutatedDomains.length === 0) return;
  const clearAll = mutatedDomains.includes('global');
  if (clearAll) {
    store.entries.clear();
    store.inFlight.clear();
    return;
  }
  for (const [k, entry] of store.entries.entries()) {
    if (entry.domains.some((d) => mutatedDomains.includes(d))) {
      store.entries.delete(k);
    }
  }
  store.inFlight.clear();
}
