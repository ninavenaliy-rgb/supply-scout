# Supply Scout — Полный разбор кода строка за строкой

---

# ФАЙЛ 1: `lib/types.ts` — Типы данных

Это фундамент всего проекта. Здесь определены все структуры данных.

---

```typescript
import { z } from 'zod'
```
**Почему Zod?**
TypeScript проверяет типы только при компиляции. Когда приходит JSON от пользователя или от LLM — это `unknown` тип в runtime. Zod валидирует данные прямо во время выполнения программы и генерирует понятные ошибки. Без Zod мы бы доверяли что LLM вернул правильную структуру — это опасно.

---

```typescript
export type Field<T> = {
  value: T | null
  sourceUrl: string | null
  confidence: 0 | 1 | 2
}
```
**Почему такая сложная обёртка для каждого поля?**
Это ключевое архитектурное решение. Каждое поле поставщика — не просто строка, а объект с тремя составляющими:
- `value` — само значение (или null если не найдено)
- `sourceUrl` — ссылка на страницу откуда взяли данные (пользователь может проверить)
- `confidence` — насколько мы уверены: 2=явно написано на странице, 1=выведено косвенно, 0=нет данных

Без этого мы не знаем насколько достоверен телефон и не можем посчитать trust score.

---

```typescript
export const SupplierSchema = z.object({
  id: z.string(),
  name: FieldSchema(z.string()),
  ...
  completeness: z.number().min(0).max(100),
  trust: z.number().min(0).max(100),
  recommendation: z.string().nullable(),
  sources: z.array(z.object({ url: z.string(), title: z.string() })),
})

export type Supplier = z.infer<typeof SupplierSchema>
```
**Почему `z.infer`?**
Мы определяем схему один раз в Zod, и TypeScript тип генерируется автоматически из неё. Это исключает рассинхронизацию — нельзя добавить поле в схему и забыть добавить в тип, и наоборот.

---

```typescript
export type AgentEvent =
  | { type: 'status'; message: string }
  | { type: 'supplier'; supplier: Supplier }
  | { type: 'recommendation'; text: string }
  | { type: 'cost'; tokens: number; estimatedUsd: number }
  | { type: 'done' }
  | { type: 'error'; message: string }
```
**Почему union type?**
Это discriminated union — TypeScript знает что если `type === 'supplier'` то обязательно есть поле `supplier`. Это позволяет писать `switch(event.type)` без проверок и кастов. Каждое событие стрима типизировано.

---

```typescript
const COMPLETENESS_FIELDS: Array<(s: Supplier) => Field<unknown>> = [
  s => s.name, s => s.category, s => s.region, s => s.website,
  s => s.contacts.phone, s => s.contacts.email,
  s => s.moq, s => s.price, s => s.certifications, s => s.delivery,
]

export function computeCompleteness(supplier: Supplier): number {
  const filled = COMPLETENESS_FIELDS.filter(fn => {
    const f = fn(supplier)
    return f.value !== null && f.value !== undefined
  }).length
  return Math.round((filled / COMPLETENESS_FIELDS.length) * 100)
}
```
**Как работает?**
Берём 10 ключевых полей, считаем сколько из них не null, делим на 10 и умножаем на 100. Если заполнено 7 полей — completeness = 70%.

`Array<(s: Supplier) => Field<unknown>>` — массив функций-геттеров. Это удобно: чтобы добавить новое поле в скоринг — просто добавляем `s => s.newField` в массив.

---

```typescript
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
```
**Как работает trust score?**
5 полей (name, website, phone, email, certifications). Каждое может дать максимум 20 очков (если confidence=2). Итого максимум 100.
- confidence=2 (явно на странице) → 20 очков
- confidence=1 (выведено косвенно) → 10 очков
- confidence=0 (нет данных) → 0 очков

`Math.min(100, score)` — защита от переполнения если добавить поля.

---
---

# ФАЙЛ 2: `lib/agent/orchestrator.ts` — Главный мозг

Весь алгоритм поиска — здесь. 450 строк, 8 функций.

---

