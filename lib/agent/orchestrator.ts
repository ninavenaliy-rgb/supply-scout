import { generateText, Output } from 'ai'
import { z } from 'zod'
import { v4 as uuidv4 } from 'uuid'
import type { Supplier, AgentEvent, Field } from '../types'
import { computeCompleteness, computeTrust } from '../types'
import type { SourceDoc } from '../providers/search'
import { createSearchProvider } from '../providers/factory'
import { cacheGet, cacheSet } from '../cache'

// AI Gateway model strings — routes automatically via Vercel AI Gateway
const SONNET = 'anthropic/claude-sonnet-4.6'
const HAIKU = 'anthropic/claude-haiku-4.5'

type Emit = (event: AgentEvent) => void

async function understand(query: string) {
  const { output } = await generateText({
    model: SONNET,
    output: Output.object({
      schema: z.object({
        category: z.string().describe('Категория товара/услуги'),
        region: z.string().describe('Регион поиска (город/регион РФ или "вся Россия")'),
        requirements: z.array(z.string()).describe('Список требований'),
      }),
    }),
    prompt: `Проанализируй запрос на поиск поставщика и извлеки структурированные данные.
Запрос: "${query}"
Отвечай на русском языке.`,
  })
  return output
}

async function expand(category: string, region: string, requirements: string[]): Promise<string[]> {
  const { output } = await generateText({
    model: HAIKU,
    output: Output.object({
      schema: z.object({
        queries: z.array(z.string()).min(4).max(6),
      }),
    }),
    prompt: `Создай 4-6 поисковых запросов для поиска поставщиков в России.
Категория: ${category}
Регион: ${region}
Требования: ${requirements.join(', ')}

Запросы на русском языке. Разнообразь: оптовые, производители, дистрибьюторы.`,
  })
  return output.queries
}

async function searchDocs(queries: string[], emit: Emit): Promise<SourceDoc[]> {
  const { provider, isMock } = createSearchProvider()
  if (isMock) {
    emit({ type: 'status', message: '⚠️ Демо-режим: используются тестовые данные' })
  }

  const allDocs: SourceDoc[] = []
  const seen = new Set<string>()

  await Promise.all(
    queries.map(async (q) => {
      const cacheKey = `search:${q}`
      const cached = await cacheGet<SourceDoc[]>(cacheKey)
      if (cached) {
        emit({ type: 'status', message: `💾 Кэш: ${q.slice(0, 50)}` })
        for (const doc of cached) {
          if (!seen.has(doc.url)) { seen.add(doc.url); allDocs.push(doc) }
        }
        return
      }

      emit({ type: 'status', message: `🔍 Ищу: ${q.slice(0, 50)}` })
      try {
        const docs = await provider.search(q)
        await cacheSet(cacheKey, docs)
        for (const doc of docs) {
          if (!seen.has(doc.url)) { seen.add(doc.url); allDocs.push(doc) }
        }
      } catch (err) {
        emit({ type: 'status', message: `⚠️ Ошибка поиска: ${String(err).slice(0, 80)}` })
      }
    })
  )

  emit({ type: 'status', message: `📄 Источников найдено: ${allDocs.length}` })
  return allDocs
}

const FieldZ = z.object({
  value: z.string().nullable(),
  sourceUrl: z.string().nullable(),
  confidence: z.union([z.literal(0), z.literal(1), z.literal(2)]),
})

const CertFieldZ = z.object({
  value: z.array(z.string()).nullable(),
  sourceUrl: z.string().nullable(),
  confidence: z.union([z.literal(0), z.literal(1), z.literal(2)]),
})

const ExtractionSchema = z.object({
  name: FieldZ,
  category: FieldZ,
  region: FieldZ,
  phone: FieldZ,
  email: FieldZ,
  messenger: FieldZ,
  moq: FieldZ,
  price: FieldZ,
  certifications: CertFieldZ,
  delivery: FieldZ,
  notes: FieldZ,
})

async function extractFromDoc(doc: SourceDoc, emit: Emit): Promise<Supplier | null> {
  emit({ type: 'status', message: `🔬 Извлекаю: ${doc.title.slice(0, 60)}` })
  try {
    const { output } = await generateText({
      model: HAIKU,
      output: Output.object({ schema: ExtractionSchema }),
      prompt: `Извлеки данные о поставщике строго из переданного текста страницы. Для каждого поля верни { value, sourceUrl, confidence }. Ставь value: null, если факт не присутствует явно или косвенно — ничего не додумывай. confidence: 2 — факт прямо на странице, 1 — выводится косвенно, 0 — нет данных. sourceUrl всегда равен URL переданной страницы. Отвечай только JSON по схеме.

URL: ${doc.url}
Заголовок: ${doc.title}

Текст:
${doc.text.slice(0, 4000)}`,
    })

    const supplier: Supplier = {
      id: uuidv4(),
      name: output.name,
      category: output.category,
      region: output.region,
      website: { value: doc.url, sourceUrl: doc.url, confidence: 2 },
      contacts: {
        phone: output.phone,
        email: output.email,
        messenger: output.messenger,
      },
      moq: output.moq,
      price: output.price,
      certifications: output.certifications,
      delivery: output.delivery,
      notes: output.notes,
      completeness: 0,
      trust: 0,
      recommendation: null,
      sources: [{ url: doc.url, title: doc.title }],
    }

    return supplier
  } catch (err) {
    emit({ type: 'status', message: `⚠️ Ошибка извлечения: ${String(err).slice(0, 60)}` })
    return null
  }
}

