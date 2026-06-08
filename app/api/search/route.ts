import { NextRequest } from 'next/server'
import { z } from 'zod'
import { runAgent } from '@/lib/agent/orchestrator'
import { checkRateLimit } from '@/lib/rate-limit'
import type { AgentEvent } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 120

const SearchRequestSchema = z.object({
  query: z.string().min(2).max(300),
})

const KEEPALIVE_INTERVAL_MS = 15_000

export async function POST(req: NextRequest) {
  // Rate limiting by IP
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
  const { allowed, retryAfterMs } = await checkRateLimit(ip)
  if (!allowed) {
    return Response.json(
      { error: `Слишком много запросов. Подождите ${Math.ceil(retryAfterMs / 1000)} сек.` },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(retryAfterMs / 1000)) } }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = SearchRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Запрос должен быть от 2 до 300 символов' }, { status: 400 })
  }

  const query = parsed.data.query.trim()
  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false

      const send = (event: AgentEvent) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
        } catch {
          closed = true
        }
      }

      // Keepalive heartbeat — prevents proxy/browser timeout on long queries
      const heartbeat = setInterval(() => {
        if (closed) { clearInterval(heartbeat); return }
        try {
          controller.enqueue(encoder.encode(': keepalive\n\n'))
        } catch {
          closed = true
          clearInterval(heartbeat)
        }
      }, KEEPALIVE_INTERVAL_MS)

      try {
        await runAgent(query, send)
      } catch (err) {
        console.error('[/api/search] agent error:', err)
        send({ type: 'error', message: String(err) })
      } finally {
        clearInterval(heartbeat)
        closed = true
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