```typescript
import { generateText, Output } from 'ai'
import { openai } from '@ai-sdk/openai'
```
**Почему AI SDK а не напрямую OpenAI SDK?**
AI SDK (от Vercel) — абстракция над разными провайдерами. Если захотим переключиться с OpenAI на Anthropic — меняем одну строку импорта, остальной код не трогаем. Также AI SDK поддерживает `Output.object()` — структурированный вывод через JSON Schema, без разбора текста вручную.

---

```typescript
const SONNET = openai('gpt-4o')
const HAIKU = openai('gpt-4o-mini')
```
**Почему два разных варианта одной переменной?**
Названия SONNET/HAIKU заимствованы из именования моделей Claude (Anthropic). Это просто соглашение о названиях внутри команды:
- SONNET (GPT-4o) — более умная и дорогая модель, используем для задач где нужно качество
- HAIKU (GPT-4o-mini) — быстрее в 2-3 раза и дешевле в 10-15 раз, для рутинных задач

---

```typescript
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
```
**Зачем считать стоимость?**
Каждый поиск делает 15-20 LLM вызовов. Без подсчёта мы не знаем сколько стоит один поиск пользователя. С CostAccumulator показываем пользователю `~$0.0082` в конце поиска. Это важно для понимания unit economics продукта.

---

```typescript
const CITY_ALIASES: Record<string, string> = {
  'екб': 'Екатеринбург', 'мск': 'Москва', 'спб': 'Санкт-Петербург', ...
}

function expandCityAliases(query: string): string {
  return query.split(' ').map(word => CITY_ALIASES[word.toLowerCase()] ?? word).join(' ')
}
```
**Почему не LLM для расшифровки сокращений?**
Раньше был LLM вызов для этого — занимал 2-3 секунды. Словарь работает за 0 миллисекунд. Охватывает 95% случаев. Если нужно добавить новый город — одна строка в словаре.

`word.toLowerCase()` — приводим к нижнему регистру перед поиском, иначе "ЕКБ" и "екб" не совпадут.
`?? word` — оператор nullish coalescing: если слово не в словаре, оставляем как есть.

---

```typescript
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
```
**Зачем 6 разных запросов?**
Один запрос "семечки екб" даст одни и те же топ-10 сайтов. Разные формулировки находят разные источники:
- "поставщик оптом" — оптовые базы
- "прайс-лист" — находит страницы с реальными ценами
- "контакты телефон" — находит страницы с контактами
- "завод фабрика" — производители, не перекупщики
- "дистрибьютор дилер" — официальные представители

Итого до 60 уникальных страниц для анализа.

---

```typescript
async function searchDocs(queries: string[], emit: Emit): Promise<SourceDoc[]> {
  const allDocs: SourceDoc[] = []
  const seen = new Set<string>()

  await Promise.all(
    queries.map(async (q) => {
      const cacheKey = `search:${q}`
      const cached = await cacheGet<SourceDoc[]>(cacheKey)
      if (cached) {
        // используем кэш
        return
      }
      const docs = await provider.search(q)
      await cacheSet(cacheKey, docs)
      for (const doc of docs) {
        if (!seen.has(doc.url)) { seen.add(doc.url); allDocs.push(doc) }
      }
    })
  )
}
```
**Почему `Promise.all` а не цикл `for`?**
С `for` запросы идут последовательно: 6 запросов × 2 сек = 12 секунд.
С `Promise.all` все 6 запросов идут одновременно: итого ~2 секунды (время самого медленного).

**Почему `Set<string>` для `seen`?**
Exa может вернуть одинаковый URL из разных запросов. `Set` за O(1) проверяет уникальность. Без этого один и тот же сайт обрабатывался бы несколько раз.

**Почему кэш на уровне поисковых запросов?**
Если два пользователя ищут "семечки екб" — второй получает результаты мгновенно из кэша, не тратя кредиты Exa API. TTL = 1 час, результаты поиска не меняются так часто.

---

