/**
 * In-memory login rate limiter for single-process PM2 (fork) behind Nginx.
 * Keys primarily on (trusted client IP + normalized username) so multiple
 * staff members sharing one office/workshop Wi-Fi IP never lock each other out.
 * Note: state resets on process restart and does not span multiple Node workers.
 */

const ACCOUNT_WINDOW_MS = 10 * 60 * 1000;
const ACCOUNT_MAX_FAILURES = 10;
const ACCOUNT_BLOCK_MS = 5 * 60 * 1000;

const IP_WINDOW_MS = 5 * 60 * 1000;
const IP_MAX_FAILURES = 120;
const IP_BLOCK_MS = 5 * 60 * 1000;

const MAX_BUCKET_ENTRIES = 2000;

type RateBucket = {
  count: number;
  windowStart: number;
  blockedUntil: number;
};

type RateLimiterStore = {
  accounts: Map<string, RateBucket>;
  ips: Map<string, RateBucket>;
};

const globalForRateLimit = globalThis as unknown as {
  __arteesLoginRateLimiter?: RateLimiterStore;
};

function getStore(): RateLimiterStore {
  if (!globalForRateLimit.__arteesLoginRateLimiter) {
    globalForRateLimit.__arteesLoginRateLimiter = {
      accounts: new Map<string, RateBucket>(),
      ips: new Map<string, RateBucket>(),
    };
  }
  return globalForRateLimit.__arteesLoginRateLimiter;
}

function pruneMap(map: Map<string, RateBucket>, windowMs: number, now: number) {
  if (map.size < MAX_BUCKET_ENTRIES) return;
  for (const [key, bucket] of map.entries()) {
    const expiredBlock = bucket.blockedUntil > 0 && bucket.blockedUntil <= now;
    const expiredWindow = now - bucket.windowStart > windowMs && bucket.blockedUntil <= now;
    if (expiredBlock || expiredWindow) {
      map.delete(key);
    }
  }
  while (map.size >= MAX_BUCKET_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (!oldestKey) break;
    map.delete(oldestKey);
  }
}

function normalizeUserKey(username: string): string {
  return String(username || '').trim().toLowerCase() || '_empty_';
}

function normalizeIpKey(ip?: string | null): string {
  const s = String(ip || '').trim();
  return s || 'direct-local';
}

/**
 * Extracts trusted client IP strictly from Nginx's X-Real-IP header ($remote_addr).
 * Never trusts raw client-controlled X-Forwarded-For to avoid rate-limit spoofing.
 */
export function extractTrustedClientIp(req: { headers: { get(name: string): string | null } }): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  return realIp || 'direct-local';
}

export type LoginRateLimitCheck =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number; scope: 'account' | 'ip'; message: string };

/** Checks whether the login attempt is currently blocked for (ip, username) or extreme IP flood. */
export function checkLoginRateLimit(ip: string, username: string, now = Date.now()): LoginRateLimitCheck {
  const store = getStore();
  const ipKey = normalizeIpKey(ip);
  const acctKey = `${ipKey}::${normalizeUserKey(username)}`;

  const ipBucket = store.ips.get(ipKey);
  if (ipBucket && ipBucket.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((ipBucket.blockedUntil - now) / 1000));
    const mins = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return {
      allowed: false,
      retryAfterSeconds,
      scope: 'ip',
      message: `Terlalu banyak percobaan login gagal dari jaringan ini. Silakan tunggu sekitar ${mins} menit sebelum mencoba lagi.`,
    };
  }

  const acctBucket = store.accounts.get(acctKey);
  if (acctBucket && acctBucket.blockedUntil > now) {
    const retryAfterSeconds = Math.max(1, Math.ceil((acctBucket.blockedUntil - now) / 1000));
    const mins = Math.max(1, Math.ceil(retryAfterSeconds / 60));
    return {
      allowed: false,
      retryAfterSeconds,
      scope: 'account',
      message: `Terlalu banyak percobaan login gagal untuk akun ini. Silakan coba lagi dalam ${mins} menit.`,
    };
  }

  return { allowed: true };
}

function incrementBucket(
  map: Map<string, RateBucket>,
  key: string,
  windowMs: number,
  maxFailures: number,
  blockMs: number,
  now: number
) {
  pruneMap(map, windowMs, now);
  const existing = map.get(key);
  if (!existing || now - existing.windowStart > windowMs) {
    map.set(key, {
      count: 1,
      windowStart: now,
      blockedUntil: maxFailures <= 1 ? now + blockMs : 0,
    });
    return;
  }

  existing.count += 1;
  if (existing.count >= maxFailures) {
    existing.blockedUntil = now + blockMs;
  }
  map.set(key, existing);
}

/** Records a failed login attempt against (ip + username) and aggregate IP guard. */
export function recordFailedLoginAttempt(ip: string, username: string, now = Date.now()): void {
  const store = getStore();
  const ipKey = normalizeIpKey(ip);
  const acctKey = `${ipKey}::${normalizeUserKey(username)}`;

  incrementBucket(store.accounts, acctKey, ACCOUNT_WINDOW_MS, ACCOUNT_MAX_FAILURES, ACCOUNT_BLOCK_MS, now);
  incrementBucket(store.ips, ipKey, IP_WINDOW_MS, IP_MAX_FAILURES, IP_BLOCK_MS, now);
}

/** Clears failed-attempt bucket for this specific (ip + username) pair after successful login. */
export function clearLoginRateLimit(ip: string, username: string): void {
  const store = getStore();
  const acctKey = `${normalizeIpKey(ip)}::${normalizeUserKey(username)}`;
  store.accounts.delete(acctKey);
}

/** Test-only helper to reset all in-memory rate limit buckets cleanly. */
export function resetLoginRateLimiterForTest(): void {
  const store = getStore();
  store.accounts.clear();
  store.ips.clear();
}
