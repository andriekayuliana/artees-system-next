import { SignJWT, jwtVerify } from 'jose';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { invalidateServerMicroCache } from './mediaCache';

export const ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  ADMIN_ORDER: 'ADMIN_ORDER',
  KEPALA_PRODUKSI: 'KEPALA_PRODUKSI',
  SUBLIM: 'SUBLIM',
  CUTTING: 'CUTTING',
  QC: 'QC',
  FINANCE: 'FINANCE',
  HRD: 'HRD',
  PACKING: 'PACKING',
} as const;

export type GasUser = {
  userId: string;
  username: string;
  namaLengkap: string;
  departemen: string;
  role: string;
  loginAt?: string;
};

const GAS_AUTH_SALT = 'artees_salt_2026';

export function hashGasPassword(password: string): string {
  return crypto.createHash('sha256').update(password + GAS_AUTH_SALT).digest('base64');
}

export async function verifyUserPassword(plain: string, storedHash: string): Promise<boolean> {
  if (!plain || !storedHash) return false;
  if (storedHash.startsWith('$2a$') || storedHash.startsWith('$2b$') || storedHash.startsWith('$2y$')) {
    return bcrypt.compare(plain, storedHash);
  }
  return hashGasPassword(plain) === storedHash;
}

function getSecretKey() {
  const secret = process.env.AUTH_SECRET || 'artees-dev-fallback-secret-change-in-prod-32chars';
  return new TextEncoder().encode(secret);
}

export async function signGasToken(profile: GasUser): Promise<string> {
  return new SignJWT({ ...profile })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(getSecretKey());
}

export async function verifyGasToken(token?: string | null): Promise<GasUser | null> {
  if (!token || typeof token !== 'string') return null;

  // Support legacy GAS TKN.<payload>.<sign> if migrated browser has one in localStorage
  if (token.startsWith('TKN.')) {
    const parts = token.split('.');
    if (parts.length === 3) {
      try {
        const payloadJson = Buffer.from(parts[1], 'base64url').toString('utf8');
        const obj = JSON.parse(payloadJson);
        if (obj && obj.userId && obj.role) {
          return {
            userId: String(obj.userId),
            username: String(obj.username || ''),
            namaLengkap: String(obj.namaLengkap || ''),
            departemen: String(obj.departemen || ''),
            role: String(obj.role),
            loginAt: obj.loginAt,
          };
        }
      } catch {
        return null;
      }
    }
  }

  try {
    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.userId) return null;
    return {
      userId: String(payload.userId),
      username: String(payload.username || ''),
      namaLengkap: String(payload.namaLengkap || ''),
      departemen: String(payload.departemen || ''),
      role: String(payload.role || ''),
      loginAt: payload.loginAt ? String(payload.loginAt) : undefined,
    };
  } catch {
    return null;
  }
}

export async function requireGasUser(token?: string | null, cookieUser?: GasUser | null): Promise<GasUser> {
  const verified = (await verifyGasToken(token)) || cookieUser || null;
  if (!verified || !verified.userId) {
    throw new Error('Sesi tidak valid.');
  }
  return verified;
}

export function isOwnerRole(role?: string): boolean {
  const r = String(role || '').toUpperCase();
  return r === ROLES.OWNER || r === 'SUPERADMIN';
}

export function isOwnerOrAdminRole(role?: string): boolean {
  const r = String(role || '').toUpperCase();
  return (
    r === ROLES.OWNER ||
    r === 'SUPERADMIN' ||
    r === ROLES.ADMIN ||
    r === 'ADMIN_OPERASIONAL' ||
    r === ROLES.ADMIN_ORDER ||
    r === 'OPERASIONAL'
  );
}

export function isKepalaProduksiRole(role?: string): boolean {
  const r = String(role || '').toUpperCase();
  return (
    r === ROLES.KEPALA_PRODUKSI ||
    r === 'HEAD_OF_PRODUCTION' ||
    r === 'KADIV_PRODUKSI' ||
    r === 'PRODUCTION_LEAD'
  );
}

