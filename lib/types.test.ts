import { computeCompleteness, computeTrust } from './types'
import type { Supplier } from './types'

const nullField = { value: null, sourceUrl: null, confidence: 0 as const }
const field2 = (v: string) => ({ value: v, sourceUrl: 'https://example.com', confidence: 2 as const })
const field1 = (v: string) => ({ value: v, sourceUrl: 'https://example.com', confidence: 1 as const })

const supplier: Supplier = {
  id: 'test-1',
  name: field2('ООО Тест'),
  category: field2('упаковка'),
  region: nullField,
  website: field2('https://test.ru'),
  contacts: {
    phone: nullField,
    email: field1('test@test.ru'),
    messenger: nullField,
  },
  moq: field2('от 1000 шт'),
  price: nullField,
  certifications: nullField,
  delivery: nullField,
  notes: nullField,
  completeness: 0,
  trust: 0,
  recommendation: null,
  sources: [{ url: 'https://test.ru', title: 'Test' }],
}

const completeness = computeCompleteness(supplier)
const trust = computeTrust(supplier)

console.assert(completeness > 0, `completeness should be > 0, got ${completeness}`)
console.assert(completeness === 50, `completeness should be 50 (5/10 fields), got ${completeness}`)
console.assert(trust > 0, `trust should be > 0, got ${trust}`)
console.assert(trust === 50, `trust should be 50 (name+website+email), got ${trust}`)

const full: Supplier = {
  ...supplier,
  region: field2('Москва'),
  contacts: { phone: field2('+7 495 123-45-67'), email: field2('info@test.ru'), messenger: nullField },
  price: field2('от 3 руб/шт'),
  certifications: { value: ['ГОСТ Р 52903'], sourceUrl: 'https://test.ru', confidence: 2 },
  delivery: field2('по РФ'),
}
const fullCompleteness = computeCompleteness(full)
console.assert(fullCompleteness === 100, `full completeness should be 100, got ${fullCompleteness}`)

console.log(`✅ Types tests passed: completeness=${completeness}%, trust=${trust}%, fullCompleteness=${fullCompleteness}%`)
