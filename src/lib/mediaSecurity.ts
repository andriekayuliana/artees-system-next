import dns from 'dns/promises';
import https from 'https';
import net from 'net';
import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { GasUser, isKepalaProduksiRole, isOwnerOrAdminRole, ROLES, verifyGasToken } from '@/lib/gas-rpc/context';

export type MediaValidationProfile = 'RASTER_IMAGE_ONLY' | 'PAYMENT_PROOF';
export type RasterMimeType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
export type AllowedMediaMimeType = RasterMimeType | 'application/pdf';

export const MAX_RASTER_BYTES = 4 * 1024 * 1024;
export const MAX_COMPACT_IMAGE_BYTES = 1_500_000;
export const MAX_PAYMENT_PROOF_BYTES = 5 * 1024 * 1024;
export const MAX_EXTERNAL_FETCH_BYTES = 6 * 1024 * 1024;

export const SAFE_DRIVE_ID_RE = /^[a-zA-Z0-9_-]{10,120}$/;
export const SAFE_MEDIA_ID_RE = /^[a-zA-Z0-9_.:-]{1,140}$/;

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'drive.google.com',
  'lh3.googleusercontent.com',
  'drive.usercontent.google.com',
]);
const BLOCKED_DECLARED_MIMES = new Set([
  'image/svg+xml',
  'text/html',
  'application/xhtml+xml',
  'application/javascript',
  'text/javascript',
  'application/ecmascript',
  'text/xml',
  'application/xml',
  'image/x-icon',
]);

export type DetectedBinaryMedia = {
  mime: AllowedMediaMimeType;
  ext: 'jpg' | 'png' | 'webp' | 'gif' | 'pdf';
};

export type ValidatedMediaPayload = {
  buffer: Buffer;
  mime: AllowedMediaMimeType;
  ext: 'jpg' | 'png' | 'webp' | 'gif' | 'pdf';
  dataUri: string;
};

/** Detects true image or PDF format exclusively from binary magic bytes. */
export function detectBinaryMediaFormat(buf: Buffer): DetectedBinaryMedia | null {
  if (!buf || buf.length < 4) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  // GIF: GIF87a or GIF89a
  if (buf.length >= 6) {
    const hdr6 = buf.subarray(0, 6).toString('ascii');
    if (hdr6 === 'GIF87a' || hdr6 === 'GIF89a') {
      return { mime: 'image/gif', ext: 'gif' };
    }
  }

  // PDF: %PDF- (allow optional UTF-8 BOM + tiny leading whitespace)
  let offset = 0;
  if (buf.length >= 8 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    offset = 3;
  }
  while (offset < Math.min(buf.length, 16) && (buf[offset] === 0x20 || buf[offset] === 0x09 || buf[offset] === 0x0d || buf[offset] === 0x0a)) {
    offset++;
  }
  if (buf.length >= offset + 5 && buf.subarray(offset, offset + 5).toString('ascii') === '%PDF-') {
    return { mime: 'application/pdf', ext: 'pdf' };
  }

  return null;
}

function normalizeDeclaredMime(rawMime: string): string {
  const base = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg' || base === 'image/pjpeg') return 'image/jpeg';
  if (base === 'image/x-png') return 'image/png';
  return base;
}

