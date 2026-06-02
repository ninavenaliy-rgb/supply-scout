import { z } from 'zod'

export const FieldSchema = <T extends z.ZodTypeAny>(valueSchema: T) =>
  z.object({
    value: valueSchema.nullable(),
    sourceUrl: z.string().nullable(),
    confidence: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  })

export type Field<T> = {
  value: T | null
  sourceUrl: string | null
  confidence: 0 | 1 | 2
}

export const SupplierSchema = z.object({
  id: z.string(),
  name: FieldSchema(z.string()),
  category: FieldSchema(z.string()),
  region: FieldSchema(z.string()),
  website: FieldSchema(z.string()),
  contacts: z.object({
    phone: FieldSchema(z.string()),
    email: FieldSchema(z.string()),
    messenger: FieldSchema(z.string()),
  }),
  moq: FieldSchema(z.string()),
  price: FieldSchema(z.string()),
  certifications: FieldSchema(z.array(z.string())),
  delivery: FieldSchema(z.string()),
  notes: FieldSchema(z.string()),
  completeness: z.number().min(0).max(100),
  trust: z.number().min(0).max(100),
  recommendation: z.string().nullable(),
  sources: z.array(z.object({ url: z.string(), title: z.string() })),
})

export type Supplier = z.infer<typeof SupplierSchema>

export type AgentEvent =
  | { type: 'status'; message: string }
  | { type: 'supplier'; supplier: Supplier }
  | { type: 'recommendation'; text: string }
  | { type: 'letter'; text: string }
  | { type: 'cost'; tokens: number; estimatedUsd: number }
  | { type: 'done' }
  | { type: 'error'; message: string }

const COMPLETENESS_FIELDS: Array<(s: Supplier) => Field<unknown>> = [
  s => s.name,
  s => s.category,
  s => s.region,
  s => s.website,
  s => s.contacts.phone,
  s => s.contacts.email,
  s => s.moq,
  s => s.price,
  s => s.certifications,
  s => s.delivery,
]

export function computeCompleteness(supplier: Supplier): number {
  const filled = COMPLETENESS_FIELDS.filter(fn => {
    const f = fn(supplier)
    return f.value !== null && f.value !== undefined
  }).length
  return Math.round((filled / COMPLETENESS_FIELDS.length) * 100)
}

const TRUST_FIELDS: Array<(s: Supplier) => Field<unknown>> = [
  s => s.name,
  s => s.website,
  s => s.contacts.phone,
  s => s.contacts.email,
  s => s.certifications,
]

export function computeTrust(supplier: Supplier): number {
  let score = 0
  for (const fn of TRUST_FIELDS) {
    const f = fn(supplier)
    if (f.value !== null) {
      score += f.confidence === 2 ? 20 : f.confidence === 1 ? 10 : 0
    }
  }
  return Math.min(100, score)
}
