import { NextRequest } from 'next/server'
import { z } from 'zod'

export const runtime = 'nodejs'

const Schema = z.object({ name: z.string().min(2).max(200) })

interface EgrulResult {
  g: string   // full name
  n: string   // short name
  i: string   // INN
  o: string   // OGRN
  a?: string  // address
  e?: string  // status
}

export async function POST(req: NextRequest) {
  let body: unknown
  try { body = await req.json() } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }

  const parsed = Schema.safeParse(body)
  if (!parsed.success) return Response.json({ error: 'Invalid request' }, { status: 400 })

  try {
    // ФНС public ЕГРЮЛ search
    const response = await fetch(
      `https://egrul.nalog.ru/search-result/${encodeURIComponent(parsed.data.name)}/vyp5/1/`,
      {
        headers: {
          'Accept': 'application/json',
          'User-Agent': 'Mozilla/5.0 (compatible; SupplyScout/1.0)',
        },
      }
    )

    if (!response.ok) {
      return Response.json({ found: false, error: 'ЕГРЮЛ недоступен' })
    }

    const data = await response.json()
    const rows: EgrulResult[] = data.rows ?? []

    if (rows.length === 0) {
      return Response.json({ found: false })
    }

    const top = rows[0]
    return Response.json({
      found: true,
      name: top.g ?? top.n,
      inn: top.i,
      ogrn: top.o,
      address: top.a ?? null,
      // ФНС: field 'e' is empty/absent for active companies; liquidated ones have a non-empty value
      active: !top.e,
    })
  } catch (err) {
    console.error('[/api/egrul]', err)
    return Response.json({ found: false, error: 'Ошибка запроса к ЕГРЮЛ' })
  }
}