function assertBinaryMatchesProfile(
  buf: Buffer,
  declaredMimeRaw: string,
  profile: MediaValidationProfile,
  maxBytes: number
): DetectedBinaryMedia {
  if (!buf || buf.length === 0) {
    throw new Error('Payload file kosong atau tidak valid.');
  }
  if (buf.length > maxBytes) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    throw new Error(`Ukuran file melebihi batas maksimal ${maxMb} MB.`);
  }

  const declared = normalizeDeclaredMime(declaredMimeRaw);
  if (declared && BLOCKED_DECLARED_MIMES.has(declared)) {
    throw new Error(`Format file "${declared}" tidak diizinkan demi keamanan.`);
  }

  const detected = detectBinaryMediaFormat(buf);
  if (!detected) {
    throw new Error('Format file tidak valid. Hanya gambar JPG/PNG/WebP/GIF atau dokumen PDF (khusus bukti bayar) yang diizinkan.');
  }

  if (profile === 'RASTER_IMAGE_ONLY' && detected.mime === 'application/pdf') {
    throw new Error('Dokumen PDF hanya diizinkan pada unggahan bukti pembayaran.');
  }

  if (declared && declared !== 'application/octet-stream') {
    if (declared === 'application/pdf' && detected.mime !== 'application/pdf') {
      throw new Error('Isi file tidak cocok dengan deklarasi PDF.');
    }
    if (declared.startsWith('image/') && declared !== detected.mime) {
      // Reject mismatched image claims (e.g. PDF or HTML disguised as image/png) unless both are raster?
      // Still reject PDF disguised as image/*, or raster vs completely different format.
      if (detected.mime === 'application/pdf') {
        throw new Error('File PDF tidak boleh disamarkan sebagai gambar.');
      }
    } else if (!declared.startsWith('image/') && declared !== 'application/pdf') {
      throw new Error(`Tipe MIME "${declared}" tidak diizinkan.`);
    }
  }

  return detected;
}

/** Validates and normalizes a `data:...;base64,...` or raw base64 payload against magic bytes. */
export function validateAndNormalizeDataUri(
  rawInput: unknown,
  profile: MediaValidationProfile,
  opts?: { mimeHint?: unknown; maxBytes?: number }
): ValidatedMediaPayload {
  const s = String(rawInput || '').trim();
  if (!s) throw new Error('Data file tidak ditemukan.');

  const defaultMax = profile === 'PAYMENT_PROOF' ? MAX_PAYMENT_PROOF_BYTES : MAX_RASTER_BYTES;
  const maxBytes = opts?.maxBytes ?? defaultMax;
  const maxBase64Chars = Math.ceil(maxBytes * 1.45) + 256;
  if (s.length > maxBase64Chars) {
    const maxMb = (maxBytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '');
    throw new Error(`Ukuran file melebihi batas maksimal ${maxMb} MB.`);
  }

  let declaredMime = String(opts?.mimeHint || '').trim();
  let b64Part = s;
  if (s.startsWith('data:')) {
    const commaIdx = s.indexOf(',');
    if (commaIdx === -1) throw new Error('Format Data URI tidak valid.');
    const meta = s.slice(5, commaIdx);
    if (!/;base64$/i.test(meta) && !meta.toLowerCase().includes(';base64')) {
      throw new Error('Hanya Data URI base64 yang didukung.');
    }
    declaredMime = meta.split(';')[0] || declaredMime;
    b64Part = s.slice(commaIdx + 1);
  }

  const cleanB64 = b64Part.replace(/\s+/g, '');
  if (!cleanB64 || !/^[A-Za-z0-9+/=]+$/.test(cleanB64)) {
    throw new Error('Encoding base64 file tidak valid.');
  }

  const buffer = Buffer.from(cleanB64, 'base64');
  const detected = assertBinaryMatchesProfile(buffer, declaredMime, profile, maxBytes);

  return {
    buffer,
    mime: detected.mime,
    ext: detected.ext,
    dataUri: `data:${detected.mime};base64,${cleanB64}`,
  };
}

/** Decodes a stored DB `data:` URI at serve time, ensuring magic bytes match profile. */
export function decodeSafeStoredMedia(rawVal: string, profile: MediaValidationProfile): ValidatedMediaPayload | null {
  const s = String(rawVal || '').trim();
  if (!s.startsWith('data:')) return null;
  try {
    return validateAndNormalizeDataUri(s, profile, {
      maxBytes: profile === 'PAYMENT_PROOF' ? MAX_PAYMENT_PROOF_BYTES : MAX_EXTERNAL_FETCH_BYTES,
    });
  } catch {
    return null;
  }
}

