import { generateText, Output } from 'ai'
import { openai } from '@ai-sdk/openai'
import { z } from 'zod'
import { v4 as uuidv4 } from 'uuid'
import type { Supplier, AgentEvent, Field } from '../types'
import { computeCompleteness, computeTrust } from '../types'
import type { SourceDoc } from '../providers/search'
import { createSearchProvider } from '../providers/factory'
import { ExaProvider } from '../providers/exa'
import { FirecrawlProvider } from '../providers/firecrawl'
import { search2Gis } from '../providers/2gis'
import { cacheGet, cacheSet } from '../cache'
import { estimateCost } from '../cost'

const SONNET = openai('gpt-4o')
const HAIKU = openai('gpt-4o-mini')

type Emit = (event: AgentEvent) => void

// Track cumulative token usage across the pipeline
class CostAccumulator {
  inputTokens = 0
  outputTokens = 0
  usd = 0

  add(input: number, output: number, model: 'sonnet' | 'haiku') {
    this.inputTokens += input
    this.outputTokens += output
    this.usd += estimateCost(input, output, model)
  }
}

const CITY_ALIASES: Record<string, string> = {
  'екб': 'Екатеринбург', 'мск': 'Москва', 'спб': 'Санкт-Петербург',
  'нн': 'Нижний Новгород', 'нск': 'Новосибирск', 'крд': 'Краснодар',
  'рнд': 'Ростов-на-Дону', 'кзн': 'Казань', 'смр': 'Самара',
  'чел': 'Челябинск', 'омск': 'Омск', 'пермь': 'Пермь',
  'волг': 'Волгоград', 'тюм': 'Тюмень', 'хбр': 'Хабаровск',
  'влд': 'Владивосток', 'крс': 'Красноярск', 'ирк': 'Иркутск',
}

function expandCityAliases(query: string): string {
  return query.split(' ').map(word => CITY_ALIASES[word.toLowerCase()] ?? word).join(' ')
}

