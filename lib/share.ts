import type { Supplier } from './types'

// Encode shortlisted supplier IDs + query into a shareable URL
export function buildShareUrl(suppliers: Supplier[], query: string): string {
  if (typeof window === 'undefined') return ''
  const payload = {
    q: query,
    s: suppliers.map(s => ({
      n: s.name.value,
      r: s.region.value,
      w: s.website.value,
      p: s.contacts.phone.value,
      e: s.contacts.email.value,
      m: s.moq.value,
      pr: s.price.value,
      c: s.certifications.value,
      d: s.delivery.value,
      cp: s.completeness,
      t: s.trust,
      src: s.sources[0]?.url ?? null,
    })),
  }
  const encoded = btoa(encodeURIComponent(JSON.stringify(payload)))
  return `${window.location.origin}?share=${encoded}`
}

export function parseShareUrl(): { query: string; suppliers: Partial<Supplier>[] } | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const share = params.get('share')
  if (!share) return null
  try {
    return JSON.parse(decodeURIComponent(atob(share)))
  } catch {
    return null
  }
}