```typescript
const ExtractionSchema = z.object({
  relevant: z.boolean().describe('true — страница о поставщике/производителе нужного товара...'),
  name: FieldZ,
  category: FieldZ,
  ...
})
```
**Почему `relevant` как отдельное булево поле?**
Ранее просили модель вернуть `name: null` если страница нерелевантна. Проблема: модель могла найти компанию на странице о сувенирах и всё равно извлечь её данные.

Бинарная классификация (да/нет) значительно надёжнее для LLM чем "верни null в нужном поле вложенного объекта". Модели легче ответить на простой вопрос.

**Зачем `.describe(...)` у поля?**
AI SDK передаёт описания полей в JSON Schema которую получает модель. Это часть промпта — чем точнее описание, тем точнее ответ модели.

---

```typescript
async function extractFromDoc(doc: SourceDoc, query: string, emit: Emit, acc: CostAccumulator) {
  let text = doc.text
  const firecrawlKey = process.env.FIRECRAWL_API_KEY
  if (firecrawlKey) {
    try {
      const fc = new FirecrawlProvider(firecrawlKey)
      const deeper = await fc.scrape(doc.url)
      if (deeper.length > text.length) text = deeper
    } catch { /* non-fatal */ }
  }
```
**Почему Firecrawl для каждой страницы?**
Exa индексирует текстовое содержимое страниц, но многие сайты рендерят контент через JavaScript — телефоны в footer, попапы, кнопки "Позвонить". Exa эти данные не видит.

Firecrawl запускает headless браузер (как Chrome), дожидается полного рендера, и возвращает весь текст включая JS-контент.

`if (deeper.length > text.length)` — берём Firecrawl только если он вернул больше текста. Если страница не открылась или вернула ошибку, используем то что дал Exa.

`try/catch { }` без обработки — ошибка Firecrawl не должна останавливать весь поиск.

---

```typescript
  const result = await generateText({
    model: HAIKU,
    output: Output.object({ schema: ExtractionSchema }),
    prompt: `Ищем поставщика для запроса: "${query}"...
Текст:
${text.slice(0, 12000)}`,
  })
```
**Почему 12000 символов а не весь текст?**
Модели имеют контекстное окно (лимит токенов). GPT-4o-mini поддерживает 128K токенов, но чем длиннее промпт — тем дороже и медленнее. 12000 символов ≈ 3000 токенов — достаточно для любой страницы поставщика.

**Почему `Output.object({ schema })`?**
Без этого модель вернёт свободный текст и нам надо его разбирать. С `Output.object` AI SDK и OpenAI используют function calling — модель гарантированно вернёт JSON строго по схеме Zod. Никаких regex, никакого парсинга.

---

```typescript
  const output = result.output
  if (!output.relevant) return null

  const sanitize = (f: { value: string | null; ... }) =>
    f.value === 'null' || f.value === '' ? { ...f, value: null, confidence: 0 as const } : f
```
**Что делает `sanitize`?**
Иногда LLM возвращает строку `"null"` вместо реального JSON null. Это известный баг языковых моделей — они "видят" слово null в тексте страницы и вставляют его как строку.

`sanitize` защищает от этого: если value — строка "null" или пустая строка, заменяем на настоящий null и обнуляем confidence.

---

```typescript
  const supplier: Supplier = {
    id: uuidv4(),
    ...
    website: { value: doc.url, sourceUrl: doc.url, confidence: 2 },
```
**Почему website всегда confidence: 2?**
URL страницы мы знаем точно — он пришёл от Exa. Это не выводится из текста, это факт. Поэтому confidence максимальный.

`uuidv4()` — уникальный ID для каждого поставщика. Нужен React для `key` в списке и для shortlist функциональности.

---

```typescript
function mergeField<T>(a: Field<T>, b: Field<T>): Field<T> {
  if (a.value !== null && b.value === null) return a
  if (a.value === null && b.value !== null) return b
  return a.confidence >= b.confidence ? a : b
}
```
**Зачем функция слияния полей?**
Один поставщик может быть найден в нескольких источниках. У одного источника есть телефон, у другого — email. `mergeField` выбирает лучшее из двух:
1. Если одно поле заполнено, а другое нет — берём заполненное
2. Если оба заполнены — берём с большим confidence