function mergeField<T>(a: Field<T>, b: Field<T>): Field<T> {
  return a.confidence >= b.confidence ? a : b
}

function mergeSuppliers(a: Supplier, b: Supplier): Supplier {
  return {
    ...a,
    name: mergeField(a.name, b.name),
    category: mergeField(a.category, b.category),
    region: mergeField(a.region, b.region),
    website: mergeField(a.website, b.website),
    contacts: {
      phone: mergeField(a.contacts.phone, b.contacts.phone),
      email: mergeField(a.contacts.email, b.contacts.email),
      messenger: mergeField(a.contacts.messenger, b.contacts.messenger),
    },
    moq: mergeField(a.moq, b.moq),
    price: mergeField(a.price, b.price),
    certifications: mergeField(a.certifications, b.certifications),
    delivery: mergeField(a.delivery, b.delivery),
    notes: mergeField(a.notes, b.notes),
    sources: [
      ...a.sources,
      ...b.sources.filter((s) => !a.sources.some((as) => as.url === s.url)),
    ],
  }
}

function dedupe(suppliers: Supplier[]): Supplier[] {
  const seen = new Map<string, Supplier>()
  for (const s of suppliers) {
    if (!s.name.value) continue
    const key = s.name.value.toLowerCase().replace(/\s+/g, ' ').trim()
    const existing = seen.get(key)
    seen.set(key, existing ? mergeSuppliers(existing, s) : s)
  }
  return Array.from(seen.values())
}

function scoreSuppliers(suppliers: Supplier[]): Supplier[] {
  return suppliers
    .map((s) => ({
      ...s,
      completeness: computeCompleteness(s),
      trust: computeTrust(s),
    }))
    .sort((a, b) => b.completeness + b.trust - (a.completeness + a.trust))
}

async function buildRecommendation(
  suppliers: Supplier[],
  query: string,
  emit: Emit
): Promise<{ recommendation: string; suppliersWithRecs: Supplier[] }> {
  emit({ type: 'status', message: '🤖 Формирую рекомендацию...' })

  const top = suppliers.slice(0, 5).map((s) => ({
    name: s.name.value,
    region: s.region.value,
    moq: s.moq.value,
    price: s.price.value,
    certifications: s.certifications.value,
    completeness: s.completeness,
    trust: s.trust,
  }))

  const { text } = await generateText({
    model: SONNET,
    prompt: `Ты — эксперт по закупкам в пищевой промышленности России.

Запрос: "${query}"

Найденные поставщики (топ-5):
${JSON.stringify(top, null, 2)}

Дай рекомендацию: к кому обратиться первым и почему (3-5 предложений, на русском).
Учти сертификаты, МОЗ, регион, полноту данных.`,
  })

  const suppliersWithRecs = suppliers.map((s, i) => ({
    ...s,
    recommendation: i === 0 ? '⭐ Рекомендуем обратиться первым' : null,
  }))

  return { recommendation: text, suppliersWithRecs }
}

export async function runAgent(query: string, emit: Emit): Promise<void> {
  emit({ type: 'status', message: '🧠 Анализирую запрос...' })

  try {
    const { category, region, requirements } = await understand(query)
    emit({ type: 'status', message: `📋 Категория: ${category} · Регион: ${region}` })

    emit({ type: 'status', message: '🔄 Генерирую поисковые запросы...' })
    const queries = await expand(category, region, requirements)
    emit({ type: 'status', message: `📝 ${queries.length} запросов сформировано` })

    const docs = await searchDocs(queries, emit)

    if (docs.length === 0) {
      emit({ type: 'error', message: 'Источники не найдены. Попробуйте переформулировать запрос.' })
      return
    }

    emit({ type: 'status', message: `🔬 Извлекаю данные из ${Math.min(docs.length, 6)} источников...` })
    const extracted = await Promise.all(docs.slice(0, 6).map((doc) => extractFromDoc(doc, emit)))
    const valid = extracted.filter((s): s is Supplier => s !== null && s.name.value !== null)

    if (valid.length === 0) {
      emit({ type: 'error', message: 'Не удалось извлечь данные о поставщиках.' })
      return
    }

    emit({ type: 'status', message: '🔗 Дедупликация и объединение...' })
    const deduped = dedupe(valid)
    const scored = scoreSuppliers(deduped)

    const { recommendation, suppliersWithRecs } = await buildRecommendation(scored, query, emit)

    for (const supplier of suppliersWithRecs) {
      emit({ type: 'supplier', supplier })
    }

    emit({ type: 'recommendation', text: recommendation })
    emit({
      type: 'status',
      message: `✅ Готово — найдено ${suppliersWithRecs.length} поставщик${suppliersWithRecs.length === 1 ? '' : 'а'}`,
    })
    emit({ type: 'done' })
  } catch (err) {
    emit({ type: 'error', message: `Ошибка агента: ${String(err)}` })
  }
}

export async function generateLetter(supplier: Supplier, query: string): Promise<string> {
  const { text } = await generateText({
    model: SONNET,
    prompt: `Напиши деловое письмо-запрос поставщику на русском языке.

Поставщик: ${supplier.name.value ?? 'компания'}
Сайт: ${supplier.website.value ?? ''}
Email/телефон: ${supplier.contacts.email.value ?? supplier.contacts.phone.value ?? 'не указан'}

Запрос покупателя: "${query}"

Письмо должно:
- Быть профессиональным и вежливым
- Представить компанию ([Название вашей компании])
- Запросить КП с ценами, МОЗ, условиями доставки и сертификатами
- Упомянуть конкретную категорию товара из запроса
- 150-200 слов`,
  })
  return text
}
