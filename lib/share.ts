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

export function parseShareUrl(): { query: string; suppliers: Supplier[] } | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  const share = params.get('share')
  if (!share) return null
  try {
    const { q, s } = JSON.parse(decodeURIComponent(atob(share)))
    if (!q || !Array.isArray(s)) return null
    const f = (v: unknown) => ({ value: (v as string | null) ?? null, sourceUrl: null, confidence: v ? 1 as const : 0 as const })
    const suppliers: Supplier[] = s.map((x: Record<string, unknown>, i: number) => ({
      id: `shared-${i}`,
      name: f(x.n), category: f(null), region: f(x.r),
      website: f(x.w),
      contacts: { phone: f(x.p), email: f(x.e), messenger: f(null) },
      moq: f(x.m), price: f(x.pr),
      certifications: { value: Array.isArray(x.c) ? x.c as string[] : null, sourceUrl: null, confidence: x.c ? 1 as const : 0 as const },
      delivery: f(x.d), notes: f(null),
      completeness: (x.cp as number) ?? 0,
      trust: (x.t as number) ?? 0,
      recommendation: null,
      sources: x.src ? [{ url: x.src as string, title: String(x.n ?? '') }] : [],
    }))
    return { query: q, suppliers }
  } catch {
    return null
  }
}
