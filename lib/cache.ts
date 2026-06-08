import { promises as fs } from 'fs'
import path from 'path'
import crypto from 'crypto'

const CACHE_DIR = process.env.VERCEL ? '/tmp/.cache' : path.join(process.cwd(), '.cache')
const TTL_MS = 60 * 60 * 1000 // 1 hour

async function ensureCacheDir() {
  await fs.mkdir(CACHE_DIR, { recursive: true })
}

function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex')
}

interface CacheEntry<T> {
  ts: number
  value: T
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    await ensureCacheDir()
    const file = path.join(CACHE_DIR, `${hashKey(key)}.json`)
    const data = await fs.readFile(file, 'utf-8')
    const parsed: CacheEntry<T> = JSON.parse(data)
    if (Date.now() - parsed.ts > TTL_MS) return null
    return parsed.value
  } catch {
    return null
  }
}

export async function cacheSet<T>(key: string, value: T): Promise<void> {
  try {
    await ensureCacheDir()
    const file = path.join(CACHE_DIR, `${hashKey(key)}.json`)
    const entry: CacheEntry<T> = { ts: Date.now(), value }
    await fs.writeFile(file, JSON.stringify(entry), 'utf-8')
  } catch {
    // Cache failures are non-fatal
  }
}