---

```typescript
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
```
**Почему дедупликация по имени а не по URL?**
Один поставщик "ООО Агропром" может быть найден через несколько разных URL (главная, каталог, страница контактов). Дедупликация по URL оставила бы дубли.

Дедупликация по нормализованному имени (`toLowerCase`, убираем лишние пробелы) объединяет их в одну карточку, выбирая лучшие данные из всех источников через `mergeSuppliers`.

---

```typescript
function scoreSuppliers(suppliers: Supplier[]): Supplier[] {
  return suppliers
    .map((s) => ({
      ...s,
      completeness: computeCompleteness(s),
      trust: computeTrust(s),
    }))
    .sort((a, b) => b.completeness + b.trust - (a.completeness + a.trust))
}
```
**Как сортируются поставщики?**
Сумма completeness + trust определяет ранг. Максимум = 200 (100+100). Поставщик с заполненными контактами, ценой и сертификатами будет выше того у кого только название.

`.sort((a, b) => b - a)` — сортировка по убыванию (лучшие первые).

---

```typescript
export async function runAgent(query: string, emit: Emit): Promise<void> {
  const [docs, twogisSuppliers] = await Promise.all([
    searchDocs(queries, emit),
    twogisKey ? search2Gis(...) : Promise.resolve([]),
  ])

  // Emit 2GIS suppliers immediately
  for (const s of twogisSuppliers) emit({ type: 'supplier', supplier: s })
```
**Почему 2ГИС идёт параллельно с Exa?**
Оба источника независимы — нет смысла ждать один чтобы начать другой. Запуская параллельно, экономим время.

2ГИС карточки emit`ятся сразу без LLM — данные уже структурированы (имя, телефон, адрес прямо из API). Пользователь видит первые результаты ещё пока Exa только ищет.

---

```typescript
  const seenDomains = new Set<string>()
  const uniqueDocs = docs.filter((doc) => {
    const domain = new URL(doc.url).hostname
    if (seenDomains.has(domain)) return false
    seenDomains.add(domain)
    return true
  }).slice(0, 15)
```
**Почему дедупликация по домену до извлечения?**
Exa может вернуть 5 страниц с одного сайта: `/`, `/about`, `/catalog`, `/prices`, `/contacts`. Это всё один поставщик, но занимает 5 слотов из 15. Берём только одну страницу с домена — получаем больше разных компаний.

`new URL(doc.url).hostname` — парсит URL и берёт только домен: `https://agroprom.ru/catalog` → `agroprom.ru`.

---