export function isProductionSupervisorOrAdminRole(role?: string): boolean {
  return isOwnerOrAdminRole(role) || isKepalaProduksiRole(role);
}

/**
 * Returns true if an Order row represents a pre-app Opening Receivable ("Piutang Awal")
 * rather than an active/historical production order.
 */
export function isOpeningReceivableOrder(
  ord: { jenisPesanan?: string | null; nomorOrder?: string | null } | null | undefined
): boolean {
  if (!ord) return false;
  const jp = String(ord.jenisPesanan || '').trim().toLowerCase();
  const no = String(ord.nomorOrder || '').trim().toUpperCase();
  return jp === 'piutang awal' || no.startsWith('PTG-');
}

export interface PrivateMarketplaceShopDef {
  key: 'SHOPEE_ARTEES_STUDIO' | 'SHOPEE_ARTEES' | 'SHOPEE_RISHEON' | 'TIKTOK_RISEON';
  label: string;
  shortLabel: string;
  namaPelanggan: string;
  platform: 'Shopee' | 'TikTok Shop';
  shopeeUsername?: string;
}

export const PRIVATE_MARKETPLACE_SHOPS: PrivateMarketplaceShopDef[] = [
  {
    key: 'SHOPEE_ARTEES_STUDIO',
    label: 'ARTEES STUDIO (Shopee)',
    shortLabel: 'Shopee • ARTEES STUDIO',
    namaPelanggan: 'ARTEES STUDIO',
    platform: 'Shopee',
    shopeeUsername: 'arteesprintingsublim',
  },
  {
    key: 'SHOPEE_ARTEES',
    label: 'ARTEES (Shopee)',
    shortLabel: 'Shopee • ARTEES',
    namaPelanggan: 'ARTEES',
    platform: 'Shopee',
    shopeeUsername: 'artees',
  },
  {
    key: 'SHOPEE_RISHEON',
    label: 'RISEON SPORTSWEAR Shopee (Shopee)',
    shortLabel: 'Shopee • RISEON',
    namaPelanggan: 'RISEON SPORTSWEAR Shopee',
    platform: 'Shopee',
    shopeeUsername: 'riseonsportswear',
  },
  {
    key: 'TIKTOK_RISEON',
    label: 'RISEON SPORTSWEAR (TikTok Shop)',
    shortLabel: 'TikTok • RISEON',
    namaPelanggan: 'RISEON SPORTSWEAR',
    platform: 'TikTok Shop',
  },
];

export function normalizeMarketplaceOrderNo(val?: string | null): string {
  const s = String(val || '').trim();
  if (!s || s === '-') return '';
  return s.toUpperCase();
}

/**
 * Matches an Order or Customer record to one of the 4 official private marketplace shops.
 */
export function resolvePrivateMarketplaceShop(
  rec: { namaPelanggan?: string | null; platform?: string | null; platformUtama?: string | null; tipeOrder?: string | null } | null | undefined
): PrivateMarketplaceShopDef | null {
  if (!rec) return null;
  if (rec.tipeOrder && String(rec.tipeOrder).toLowerCase() !== 'online') return null;
  const custLow = String(rec.namaPelanggan || '').trim().toLowerCase();
  const platLow = String(rec.platform || rec.platformUtama || '').trim().toLowerCase();
  if (!custLow) return null;
  if (custLow === 'artees studio') return PRIVATE_MARKETPLACE_SHOPS[0];
  if (custLow === 'artees') return PRIVATE_MARKETPLACE_SHOPS[1];
  if (custLow === 'riseon sportswear shopee') return PRIVATE_MARKETPLACE_SHOPS[2];
  if (custLow === 'riseon sportswear') {
    return platLow.includes('shopee') ? PRIVATE_MARKETPLACE_SHOPS[2] : PRIVATE_MARKETPLACE_SHOPS[3];
  }
  return null;
}

