import { v4 as uuidv4 } from 'uuid'
import type { Supplier } from '../types'
import { computeCompleteness, computeTrust } from '../types'

interface TwoGisContact {
  type: string
  value: string
}

interface TwoGisItem {
  id: string
  name: string
  address_name?: string
  full_address_name?: string
  rubrics?: Array<{ name: string }>
  contact_groups?: Array<{ contacts: TwoGisContact[] }>
}

function field<T>(value: T | null, sourceUrl: string | null = null, confidence: 0 | 1 | 2 = value !== null ? 1 : 0) {
  return { value, sourceUrl, confidence }
}

export async function search2Gis(query: string, apiKey: string): Promise<Supplier[]> {
  try {
    const url = new URL('https://catalog.api.2gis.com/3.0/items')
    url.searchParams.set('q', query)
    url.searchParams.set('key', apiKey)
    url.searchParams.set('fields', 'items.contact_groups,items.rubrics,items.address')
    url.searchParams.set('page_size', '15')
    url.searchParams.set('type', 'branch')

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) })
    if (!response.ok) return []

    const data = await response.json()
    const items: TwoGisItem[] = data.result?.items ?? []

    return items.flatMap((item): Supplier[] => {
      const contacts = item.contact_groups?.flatMap(g => g.contacts) ?? []
      const phone = contacts.find(c => c.type === 'phone')?.value ?? null
      const website = contacts.find(c => c.type === 'website')?.value ?? null
      const email = contacts.find(c => c.type === 'email')?.value ?? null
      const category = item.rubrics?.[0]?.name ?? null
      const address = item.full_address_name ?? item.address_name ?? null

      const src = website ?? `https://2gis.ru/search/${encodeURIComponent(item.name)}`

      const supplier: Supplier = {
        id: uuidv4(),
        name: field(item.name, src),
        category: field(category, src),
        region: field(address, src),
        website: field(website, src),
        contacts: {
          phone: field(phone, src),
          email: field(email, src),
          messenger: field(null),
        },
        moq: field(null),
        price: field(null),
        certifications: field(null),
        delivery: field(null),
        notes: field(null),
        completeness: 0,
        trust: 0,
        recommendation: null,
        sources: [{ url: src, title: item.name }],
      }

      const scored = { ...supplier, completeness: computeCompleteness(supplier), trust: computeTrust(supplier) }
      return scored.name.value ? [scored] : []
    })
  } catch {
    return []
  }
}
