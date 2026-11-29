import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnv } from "@/lib/env";

export type RateLimitBucket =
  | "login"
  | "signup"
  | "otpSend"
  | "otpVerify"
  | "upload"
  | "consentRequest"
  | "verifyPage"
  | "ctcCheck"
  | "fraudReport";

interface BucketConfig {
  requests: number;
  window: `${number} m` | `${number} s`;
  windowMs: number;
}

const BUCKET_CONFIGS: Record<RateLimitBucket, BucketConfig> = {
  login: { requests: 10, window: "10 m", windowMs: 10 * 60_000 },
  signup: { requests: 5, window: "10 m", windowMs: 10 * 60_000 },
  otpSend: { requests: 3, window: "10 m", windowMs: 10 * 60_000 },
  otpVerify: { requests: 5, window: "10 m", windowMs: 10 * 60_000 },
  upload: { requests: 10, window: "10 m", windowMs: 10 * 60_000 },
  consentRequest: { requests: 20, window: "10 m", windowMs: 10 * 60_000 },
  verifyPage: { requests: 30, window: "10 m", windowMs: 10 * 60_000 },
  ctcCheck: { requests: 5, window: "10 m", windowMs: 10 * 60_000 },
  fraudReport: { requests: 5, window: "10 m", windowMs: 10 * 60_000 },
};

let cachedRedis: Redis | null | undefined;
const limiters = new Map<RateLimitBucket, Ratelimit>();
const memoryBuckets = new Map<string, number[]>();

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) {
    return cachedRedis;
  }
  const env = getEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
  return cachedRedis;
}

function checkMemoryRateLimit(bucket: RateLimitBucket, key: string): boolean {
  const cfg = BUCKET_CONFIGS[bucket];
  const fullKey = `${bucket}:${key}`;
  const now = Date.now();
  const cutoff = now - cfg.windowMs;
  const timestamps = (memoryBuckets.get(fullKey) ?? []).filter((t) => t > cutoff);
  if (timestamps.length >= cfg.requests) {
    memoryBuckets.set(fullKey, timestamps);
    return false;
  }
  timestamps.push(now);
  memoryBuckets.set(fullKey, timestamps);
  return true;
}

/** Enforces a sliding-window rate limit for the given bucket and identifier. */
export async function checkRateLimit(
  bucket: RateLimitBucket,
  identifier: string,
): Promise<{ allowed: boolean }> {
  const redis = getRedisClient();
  if (!redis) {
    return { allowed: checkMemoryRateLimit(bucket, identifier) };
  }

  let limiter = limiters.get(bucket);
  if (!limiter) {
    const cfg = BUCKET_CONFIGS[bucket];
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(cfg.requests, cfg.window),
      prefix: `offerprint:rl:${bucket}`,
    });
    limiters.set(bucket, limiter);
  }

  try {
    const result = await limiter.limit(identifier);
    return { allowed: result.success };
  } catch {
    return { allowed: checkMemoryRateLimit(bucket, identifier) };
  }
}
