import { describe, it, expect } from 'vitest'
import { computeCompleteness, computeTrust } from './types'
import type { Supplier } from './types'

const nullField = { value: null, sourceUrl: null, confidence: 0 as const }
const f2 = (v: string) => ({ value: v, sourceUrl: 'https://example.com', confidence: 2 as const })
const f1 = (v: string) => ({ value: v, sourceUrl: 'https://example.com', confidence: 1 as const })

const base: Supplier = {
  id: 'test-1',
  name: f2('ООО Тест'),
  category: f2('упаковка'),
  region: nullField,
  website: f2('https://test.ru'),
  contacts: { phone: nullField, email: f1('test@test.ru'), messenger: nullField },
  moq: f2('от 1000 шт'),
  price: nullField,
  certifications: nullField,
  delivery: nullField,
  notes: nullField,
  completeness: 0,
  trust: 0,
  recommendation: null,
  sources: [{ url: 'https://test.ru', title: 'Test' }],
}

describe('computeCompleteness', () => {
  it('returns 0 for completely empty supplier', () => {
    const empty: Supplier = { ...base, name: nullField, category: nullField, website: nullField, contacts: { phone: nullField, email: nullField, messenger: nullField }, moq: nullField }
    expect(computeCompleteness(empty)).toBe(0)
  })

  it('counts filled fields correctly (5/10 = 50%)', () => {
    expect(computeCompleteness(base)).toBe(50)
  })

  it('returns 100 for fully filled supplier', () => {
    const full: Supplier = {
      ...base,
      region: f2('Москва'),
      contacts: { phone: f2('+7 495 123-45-67'), email: f2('info@test.ru'), messenger: nullField },
      price: f2('от 3 руб/шт'),
      certifications: { value: ['ГОСТ Р 52903'], sourceUrl: 'https://test.ru', confidence: 2 },
      delivery: f2('по РФ'),
    }
    expect(computeCompleteness(full)).toBe(100)
  })
})

describe('computeTrust', () => {
  it('returns 0 for empty supplier', () => {
    const empty: Supplier = { ...base, name: nullField, website: nullField, contacts: { phone: nullField, email: nullField, messenger: nullField }, certifications: nullField }
    expect(computeTrust(empty)).toBe(0)
  })

  it('gives 20 per confidence-2 trust field', () => {
    // name(20) + website(20) + email(10, confidence=1) = 50
    expect(computeTrust(base)).toBe(50)
  })

  it('caps at 100', () => {
    const rich: Supplier = {
      ...base,
      contacts: { phone: f2('+7 495 000-00-00'), email: f2('a@b.com'), messenger: nullField },
      certifications: { value: ['ЕАС'], sourceUrl: 'https://test.ru', confidence: 2 },
    }
    // name(20)+website(20)+phone(20)+email(20)+certs(20) = 100
    expect(computeTrust(rich)).toBe(100)
  })
})