export function findPrivateShopByKeyOrUsername(keyOrUser?: string | null): PrivateMarketplaceShopDef | null {
  const s = String(keyOrUser || '').trim().toLowerCase();
  if (!s) return null;
  return (
    PRIVATE_MARKETPLACE_SHOPS.find(
      (sh) =>
        sh.key.toLowerCase() === s ||
        sh.namaPelanggan.toLowerCase() === s ||
        (sh.shopeeUsername && sh.shopeeUsername.toLowerCase() === s)
    ) || null
  );
}

export function canEditInventoryMutasiRole(role?: string): boolean {
  return isOwnerOrAdminRole(role) || isKepalaProduksiRole(role);
}

export function formatWibDateTime(d = new Date()): string {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return fmt.format(d).replace('T', ' ');
}

export function formatWibDateOnly(d = new Date()): string {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(d);
}

export function formatWibTimeOnly(d = new Date()): string {
  const fmt = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  return fmt.format(d);
}

export function formatWibCompactDate(d = new Date()): string {
  return formatWibDateOnly(d).replace(/-/g, '');
}

export function makeRand3(): number {
  return Math.floor(100 + Math.random() * 900);
}

export async function logGasActivity(
  userId: string,
  username: string,
  aktivitas: string,
  modul: string,
  refId = '-',
  nilaiSebelum = '-',
  nilaiSesudah = '-',
  alasan = '-'
) {
  try {
    await prisma.activityLog.create({
      data: {
        id: 'LOG-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
        waktu: formatWibDateTime(),
        userId,
        username,
        aktivitas,
        modul,
        refId,
        nilaiSebelum: String(nilaiSebelum || '-').slice(0, 1000),
        nilaiSesudah: String(nilaiSesudah || '-').slice(0, 1000),
        alasan: String(alasan || '-').slice(0, 500),
      },
    });
  } catch (e) {
    console.error('logGasActivity error:', e);
  }
}

export async function getSettingJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await prisma.appSetting.findUnique({ where: { key } });
    if (!row || !row.value) return fallback;
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export async function setSettingJson(key: string, val: unknown): Promise<void> {
  const str = typeof val === 'string' ? val : JSON.stringify(val);
  await prisma.appSetting.upsert({
    where: { key },
    update: { value: str },
    create: { key, value: str },
  });
}

export type SyncDomainKey =
  | 'global'
  | 'stage'
  | 'order'
  | 'finance'
  | 'inventory'
  | 'hrd'
  | 'master'
  | 'dashboard'
  | 'customers';

export type SyncDomainMap = Record<SyncDomainKey, string>;

const DEFAULT_SYNC_DOMAINS: SyncDomainMap = {
  global: '0',
  stage: '0',
  order: '0',
  finance: '0',
  inventory: '0',
  hrd: '0',
  master: '0',
  dashboard: '0',
  customers: '0',
};

export async function getSyncDomains(): Promise<SyncDomainMap> {
  const stored = await getSettingJson<Partial<SyncDomainMap>>('WS_REV_DOMAINS', {});
  return { ...DEFAULT_SYNC_DOMAINS, ...stored };
}

export async function bumpSyncDomains(domains: SyncDomainKey[]): Promise<void> {
  invalidateServerMicroCache(domains);
  try {
    const current = await getSyncDomains();
    const ts = String(Date.now());
    current.global = ts;
    for (const d of domains) {
      current[d] = ts;
    }
    await setSettingJson('WS_REV_DOMAINS', current);
  } catch (e) {
    console.error('bumpSyncDomains error:', e);
  }
}

export function extractTokenAndParam(args: unknown[]): { param: any; token: string | null } {
  if (!args || args.length === 0) return { param: undefined, token: null };
  if (args.length === 1) {
    if (typeof args[0] === 'string') return { param: undefined, token: args[0] };
    return { param: args[0], token: null };
  }
  const last = args[args.length - 1];
  const token = typeof last === 'string' ? last : null;
  return { param: args[0], token };
}
