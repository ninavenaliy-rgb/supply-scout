import { NextRequest } from 'next/server'
import { z } from 'zod'
import { generateText } from 'ai'
import { openai } from '@ai-sdk/openai'
import { SupplierSchema } from '@/lib/types'

export const runtime = 'nodejs'
export const maxDuration = 30

const Schema = z.object({
  supplier: SupplierSchema,
  query: z.string().min(1).max(500),
})

export async function POST(req: NextRequest) {
  let body: unknown
  try { body = await req.json() } catch { return Response.json({ error: 'Invalid JSON' }, { status: 400 }) }

  const parsed = Schema.safeParse(body)
  if (!parsed.success) return Response.json({ error: 'Invalid request' }, { status: 400 })

  const { supplier, query } = parsed.data

  try {
    const { text } = await generateText({
      model: openai('gpt-4o'),
      prompt: `Ты — опытный байер в пищевой промышленности России. Дай конкретные тактические советы по переговорам с поставщиком.

Поставщик: ${supplier.name.value ?? 'неизвестно'}
Регион: ${supplier.region.value ?? 'не указан'}
МОЗ: ${supplier.moq.value ?? 'не указан'}
Цена: ${supplier.price.value ?? 'не указана'}
Сертификаты: ${supplier.certifications.value?.join(', ') ?? 'не указаны'}
Наличие контактов: ${supplier.contacts.phone.value || supplier.contacts.email.value ? 'есть' : 'нет'}
Полнота данных: ${supplier.completeness}%

Запрос покупателя: "${query}"

Дай 4-5 конкретных тактических советов:
1. Как начать переговоры с этим поставщиком
2. На чём делать акцент (цена, объём, сроки)
3. Как снизить МОЗ если он высокий
4. Какие слабые места поставщика можно использовать
5. Красные флаги — на что обратить внимание

Формат: пронумерованный список, конкретно, без воды, на русском.`,
    })
    return Response.json({ tactics: text })
  } catch (err) {
    console.error('[/api/negotiate]', err)
    return Response.json({ error: 'Failed to generate tactics' }, { status: 500 })
  }
}
