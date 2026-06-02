import { NextRequest } from 'next/server'
import { generateLetter } from '@/lib/agent/orchestrator'
import type { Supplier } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 30

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { supplier, query } = body as { supplier: Supplier; query: string }

  if (!supplier || !query) {
    return new Response(JSON.stringify({ error: 'supplier and query required' }), { status: 400 })
  }

  const letter = await generateLetter(supplier, query)
  return Response.json({ letter })
}