```typescript
  await Promise.all(uniqueDocs.map(async (doc) => {
    const s = await extractFromDoc(doc, query, emit, acc)
    if (!s || !s.name.value) return
    allValid.push(s)
    const scored = { ...s, completeness: computeCompleteness(s), trust: computeTrust(s) }
    emit({ type: 'supplier', supplier: scored })
  }))
```
**Почему emit внутри Promise.all?**
Это стриминг карточек. Вместо того чтобы ждать пока все 15 документов обработаются — каждая карточка emit`ится как только готова. Пользователь видит первый результат через ~7 сек, а не ждёт все 20 сек.

`{ ...s, completeness, trust }` — spread оператор создаёт новый объект с добавленными полями. Не мутируем оригинальный объект.

---
---

# ФАЙЛ 3: `app/api/search/route.ts` — HTTP Endpoint

---

```typescript
export const runtime = 'nodejs'
export const maxDuration = 120
```
**Что это?**
Vercel-специфичные экспорты:
- `runtime: 'nodejs'` — запускать как обычный Node.js а не Edge Runtime. Edge быстрее стартует, но не поддерживает все Node.js API (например file system который нужен кэшу).
- `maxDuration: 120` — максимальное время выполнения функции 120 секунд. По умолчанию в Vercel 300 сек, но мы явно ограничиваем чтобы не тратить деньги на зависшие запросы.

---

```typescript
const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown'
```
**Почему такой сложный способ получить IP?**
На Vercel запросы проходят через прокси. Реальный IP клиента приходит в заголовке `x-forwarded-for`, а не в прямом соединении.

Заголовок может содержать несколько IP через запятую: `"1.2.3.4, 5.6.7.8"` — это цепочка прокси. Берём первый — это IP клиента.

`?.` — optional chaining: если заголовка нет, не падаем с ошибкой.
`?? 'unknown'` — если всё равно ничего, используем 'unknown'.

---

```typescript
const parsed = SearchRequestSchema.safeParse(body)
if (!parsed.success) {
  return Response.json({ error: 'Запрос должен быть от 2 до 300 символов' }, { status: 400 })
}
```
**Почему `safeParse` а не `parse`?**
`parse` бросает исключение если данные не валидны. `safeParse` возвращает `{ success: false, error }` — можно проверить и вернуть нормальный HTTP ответ вместо 500 ошибки.

---

```typescript
const stream = new ReadableStream({
  async start(controller) {
    let closed = false

    const send = (event: AgentEvent) => {
      if (closed) return
      try {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`))
      } catch {
        closed = true
      }
    }
```
**Как работает ReadableStream?**
`ReadableStream` — это Web API для работы с потоками данных. `controller.enqueue()` добавляет данные в поток. Браузер получает их постепенно через SSE.

`data: ${...}\n\n` — формат SSE. Каждое сообщение начинается с `data: ` и заканчивается двойным переводом строки. Браузер парсит это автоматически.

`encoder.encode()` — переводит строку в Uint8Array (бинарные данные). HTTP работает с байтами.

`closed = true` при ошибке — если клиент отключился (закрыл вкладку), `enqueue` бросает ошибку. Флаг `closed` предотвращает дальнейшие попытки.

---

```typescript
    const heartbeat = setInterval(() => {
      controller.enqueue(encoder.encode(': keepalive\n\n'))
    }, 15_000)
```
**Зачем keepalive каждые 15 секунд?**
Прокси-серверы и CDN закрывают "мёртвые" соединения если через них долго не идут данные. Поиск может занимать 20+ секунд без новых карточек. Строка `: keepalive\n\n` — это SSE комментарий (начинается с `:`), браузер его игнорирует, но соединение остаётся живым.

---

```typescript
    } finally {
      clearInterval(heartbeat)
      closed = true
      controller.close()
    }
```
**Почему `finally`?**
`finally` выполняется всегда — и при успехе, и при ошибке. Это гарантирует что:
1. Интервал heartbeat всегда остановится (иначе утечка памяти)
2. Поток всегда закроется (иначе браузер будет ждать вечно)

---

```typescript
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
```
**Зачем эти заголовки?**
- `text/event-stream` — говорит браузеру что это SSE поток, включает автопарсинг
- `no-cache` — запрещаем кэширование (у каждого запроса уникальные результаты)
- `no-transform` — запрещаем промежуточным прокси изменять тело ответа
- `keep-alive` — держать TCP соединение открытым
- `X-Accel-Buffering: no` — отключаем буферизацию в nginx (иначе данные придут все разом в конце)

---
---

# ФАЙЛ 4: `hooks/useSearch.ts` — Клиентская логика

---

```typescript
'use client'
```
**Почему эта директива?**
В Next.js App Router все компоненты по умолчанию Server Components — рендерятся на сервере. `'use client'` говорит: этот файл выполняется в браузере. Хуки (useState, useEffect) работают только на клиенте.

---

```typescript
const abortRef = useRef<AbortController | null>(null)
```
**Почему `useRef` а не `useState`?**
`useRef` хранит значение без перерендера компонента при изменении. AbortController не нужно отображать в UI — нам просто нужна ссылка на него между рендерами. `useState` вызывал бы лишние рендеры.

---

```typescript
  const search = useCallback(async (query: string) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
```
**Почему `abort()` в начале каждого поиска?**
Пользователь может начать новый поиск пока предыдущий ещё идёт. Без abort старый запрос продолжал бы работать и его результаты смешались бы с новыми.

`AbortController` — Web API для отмены fetch запросов. `abort()` посылает сигнал, fetch бросает `AbortError`.

---

```typescript
    setState({
      ...INITIAL_STATE,
      isLoading: true,
      hasSearched: true,
      activeQuery: q,
    })
```
**Почему spread `INITIAL_STATE`?**
Сбрасываем все предыдущие результаты (поставщиков, рекомендацию, ошибку) перед новым поиском. Не копируем вручную каждое поле — расспредиваем константу с начальными значениями и переопределяем только нужные.

---

```typescript
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          event = JSON.parse(line.slice(6))
          setState(s => applyEvent(s, event))
        }
      }
```
**Как работает чтение SSE стрима?**
`getReader()` — читаем тело ответа как поток байт.
`decoder.decode(value, { stream: true })` — переводим байты в строку. `{ stream: true }` важен: если многобайтовый символ (кириллица) пришёл разорванным между чанками — decoder правильно соберёт его.

`buffer` — накапливаем данные. Сервер может прислать несколько строк в одном чанке или одну строку в нескольких чанках.

`buffer.split('\n')` → `lines.pop()` — последняя строка может быть неполной (ещё не пришёл `\n`). Отрезаем её обратно в буфер, обрабатываем только завершённые строки.

`line.slice(6)` — убираем префикс `data: ` (6 символов), парсим JSON.

---

```typescript
function applyEvent(state: SearchState, event: AgentEvent): SearchState {
  switch (event.type) {
    case 'supplier':
      return { ...state, suppliers: [...state.suppliers, event.supplier] }
```
**Почему pure функция вместо мутации?**
React требует иммутабельности — нельзя мутировать state напрямую. `{ ...state, suppliers: [...state.suppliers, event.supplier] }` создаёт новый объект с новым массивом поставщиков. React видит новую ссылку и перерендеривает.

`applyEvent` — чистая функция (нет side effects, зависит только от аргументов). Это упрощает тестирование и дебаг.

---
---

# ФАЙЛ 5: `lib/rate-limit.ts` — Защита от спама

---

```typescript
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({ url: ..., token: ... })
  : null
```
**Почему conditional создание клиента?**
Паттерн graceful degradation. В development env vars не настроены — используем in-memory. В production с настроенным Upstash — используем Redis.

Короткое замыкание `&&` — если первый env var отсутствует, второй даже не проверяется.

---

```typescript
  if (redis) {
    const key = `rl:${ip}`
    const count = await redis.incr(key)
    if (count === 1) await redis.pexpire(key, WINDOW_MS)
```
**Как работает rate limiting в Redis?**
`INCR` — атомарная операция в Redis: увеличить счётчик на 1 и вернуть новое значение. Атомарность важна при параллельных запросах — нет race condition.

`if (count === 1)` — первый запрос создаёт ключ, сразу ставим TTL `pexpire` (в миллисекундах). Ключ автоматически удалится через 60 секунд — сбросится счётчик.

Почему не ставить `expire` всегда? Если ставить при каждом запросе — окно будет постоянно сдвигаться. Нам нужно фиксированное окно: 5 запросов за 60 секунд от первого.

---
---

# ФАЙЛ 6: `lib/cache.ts` — Кэширование

---

```typescript
const CACHE_DIR = process.env.VERCEL ? '/tmp/.cache' : path.join(process.cwd(), '.cache')
```
**Почему разные директории?**
На Vercel файловая система read-only кроме `/tmp`. Попытка писать в `process.cwd()/.cache` завершится ошибкой Permission Denied. `/tmp` — единственное место куда serverless функция может писать.

Локально пишем в `.cache` в корне проекта (удобнее для дебага).

---

```typescript
function hashKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex')
}
```
**Зачем хэшировать ключ?**
Поисковый запрос используется как имя файла. "семечки Екатеринбург поставщик оптом" — невалидное имя файла (пробелы, кириллица). SHA256 даёт 64-символьный hex-ключ из любой строки.

SHA256 вместо MD5 — у MD5 известны коллизии (два разных значения могут дать одинаковый хэш), SHA256 считается надёжным.

---

```typescript
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const parsed: CacheEntry<T> = JSON.parse(data)
    if (Date.now() - parsed.ts > TTL_MS) return null
    return parsed.value
  } catch {
    return null
  }
}
```
**Почему `catch { return null }` без логирования?**
Кэш — вспомогательный механизм. Если файл не существует, повреждён, или истёк TTL — просто идём к источнику данных. Логировать каждый cache miss не нужно, это нормальная ситуация.

`Date.now() - parsed.ts > TTL_MS` — проверяем что запись не старше 1 часа. `ts` — timestamp создания записи.

---
---

# ФАЙЛ 7: `lib/providers/2gis.ts` — 2ГИС интеграция

---

```typescript
function field<T>(value: T | null, sourceUrl: string | null = null, confidence: 0 | 1 | 2 = value !== null ? 1 : 0) {
  return { value, sourceUrl, confidence }
}
```
**Почему confidence по умолчанию 1 а не 2?**
Данные из 2ГИС — из их базы данных. Мы не видели их напрямую на странице поставщика, поэтому confidence не максимальный. Информация может устареть. Confidence=1 означает "данные есть, но косвенные".

---

```typescript
    const url = new URL('https://catalog.api.2gis.com/3.0/items')
    url.searchParams.set('q', query)
    url.searchParams.set('fields', 'items.contact_groups,items.rubrics,items.address')
    url.searchParams.set('page_size', '15')
```
**Почему `URL` и `searchParams` вместо шаблонной строки?**
Шаблонная строка: `` `https://api.2gis.com?q=${query}` `` — опасно если query содержит `&`, `=`, или кириллицу. `URLSearchParams` автоматически экранирует все спецсимволы.

`fields` — 2ГИС API по умолчанию возвращает минимум данных для скорости. Указываем что нам нужны контакты, категории и адрес.

---

```typescript
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(10_000) })
```
**Зачем таймаут 10 секунд?**
Без таймаута если 2ГИС API не отвечает — функция висит вечно (или до maxDuration функции). 10 секунд — разумное время ожидания: если API не ответил за 10 сек, что-то пошло не так.

`AbortSignal.timeout()` — нативный Web API, не нужен отдельный AbortController.

---
---

# ИТОГОВЫЙ ПОТОК ДАННЫХ

```
Пользователь: "семечки екб"
        ↓
expandCityAliases: "семечки Екатеринбург"
        ↓
buildQueries: 6 запросов
        ↓ параллельно
┌─────────────────────┬─────────────────┐
│   searchDocs()      │  search2Gis()   │
│   6x Exa API        │  2GIS Catalog   │
│   кэш проверка      │  структур. данн │
└─────────────────────┴─────────────────┘
        ↓                      ↓
  до 60 документов      до 15 Supplier
  дедуп по домену       emit сразу!
  → 15 уникальных
        ↓ параллельно (15 горутин)
  extractFromDoc() × 15
    Firecrawl(url) → полный текст
    GPT-4o-mini → relevant? + поля
    emit(supplier) сразу как готово
        ↓
  dedupe() по имени компании
  scoreSuppliers() — completeness + trust
        ↓
  buildRecommendation() → GPT-4o-mini
  emit(recommendation)
        ↓
  emit(done)
```

---

# БЫСТРЫЙ СЛОВАРЬ ТЕРМИНОВ

| Термин | Что это |
|---|---|
| SSE | Server-Sent Events — однонаправленный стрим от сервера |
| Serverless | Функция запускается по запросу, не живёт постоянно |
| Cold start | Первый запуск функции после простоя (~1 сек задержки) |
| Graceful degradation | Система работает даже при недоступности части компонентов |
| Discriminated union | TypeScript тип с полем-дискриминатором (type: 'supplier') |
| Atomic operation | Операция в Redis выполняется целиком или не выполняется |
| TTL | Time To Live — время жизни записи в кэше |
| Hydration | Процесс "оживления" статического HTML React-ом на клиенте |
| Optional chaining `?.` | Доступ к свойству без ошибки если значение null/undefined |
| Nullish coalescing `??` | Вернуть правое значение если левое null/undefined |