/** Validates an external media URL against the trusted Google Drive HTTPS host allowlist. */
export function validateSafeExternalUrl(rawUrl: string): URL | null {
  const s = String(rawUrl || '').trim();
  if (!s || /[\r\n\t\0"'<>\\]/.test(s)) return null;
  let parsed: URL;
  try {
    parsed = new URL(s);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== '443') return null;

  const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || net.isIP(host) !== 0) return null;
  if (host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') return null;

  const isAllowedHost = ALLOWED_EXTERNAL_HOSTS.has(host) || host.endsWith('.googleusercontent.com');
  if (!isAllowedHost) return null;

  return parsed;
}

/** Validates an internal `/api/media?...` relative path string cleanly. */
export function isValidInternalMediaPath(rawUrl: string): boolean {
  const s = String(rawUrl || '').trim();
  if (!s.startsWith('/api/media?') || /[\r\n\t\0"'<>\\]/.test(s)) return false;
  try {
    const u = new URL(s, 'https://artees.local');
    if (u.origin !== 'https://artees.local' || u.pathname !== '/api/media') return false;
    const t = u.searchParams.get('type') || '';
    const id = u.searchParams.get('id') || '';
    return Boolean(t && id && SAFE_MEDIA_ID_RE.test(id));
  } catch {
    return false;
  }
}

/**
 * Validates any persisted media field (`data:`, `https://drive...`, `/api/media?...`, or empty)
 * on write endpoints to prevent XSS payloads, Open Redirect targets, and arbitrary external hosts.
 */
export function sanitizeAndValidateMediaInput(
  rawInput: unknown,
  profile: MediaValidationProfile,
  opts?: { mimeHint?: unknown; maxBytes?: number; allowEmpty?: boolean }
): string {
  const s = String(rawInput ?? '').trim();
  if (!s || s === '-') {
    if (opts?.allowEmpty === false) throw new Error('Data media wajib diisi.');
    return s === '-' ? '-' : '';
  }
  if (isValidInternalMediaPath(s)) {
    return s;
  }
  if (/^(https?:|\/\/|javascript:|vbscript:|file:)/i.test(s)) {
    const safeUrl = validateSafeExternalUrl(s);
    if (!safeUrl) {
      throw new Error('URL media eksternal tidak diizinkan. Gunakan upload file langsung atau link HTTPS Google Drive yang sah.');
    }
    return safeUrl.toString();
  }
  const normalized = validateAndNormalizeDataUri(s, profile, {
    mimeHint: opts?.mimeHint,
    maxBytes: opts?.maxBytes,
  });
  return normalized.dataUri;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const octet = Number(p);
    if (octet < 0 || octet > 255) return null;
    num = (num << 8) | octet;
  }
  return num >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  if (n === null) return true;
  const inRange = (cidrBase: number, maskBits: number) => {
    const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
    return (n & mask) === (cidrBase & mask);
  };
  return (
    inRange(0x00000000, 8) || // 0.0.0.0/8 unspecified
    inRange(0x0a000000, 8) || // 10.0.0.0/8 private
    inRange(0x64400000, 10) || // 100.64.0.0/10 CGNAT
    inRange(0x7f000000, 8) || // 127.0.0.0/8 loopback
    inRange(0xa9fe0000, 16) || // 169.254.0.0/16 link-local & cloud metadata
    inRange(0xac100000, 12) || // 172.16.0.0/12 private
    inRange(0xc0000000, 24) || // 192.0.0.0/24 IETF protocol assignments
    inRange(0xc0000200, 24) || // 192.0.2.0/24 TEST-NET-1
    inRange(0xc0a80000, 16) || // 192.168.0.0/16 private
    inRange(0xc6120000, 15) || // 198.18.0.0/15 benchmarking
    inRange(0xc6336400, 24) || // 198.51.100.0/24 TEST-NET-2
    inRange(0xcb007100, 24) || // 203.0.113.0/24 TEST-NET-3
    inRange(0xe0000000, 4) // 224.0.0.0/4 multicast & reserved 240.0.0.0/4
  );
}

/** Returns true if an IPv4 or IPv6 address points to loopback, private, link-local, metadata, or reserved ranges. */
export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = String(ipRaw || '').trim().toLowerCase().split('%')[0];
  const ver = net.isIP(ip);
  if (ver === 4) return isPrivateOrReservedIpv4(ip);
  if (ver !== 6) return true;

  if (ip === '::' || ip === '::1') return true;
  if (ip.startsWith('::ffff:')) {
    const rest = ip.slice(7);
    if (net.isIP(rest) === 4) return isPrivateOrReservedIpv4(rest);
    const hexParts = rest.split(':');
    if (hexParts.length === 2) {
      const hi = parseInt(hexParts[0], 16);
      const lo = parseInt(hexParts[1], 16);
      if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
        const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
        return isPrivateOrReservedIpv4(ipv4);
      }
    }
    return true;
  }

  // Expand first hextet safely
  const firstHex = parseInt((ip.split(':')[0] || '0'), 16);
  if (!Number.isNaN(firstHex)) {
    // fc00::/7 Unique Local Address (fc00..fdff)
    if ((firstHex & 0xfe00) === 0xfc00) return true;
    // fe80::/10 Link-Local (fe80..febf)
    if ((firstHex & 0xffc0) === 0xfe80) return true;
    // ff00::/8 Multicast
    if ((firstHex & 0xff00) === 0xff00) return true;
  }
  // 2001:db8::/32 documentation range
  if (ip.startsWith('2001:db8:') || ip.startsWith('2001:0db8:')) return true;
  // ::ffff:0:0/96 or 64:ff9b::/96 NAT64 check
  if (ip.startsWith('64:ff9b::')) return true;

  return false;
}

export type DnsLookupFn = (hostname: string) => Promise<Array<{ address: string }>>;

export type PinnedHttpsRequestInput = {
  url: URL;
  pinnedIp: string;
  pinnedFamily: 4 | 6;
  headers: Record<string, string>;
  timeoutMs: number;
  maxBytes: number;
  onSocketConnect?: (info: { hostname: string; pinnedIp: string; remoteAddress?: string }) => void;
};

export type PinnedHttpsResponse = {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
  pinnedIp: string;
  remoteAddress?: string;
};

const defaultDnsLookup: DnsLookupFn = async (hostname: string) => {
  return dns.lookup(hostname, { all: true, verbatim: true });
};

/**
 * Performs an HTTPS GET pinned strictly to the validated public IP (`pinnedIp`)
 * using a dedicated single-use `https.Agent` and a synchronous `lookup` callback
 * so no second DNS lookup or keep-alive socket reuse can bypass validation.
 */
async function performPinnedHttpsGet(input: PinnedHttpsRequestInput): Promise<PinnedHttpsResponse> {
  const { url, pinnedIp, pinnedFamily, headers, timeoutMs, maxBytes, onSocketConnect } = input;

  return new Promise<PinnedHttpsResponse>((resolve, reject) => {
    const pinnedLookup = (
      _hostname: string,
      optionsOrCb: unknown,
      maybeCb?: (...args: unknown[]) => void
    ) => {
      const cb = typeof optionsOrCb === 'function'
        ? (optionsOrCb as (...args: unknown[]) => void)
        : maybeCb!;
      const wantsAll =
        typeof optionsOrCb === 'object' &&
        optionsOrCb !== null &&
        Boolean((optionsOrCb as { all?: boolean }).all);
      if (wantsAll) {
        cb(null, [{ address: pinnedIp, family: pinnedFamily }]);
      } else {
        cb(null, pinnedIp, pinnedFamily);
      }
    };

    const agent = new https.Agent({
      keepAlive: false,
      maxSockets: 1,
      lookup: pinnedLookup as never,
    });

    let settled = false;
    let connectedRemoteAddress: string | undefined;

    const fail = (err: Error) => {
      if (settled) return;
      settled = true;
      agent.destroy();
      reject(err);
    };

    const portNum = url.port ? Number(url.port) : 443;
    const req = https.request(
      {
        protocol: 'https:',
        hostname: url.hostname,
        port: portNum,
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        agent,
        lookup: pinnedLookup as never,
        servername: url.hostname,
        rejectUnauthorized: true,
        timeout: timeoutMs,
        headers: {
          Host: url.host,
          ...headers,
        },
      },
      (res) => {
        const status = res.statusCode || 0;
        const contentLenHeader = Number(res.headers['content-length'] || '0');
        if (Number.isFinite(contentLenHeader) && contentLenHeader > maxBytes) {
          res.destroy();
          req.destroy();
          fail(new Error('Payload exceeds maximum allowed size'));
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > maxBytes) {
            res.destroy();
            req.destroy();
            fail(new Error('Stream exceeds maximum allowed size'));
            return;
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          if (settled) return;
          settled = true;
          agent.destroy();
          resolve({
            status,
            headers: res.headers,
            body: Buffer.concat(chunks, total),
            pinnedIp,
            remoteAddress: connectedRemoteAddress,
          });
        });

        res.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
      }
    );

    req.on('socket', (socket) => {
      socket.on('connect', () => {
        connectedRemoteAddress = socket.remoteAddress;
        if (onSocketConnect) {
          onSocketConnect({
            hostname: url.hostname,
            pinnedIp,
            remoteAddress: connectedRemoteAddress,
          });
        }
        if (connectedRemoteAddress && isPrivateOrReservedIp(connectedRemoteAddress)) {
          req.destroy(new Error('Connected socket resolved to a restricted IP address'));
        }
      });
    });

    req.on('timeout', () => {
      req.destroy(new Error('External HTTPS request timed out'));
    });

    req.on('error', (err) => fail(err instanceof Error ? err : new Error(String(err))));
    req.end();
  });
}

