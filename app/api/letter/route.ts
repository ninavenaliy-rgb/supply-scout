import { NextRequest } from 'next/server'
import { z } from 'zod'
import { generateLetter } from '@/lib/agent/orchestrator'
import { SupplierSchema } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 30

const LetterRequestSchema = z.object({
  supplier: SupplierSchema,
  query: z.string().min(1).max(500),
})

export async function POST(req: NextRequest) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON' }, { status: 400 })
  }

  const parsed = LetterRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 })
  }

  try {
    const letter = await generateLetter(parsed.data.supplier, parsed.data.query)
    return Response.json({ letter })
  } catch (err) {
    console.error('[/api/letter]', err)
    return Response.json({ error: 'Failed to generate letter' }, { status: 500 })
  }
}
