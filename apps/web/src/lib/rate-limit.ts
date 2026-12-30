interface Bucket {
  count: number;
  resetAt: number;
}

const MAX_BUCKETS = 10_000;

const globalRate = globalThis as unknown as {
  __klarsiftRateBuckets?: Map<string, Bucket>;
  __klarsiftRateOps?: number;
};
const buckets = (globalRate.__klarsiftRateBuckets ??= new Map<string, Bucket>());

function pruneExpiredBuckets(now: number): void {
  for (const [key, bucket] of buckets.entries()) {
    if (now >= bucket.resetAt) {
      buckets.delete(key);
    }
  }
  // Hard cap to guarantee bounded memory under distributed bot traffic
  if (buckets.size > MAX_BUCKETS) {
    const excess = buckets.size - MAX_BUCKETS;
    let removed = 0;
    for (const key of buckets.keys()) {
      buckets.delete(key);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  return (request.headers.get("x-real-ip")?.trim() || "local").slice(0, 64);
}

export function checkRateLimit(
  namespace: string,
  ip: string,
  limit: number,
  windowMs: number
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const now = Date.now();
  globalRate.__klarsiftRateOps = (globalRate.__klarsiftRateOps || 0) + 1;
  if (globalRate.__klarsiftRateOps % 100 === 0 || buckets.size > MAX_BUCKETS) {
    pruneExpiredBuckets(now);
  }

  const key = `${namespace}:${ip}`;
  const current = buckets.get(key);

  if (!current || now >= current.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
  }

  if (current.count >= limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
    };
  }

  current.count += 1;
  return { allowed: true, remaining: limit - current.count, retryAfterSec: 0 };
}