export type PinnedTransportFn = (input: PinnedHttpsRequestInput) => Promise<PinnedHttpsResponse>;

/**
 * Fetches an external raster image safely against SSRF, DNS rebinding (TOCTOU via pinned socket lookup),
 * malicious redirects, SVG responses, and oversized payloads.
 */
export async function fetchSafeExternalImage(
  rawUrl: string,
  opts?: {
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
    dnsLookup?: DnsLookupFn;
    pinnedTransport?: PinnedTransportFn;
    headers?: Record<string, string>;
    onPinnedConnect?: (info: { hostname: string; pinnedIp: string; remoteAddress?: string }) => void;
  }
): Promise<ValidatedMediaPayload | null> {
  const maxBytes = opts?.maxBytes ?? MAX_EXTERNAL_FETCH_BYTES;
  const timeoutMs = opts?.timeoutMs ?? 10_000;
  const maxRedirects = opts?.maxRedirects ?? 3;
  const lookupFn = opts?.dnsLookup ?? defaultDnsLookup;
  const transportFn = opts?.pinnedTransport ?? performPinnedHttpsGet;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const parsed = validateSafeExternalUrl(currentUrl);
    if (!parsed) return null;

    let resolvedIps: Array<{ address: string }>;
    try {
      resolvedIps = await lookupFn(parsed.hostname);
    } catch {
      return null;
    }
    if (!resolvedIps || resolvedIps.length === 0) return null;
    if (resolvedIps.some((entry) => isPrivateOrReservedIp(entry.address))) {
      return null;
    }

    const pinnedIp = resolvedIps[0].address;
    const ipVer = net.isIP(pinnedIp);
    if (ipVer !== 4 && ipVer !== 6) return null;
    const pinnedFamily: 4 | 6 = ipVer === 6 ? 6 : 4;

    let res: PinnedHttpsResponse;
    try {
      res = await transportFn({
        url: parsed,
        pinnedIp,
        pinnedFamily,
        timeoutMs,
        maxBytes,
        onSocketConnect: opts?.onPinnedConnect,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; ArteesMediaProxy/1.0)',
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*;q=0.5',
          ...(opts?.headers || {}),
        },
      });
    } catch {
      return null;
    }

    if (res.status >= 300 && res.status < 400) {
      const rawLoc = res.headers['location'];
      const loc = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
      if (!loc || hop >= maxRedirects) return null;
      try {
        currentUrl = new URL(loc, parsed.toString()).toString();
      } catch {
        return null;
      }
      continue;
    }

    if (res.status < 200 || res.status >= 300) return null;

    const rawCt = res.headers['content-type'];
    const ctVal = Array.isArray(rawCt) ? rawCt[0] : rawCt || '';
    const ct = normalizeDeclaredMime(ctVal);
    if (ct && BLOCKED_DECLARED_MIMES.has(ct)) return null;
    if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') return null;

    try {
      const detected = assertBinaryMatchesProfile(res.body, ct, 'RASTER_IMAGE_ONLY', maxBytes);
      return {
        buffer: res.body,
        mime: detected.mime,
        ext: detected.ext,
        dataUri: `data:${detected.mime};base64,${res.body.toString('base64')}`,
      };
    } catch {
      return null;
    }
  }

  return null;
}

