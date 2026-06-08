import { Redis } from '@upstash/redis'

const WINDOW_MS = 60_000
const MAX_REQUESTS = 5

// Upstash Redis when env vars present, in-memory fallback for dev/single-instance
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null

// In-memory fallback
const buckets = new Map<string, { count: number; resetAt: number }>()

export async function checkRateLimit(ip: string): Promise<{ allowed: boolean; retryAfterMs: number }> {
  if (redis) {
    const key = `rl:${ip}`
    const count = await redis.incr(key)
    if (count === 1) await redis.pexpire(key, WINDOW_MS)
    if (count > MAX_REQUESTS) {
      const ttl = await redis.pttl(key)
      return { allowed: false, retryAfterMs: ttl > 0 ? ttl : WINDOW_MS }
    }
    return { allowed: true, retryAfterMs: 0 }
  }

  // In-memory fallback
  const now = Date.now()
  const entry = buckets.get(ip)
  if (!entry || now > entry.resetAt) {
    buckets.set(ip, { count: 1, resetAt: now + WINDOW_MS })
    return { allowed: true, retryAfterMs: 0 }
  }
  if (entry.count >= MAX_REQUESTS) {
    return { allowed: false, retryAfterMs: entry.resetAt - now }
  }
  entry.count++
  return { allowed: true, retryAfterMs: 0 }
}