function buildQueries(query: string): string[] {
  const q = expandCityAliases(query)
  return [
    `${q} поставщик оптом`,
    `${q} производитель оптовая продажа`,
    `${q} прайс-лист цены оптом купить`,
    `${q} поставщик контакты телефон email`,
    `${q} завод фабрика производство оптом`,
    `${q} дистрибьютор дилер купить оптом`,
  ]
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
  relevant: z.boolean().describe('true — страница о поставщике/производителе нужного товара или услуги из запроса. false — другой товар, нерелевантный сайт, статья, маркетплейс без конкретного поставщика.'),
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

async function extractFromDoc(doc: SourceDoc, query: string, emit: Emit, acc: CostAccumulator): Promise<Supplier | null> {
  emit({ type: 'status', message: `🔬 Извлекаю: ${doc.title.slice(0, 60)}` })
  try {
    let text = doc.text
    const firecrawlKey = process.env.FIRECRAWL_API_KEY
    if (firecrawlKey) {
      try {
        const fc = new FirecrawlProvider(firecrawlKey)
        const deeper = await fc.scrape(doc.url)
        if (deeper.length > text.length) text = deeper
      } catch { /* non-fatal */ }
    }

    const result = await generateText({
      model: HAIKU,
      output: Output.object({ schema: ExtractionSchema }),
      prompt: `Ищем поставщика для запроса: "${query}".

ВАЖНО: Если страница не связана с этим запросом (другой товар, нерелевантный сайт) — верни name.value: null и остальные поля тоже null.

Извлеки данные о поставщике строго из переданного текста. Для каждого поля верни { value, sourceUrl, confidence }. Ставь value: null, если факт не присутствует явно — ничего не додумывай. confidence: 2 — факт прямо на странице, 1 — косвенно, 0 — нет данных. sourceUrl всегда равен URL страницы.

Контакты: ищи телефоны (+7, 8, (495) и т.п.), email (содержат @), мессенджеры (WhatsApp, Telegram).

Цена (поле price): ищи ЛЮБОЕ упоминание стоимости — "от X руб", "X руб/кг", "цена по запросу", диапазоны. Не возвращай null если есть хоть намёк на стоимость.

URL: ${doc.url}
Заголовок: ${doc.title}

Текст:
${text.slice(0, 12000)}`,
    })
    acc.add(result.usage?.inputTokens ?? 0, result.usage?.outputTokens ?? 0, 'haiku')

    const output = result.output
    if (!output.relevant) return null

    // Sanitize: model sometimes returns the string "null" instead of actual null
    const sanitize = (f: { value: string | null; sourceUrl: string | null; confidence: 0|1|2 }) =>
      f.value === 'null' || f.value === '' ? { ...f, value: null, confidence: 0 as const } : f
    const supplier: Supplier = {
      id: uuidv4(),
      name: sanitize(output.name),
      category: sanitize(output.category),
      region: sanitize(output.region),
      website: { value: doc.url, sourceUrl: doc.url, confidence: 2 },
      contacts: {
        phone: sanitize(output.phone),
        email: sanitize(output.email),
        messenger: sanitize(output.messenger),
      },
      moq: sanitize(output.moq),
      price: sanitize(output.price),
      certifications: output.certifications,
      delivery: sanitize(output.delivery),
      notes: sanitize(output.notes),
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

// Поиск прайс-листа/страницы с ценами
async function enrichPrice(supplier: Supplier, emit: Emit): Promise<Supplier> {
  const exaKey = process.env.EXA_API_KEY
  if (!exaKey || !supplier.website.value || supplier.price.value) return supplier

  try {
    const exa = new ExaProvider(exaKey)
    emit({ type: 'status', message: `💰 Ищу цены: ${supplier.name.value ?? supplier.website.value}` })
    const docs = await exa.searchPrices(supplier.name.value ?? '', supplier.website.value)

    for (const doc of docs) {
      const { output } = await generateText({
        model: HAIKU,
        output: Output.object({
          schema: z.object({ price: FieldZ }),
        }),
        prompt: `Найди любое упоминание цены или стоимости в тексте страницы поставщика.
Принимай: "от X руб", "X руб/кг", "X ₽/шт", диапазоны, "цена по запросу", "стоимость уточняйте".
sourceUrl = "${doc.url}". confidence: 2 если цифра явно указана, 1 если только "по запросу".
Верни null только если о ценах вообще ничего нет.

Текст:
${doc.text.slice(0, 4000)}`,
      })

      if (output.price.value) {
        return {
          ...supplier,
          price: mergeField(supplier.price, output.price),
          sources: supplier.sources.some(s => s.url === doc.url)
            ? supplier.sources
            : [...supplier.sources, { url: doc.url, title: doc.title }],
        }
      }
    }
  } catch {
    // non-fatal
  }
  return supplier
}

// Дополнительный поиск страницы контактов поставщика
async function enrichContacts(supplier: Supplier, emit: Emit): Promise<Supplier> {
  const exaKey = process.env.EXA_API_KEY
  if (!exaKey || !supplier.website.value) return supplier
  if (supplier.contacts.phone.value && supplier.contacts.email.value) return supplier

  try {
    const exa = new ExaProvider(exaKey)
    emit({ type: 'status', message: `📞 Ищу контакты: ${supplier.name.value ?? supplier.website.value}` })
    const contactDocs = await exa.searchContacts(
      supplier.name.value ?? '',
      supplier.website.value
    )

    for (const doc of contactDocs) {
      const { output } = await generateText({
        model: HAIKU,
        output: Output.object({
          schema: z.object({
            phone: FieldZ,
            email: FieldZ,
            messenger: FieldZ,
          }),
        }),
        prompt: `Найди контактные данные компании в тексте страницы.
Ищи: телефоны (+7, 8-800, (495) и т.п.), email-адреса (содержат @), мессенджеры (WhatsApp, Telegram, Viber).
Верни null если не найдено. sourceUrl = "${doc.url}". confidence: 2 если явно указано.

Текст:
${doc.text.slice(0, 4000)}`,
      })

      supplier = {
        ...supplier,
        contacts: {
          phone: mergeField(supplier.contacts.phone, output.phone),
          email: mergeField(supplier.contacts.email, output.email),
          messenger: mergeField(supplier.contacts.messenger, output.messenger),
        },
        sources: supplier.sources.some(s => s.url === doc.url)
          ? supplier.sources
          : [...supplier.sources, { url: doc.url, title: doc.title }],
      }

      if (supplier.contacts.phone.value && supplier.contacts.email.value) break
    }
  } catch {
    // enrichment failures are non-fatal
  }

  return supplier
}

function mergeField<T>(a: Field<T>, b: Field<T>): Field<T> {
  // Prefer the field with data over null, then prefer higher confidence
  if (a.value !== null && b.value === null) return a
  if (a.value === null && b.value !== null) return b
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
  emit: Emit,
  acc: CostAccumulator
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

  const result = await generateText({
    model: HAIKU,
    prompt: `Ты — эксперт по закупкам в пищевой промышленности России.

Запрос: "${query}"

Найденные поставщики (топ-5):
${JSON.stringify(top, null, 2)}

Дай рекомендацию: к кому обратиться первым и почему (3-5 предложений, на русском).
Учти сертификаты, МОЗ, регион, полноту данных.`,
  })
  acc.add(result.usage?.inputTokens ?? 0, result.usage?.outputTokens ?? 0, 'haiku')

  const suppliersWithRecs = suppliers.map((s, i) => ({
    ...s,
    recommendation: i === 0 ? '⭐ Рекомендуем обратиться первым' : null,
  }))

  return { recommendation: result.text, suppliersWithRecs }
}

export async function runAgent(query: string, emit: Emit): Promise<void> {
  emit({ type: 'status', message: '🧠 Анализирую запрос...' })
  const acc = new CostAccumulator()

  try {
    const queries = buildQueries(query)
    emit({ type: 'status', message: `🔍 Ищу по ${queries.length} запросам...` })

    // Run Exa + 2GIS in parallel
    const twogisKey = process.env.TWOGIS_API_KEY
    const [docs, twogisSuppliers] = await Promise.all([
      searchDocs(queries, emit),
      twogisKey
        ? search2Gis(expandCityAliases(query), twogisKey).then(ss => {
            if (ss.length) emit({ type: 'status', message: `🗺️ 2ГИС: найдено ${ss.length} компаний` })
            return ss
          })
        : Promise.resolve([] as Supplier[]),
    ])

    // Emit 2GIS suppliers immediately — no LLM needed
    const allValid: Supplier[] = [...twogisSuppliers]
    for (const s of twogisSuppliers) emit({ type: 'supplier', supplier: s })

    if (docs.length === 0 && twogisSuppliers.length === 0) {
      emit({ type: 'error', message: 'Источники не найдены. Попробуйте переформулировать запрос.' })
      return
    }

    // Dedupe by domain before extraction to maximise supplier diversity
    const seenDomains = new Set<string>()
    const uniqueDocs = docs.filter((doc) => {
      try {
        const domain = new URL(doc.url).hostname
        if (seenDomains.has(domain)) return false
        seenDomains.add(domain)
        return true
      } catch { return true }
    }).slice(0, 15)

    if (uniqueDocs.length > 0) {
      emit({ type: 'status', message: `🔬 Извлекаю данные из ${uniqueDocs.length} источников...` })
    }

    // Stream each supplier card as soon as it's ready
    await Promise.all(uniqueDocs.map(async (doc) => {
      const s = await extractFromDoc(doc, query, emit, acc)
      if (!s || !s.name.value) return
      allValid.push(s)
      const scored = { ...s, completeness: computeCompleteness(s), trust: computeTrust(s) }
      emit({ type: 'supplier', supplier: scored })
    }))

    if (allValid.length === 0) {
      emit({ type: 'error', message: 'Не удалось извлечь данные о поставщиках.' })
      return
    }

    const scored = scoreSuppliers(dedupe(allValid))

    // Build recommendation after suppliers are already visible
    const { recommendation } = await buildRecommendation(scored, query, emit, acc)

    emit({ type: 'recommendation', text: recommendation })
    emit({ type: 'cost', tokens: acc.inputTokens + acc.outputTokens, estimatedUsd: acc.usd })
    emit({
      type: 'status',
      message: `✅ Готово — найдено ${scored.length} поставщик${scored.length === 1 ? '' : 'а'} · ~$${acc.usd.toFixed(4)}`,
    })
    emit({ type: 'done' })
  } catch (err) {
    console.error('[runAgent]', err)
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