/** Extracts a Google Drive file ID from common Drive sharing or thumbnail URLs. */
export function extractDriveFileIdFromUrl(rawUrl?: string | null): string {
  const s = String(rawUrl || '').trim();
  if (!s || s.startsWith('data:') || s.startsWith('blob:')) return '';
  let m = s.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/i);
  if (m && m[1] && SAFE_DRIVE_ID_RE.test(m[1])) return m[1];
  m = s.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,120})(?:[/?=&#]|$)/i);
  if (m && m[1] && SAFE_DRIVE_ID_RE.test(m[1])) return m[1];
  return '';
}

/** Resolves an authenticated active ARTEES user from cookie or Authorization Bearer header (never URL query). */
export async function resolveAuthenticatedMediaUser(req: NextRequest): Promise<GasUser | null> {
  const authHeader = req.headers.get('authorization') || '';
  if (/^Bearer\s+/i.test(authHeader)) {
    const bearer = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (bearer) {
      const tokUser = await verifyGasToken(bearer);
      if (tokUser) return tokUser;
    }
  }
  const cookieUser = await getCurrentUser();
  return cookieUser ? { ...cookieUser } : null;
}

export function isSublimCuttingQcRole(role?: string): boolean {
  const r = String(role || '').toUpperCase();
  return (
    r === ROLES.SUBLIM ||
    r === 'OPERATOR_SUBLIM' ||
    r === ROLES.CUTTING ||
    r === 'OPERATOR_CUTTING' ||
    r === ROLES.QC ||
    r === 'PETUGAS_QC' ||
    r === 'PRESS'
  );
}

export function isPackingRole(role?: string): boolean {
  const r = String(role || '').toUpperCase();
  return r === ROLES.PACKING || r === 'PETUGAS_PACKING' || r === 'PENGIRIMAN';
}

export function canAccessMakloonPanelRole(role?: string): boolean {
  return isOwnerOrAdminRole(role) || isKepalaProduksiRole(role) || isSublimCuttingQcRole(role);
}

export function canAccessReturMediaRole(role?: string): boolean {
  return isOwnerOrAdminRole(role) || isKepalaProduksiRole(role);
}

export function canAccessReadyJerseyMediaRole(role?: string): boolean {
  return isOwnerOrAdminRole(role);
}

export function canAccessSignatureOrPaymentRole(role?: string): boolean {
  return isOwnerOrAdminRole(role);
}

export type DriveAssetScope =
  | 'PUBLIC_LOGO'
  | 'SIGNATURE'
  | 'PAYMENT'
  | 'READY_JERSEY'
  | 'RETUR'
  | 'MAKLOON_PANEL'
  | 'ACTIVE_ITEM'
  | 'DELETED_ITEM'
  | 'AVATAR';

export async function getPublicLogoDriveId(): Promise<string> {
  const rows = await prisma.appSetting.findMany({
    where: { key: { in: ['APP_LOGO_URL', 'BRAND_LOGO_DATA_URI'] } },
    select: { key: true, value: true },
  });
  let appLogo = '';
  let brandLogo = '';
  for (const r of rows) {
    let val = String(r.value || '').trim();
    if (val.startsWith('"')) {
      try {
        val = String(JSON.parse(val) || '').trim();
      } catch {
        // ignore JSON parse fallback
      }
    }
    if (r.key === 'APP_LOGO_URL') appLogo = val;
    else if (r.key === 'BRAND_LOGO_DATA_URI') brandLogo = val;
  }
  const chosen = appLogo || brandLogo;
  return extractDriveFileIdFromUrl(chosen);
}

/**
 * Identifies which business scope owns a Google Drive file ID in the DB (null if unknown).
 * Priority order strictly checks most sensitive financial/signature scopes first so a shared
 * Drive ID can never be downgraded to `ACTIVE_ITEM` or `AVATAR`.
 */
export async function resolveDriveAssetScope(driveId: string): Promise<DriveAssetScope | null> {
  if (!SAFE_DRIVE_ID_RE.test(driveId)) return null;

  // 1. PUBLIC_LOGO
  const publicLogoId = await getPublicLogoDriveId();
  if (publicLogoId && publicLogoId === driveId) {
    return 'PUBLIC_LOGO';
  }

  // 2. OrderPayment / PAYMENT
  const payRows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "OrderPayment"
    WHERE strpos(COALESCE("buktiUrl", ''), ${driveId}) > 0
    LIMIT 1
  `);
  if (payRows.length > 0) return 'PAYMENT';

  // 3-4. Fetch all matching AppSetting keys deterministically (SIGNATURE > READY_JERSEY > MAKLOON_PANEL > AVATAR)
  const settingRows = await prisma.$queryRaw<Array<{ key: string }>>(Prisma.sql`
    SELECT "key"
    FROM "AppSetting"
    WHERE (
      "key" IN ('APP_SIGNATURE_URL', 'APP_LOGO_URL', 'BRAND_LOGO_DATA_URI')
      OR "key" LIKE 'RDY_IMG_%'
      OR "key" LIKE 'MKL_IMG_%'
      OR "key" LIKE 'USER_AVATAR_%'
    )
      AND strpos(COALESCE("value", ''), ${driveId}) > 0
  `);
  const settingKeys = settingRows.map((r) => String(r.key || ''));
  if (settingKeys.includes('APP_SIGNATURE_URL')) return 'SIGNATURE';
  if (settingKeys.some((k) => k.startsWith('RDY_IMG_'))) return 'READY_JERSEY';

  const returRows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id" FROM "ReturStock"
    WHERE "isDeleted" = false AND strpos(COALESCE("fotoDepan", ''), ${driveId}) > 0
    LIMIT 1
  `);
  if (returRows.length > 0) return 'RETUR';

  if (settingKeys.some((k) => k.startsWith('MKL_IMG_'))) return 'MAKLOON_PANEL';

  const itemRows = await prisma.$queryRaw<Array<{ isDeleted: boolean }>>(Prisma.sql`
    SELECT o."isDeleted"
    FROM "OrderItem" oi
    INNER JOIN "Order" o ON o."id" = oi."orderId"
    WHERE strpos(COALESCE(oi."fotoDepan", ''), ${driveId}) > 0
       OR strpos(COALESCE(oi."fotoBelakang", ''), ${driveId}) > 0
       OR strpos(COALESCE(oi."fotoKerah", ''), ${driveId}) > 0
       OR strpos(COALESCE(oi."fotoBawah", ''), ${driveId}) > 0
    ORDER BY o."isDeleted" ASC
    LIMIT 1
  `);
  if (itemRows.length > 0) {
    return itemRows[0].isDeleted ? 'DELETED_ITEM' : 'ACTIVE_ITEM';
  }

  if (settingKeys.some((k) => k.startsWith('USER_AVATAR_'))) return 'AVATAR';

  return null;
}

export function canUserAccessDriveScope(role: string, scope: DriveAssetScope): boolean {
  switch (scope) {
    case 'PUBLIC_LOGO':
      return true;
    case 'SIGNATURE':
    case 'PAYMENT':
    case 'READY_JERSEY':
    case 'DELETED_ITEM':
      return canAccessSignatureOrPaymentRole(role);
    case 'RETUR':
      return canAccessReturMediaRole(role);
    case 'MAKLOON_PANEL':
      return canAccessMakloonPanelRole(role);
    case 'ACTIVE_ITEM':
    case 'AVATAR':
      return true;
    default:
      return false;
  }
}

export function normalizeAppSettingImageValue(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('"')) {
    try {
      return String(JSON.parse(s) || '').trim();
    } catch {
      return s;
    }
  }
  return s;
}
