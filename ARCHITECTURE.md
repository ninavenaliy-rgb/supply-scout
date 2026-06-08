# Supply Scout — Архитектура и руководство по коду

## Стек

| Слой | Технология |
|---|---|
| Фреймворк | Next.js 16 App Router |
| AI | OpenAI GPT-4o / GPT-4o-mini через AI SDK v6 |
| Поиск | Exa.ai (нейросетевой), 2ГИС (структурированный), Firecrawl (глубокий скрапинг) |
| UI | React 19, Tailwind v4, shadcn/ui |
| Карта | Leaflet + react-leaflet |
| Rate limiting | Upstash Redis (или in-memory fallback) |
| Деплой | Vercel (Fluid Compute) |

---

## Переменные окружения

```env
OPENAI_API_KEY=        # Обязателен. Все LLM-вызовы
EXA_API_KEY=           # Обязателен. Реальный веб-поиск (без него — демо-данные)
TWOGIS_API_KEY=        # dev.2gis.ru — локальные компании без LLM
FIRECRAWL_API_KEY=     # firecrawl.dev — полный рендер JS-страниц
UPSTASH_REDIS_REST_URL=    # upstash.com — rate limiting в проде
UPSTASH_REDIS_REST_TOKEN=  # upstash.com — rate limiting в проде
```

---

## Путь запроса (Data Flow)

```
Пользователь вводит запрос
        ↓
app/page.tsx  →  useSearch.ts (hook)
        ↓
POST /api/search/route.ts
  - rate limit (Redis или in-memory)
  - валидация запроса (Zod, 2-300 символов)
  - запускает ReadableStream (SSE)
        ↓
lib/agent/orchestrator.ts → runAgent()
  ├── buildQueries()         — 6 запросов из пользовательского текста (без LLM)
  ├── searchDocs() + search2Gis()  — параллельно
  │     ├── ExaProvider.search() × 6 — нейросетевой поиск
  │     └── search2Gis()            — 2ГИС API (если ключ есть)
  ├── 2ГИС карточки → emit('supplier') сразу (без LLM)
  ├── дедупликация по домену (max 15 уникальных сайтов)
  └── extractFromDoc() × 15 — параллельно
        ├── FirecrawlProvider.scrape() — полный рендер (если нет → Exa текст)
        ├── GPT-4o-mini — извлечение полей + проверка релевантности
        └── emit('supplier') сразу как готово (стриминг)
        ↓
buildRecommendation() — GPT-4o-mini
        ↓
emit('recommendation') + emit('cost') + emit('done')
        ↓
useSearch.ts разбирает SSE события → обновляет state
        ↓
React рендерит SupplierCard по мере поступления
```

---

## Структура файлов

```
supply-scout/
├── app/
│   ├── page.tsx                    ← Главная страница (весь UI)
│   └── api/
│       ├── search/route.ts         ← SSE endpoint, rate limit, запуск агента
│       ├── letter/route.ts         ← Генерация письма поставщику (GPT-4o)
│       ├── negotiate/route.ts      ← Тактики переговоров (GPT-4o)
│       └── egrul/route.ts          ← Проверка компании в ЕГРЮЛ
│
├── components/
│   ├── SupplierCard.tsx            ← Карточка поставщика
│   ├── CompareTable.tsx            ← Сравнение нескольких поставщиков
│   ├── LetterDialog.tsx            ← Модалка генерации письма
│   ├── NegotiationDialog.tsx       ← Модалка тактик переговоров
│   ├── AgentLog.tsx                ← Живой лог статусов (правая панель)
│   ├── SupplierMap.tsx             ← Карта с маркерами (Leaflet)
│   ├── TrustBadge.tsx              ← Бейдж полноты/доверия
│   ├── RecommendationBlock.tsx     ← Блок рекомендации AI
│   └── WatchlistPanel.tsx          ← Панель отслеживаемых запросов
│
├── hooks/
│   ├── useSearch.ts                ← Главный хук: стейт поиска, SSE-парсинг
│   ├── useSearchHistory.ts         ← История запросов (localStorage)
│   └── useWatchlist.ts             ← Отслеживаемые запросы (localStorage)
│
└── lib/
    ├── agent/
    │   └── orchestrator.ts         ← Весь пайплайн агента (главный файл)
    ├── providers/
    │   ├── exa.ts                  ← Exa.ai: search / searchContacts / searchPrices
    │   ├── 2gis.ts                 ← 2ГИС: поиск → готовые Supplier объекты
    │   ├── firecrawl.ts            ← Firecrawl: scrape(url) → markdown
    │   ├── factory.ts              ← Выбор провайдера (Exa или Mock)
    │   ├── mock.ts                 ← 10 тестовых поставщиков
    │   └── search.ts               ← Интерфейс SearchProvider
    ├── types.ts                    ← Типы Supplier, Field<T>, AgentEvent
    ├── cache.ts                    ← Файловый кэш (SHA256 ключи, 1 час TTL)
    ├── rate-limit.ts               ← Rate limit (Upstash Redis / in-memory)
    ├── share.ts                    ← Кодирование/декодирование share URL
    └── cost.ts                     ← Подсчёт стоимости токенов OpenAI
```

---

## Главный файл: `lib/agent/orchestrator.ts`

Весь интеллект агента — здесь. Разбит на функции:

### `buildQueries(query)` — строки 31-54
Генерирует 6 поисковых запросов из пользовательского ввода **без LLM** (шаблоны).
Перед этим расширяет сокращения городов: `екб → Екатеринбург`, `мск → Москва` и т.д.

**Где менять:** добавить новые шаблоны запросов или алиасы городов — здесь.

### `searchDocs(queries, emit)` — строки ~57-110
Запускает все 6 Exa-запросов **параллельно**, дедуплицирует по URL, кэширует результаты.

**Где менять:** логика кэширования, количество результатов — здесь.

### `extractFromDoc(doc, query, emit, acc)` — строки ~122-195
Самая важная функция. Для каждого документа:
1. Пробует Firecrawl для полного рендера страницы
2. Передаёт текст (до 12 000 символов) в GPT-4o-mini
3. Модель проверяет релевантность (`relevant: true/false`)
4. Если релевантно — извлекает все поля поставщика

**Где менять:** промпт извлечения, список полей, порог релевантности — здесь.

### `runAgent(query, emit)` — строки ~370+
Главная функция-оркестратор. Соединяет все шаги и стримит события клиенту.

**Порядок выполнения:**
1. `buildQueries` → мгновенно
2. `searchDocs` + `search2Gis` → параллельно (~5-6 сек)
3. 2ГИС карточки → emit сразу
4. `extractFromDoc` × 15 → параллельно, каждая карточка emit как готова
5. `buildRecommendation` → после всех карточек

---

## Модель данных

### `Field<T>` — обёртка для каждого поля
```typescript
type Field<T> = {
  value: T | null        // само значение
  sourceUrl: string | null  // URL страницы-источника
  confidence: 0 | 1 | 2    // 0=нет, 1=косвенно, 2=явно указано
}
```

### `Supplier` — полная карточка поставщика
```typescript
{
  name, category, region, website    // основная информация
  contacts: { phone, email, messenger }
  moq      // минимальный заказ
  price    // цена
  certifications  // сертификаты (массив)
  delivery, notes
  completeness    // 0-100: % заполненных полей (из 10)
  trust           // 0-100: взвешенная по confidence оценка
  sources         // список источников [{url, title}]
}
```

### `AgentEvent` — события стрима
```typescript
| { type: 'status'; message: string }      // лог статуса
| { type: 'supplier'; supplier: Supplier } // новая карточка
| { type: 'recommendation'; text: string } // итоговая рекомендация
| { type: 'cost'; tokens: number; estimatedUsd: number }
| { type: 'done' }
| { type: 'error'; message: string }
```

---

## Провайдеры поиска

### Exa (`lib/providers/exa.ts`)
- `search(query)` — нейросетевой поиск, 10 результатов, `livecrawl: 'fallback'`
- Таймаут 15 сек на запрос
- **Минус:** не всегда видит контакты в JS-рендеренных блоках → поэтому Firecrawl

### 2ГИС (`lib/providers/2gis.ts`)
- Структурированные данные из каталога бизнесов
- Возвращает готовые `Supplier[]` **без LLM** → мгновенно
- Особенно эффективен для городских запросов (екб, мск, спб и т.д.)
- Confidence: 1 (данные из API, не со страницы)

### Firecrawl (`lib/providers/firecrawl.ts`)
- `scrape(url)` → полный рендер страницы с JS → markdown
- Используется **для каждого документа** если есть ключ
- Видит контакты в footer, popup, JS-блоках

### Mock (`lib/providers/mock.ts`)
- 10 захардкоженных поставщиков
- Включается если нет `EXA_API_KEY`
- Показывает UI-баннер "Демо-режим"

---

## Где что менять

### Добавить новый город в алиасы
`lib/agent/orchestrator.ts` → `CITY_ALIASES` (строки ~31-36)

### Изменить количество результатов
- Exa на запрос: `lib/providers/exa.ts` → `numResults: 10`
- Максимум документов на обработку: `orchestrator.ts` → `.slice(0, 15)`

### Изменить промпт извлечения данных
`lib/agent/orchestrator.ts` → функция `extractFromDoc()`, поле `prompt`

### Добавить новое поле поставщика
1. `lib/types.ts` → добавить в `SupplierSchema`
2. `lib/agent/orchestrator.ts` → добавить в `ExtractionSchema` и маппинг в `extractFromDoc`
3. `components/SupplierCard.tsx` → отобразить в UI

### Изменить лимит rate limit
`lib/rate-limit.ts` → `MAX_REQUESTS` и `WINDOW_MS`

### Изменить TTL кэша
`lib/cache.ts` → `TTL_MS`

### Изменить таймаут Vercel функции
`vercel.json` → `maxDuration` (сейчас 120 сек для `/api/search`)

---

## Стриминг (SSE)

**Сервер** (`app/api/search/route.ts`) возвращает `text/event-stream`:
```
data: {"type":"status","message":"🔍 Ищу..."}

data: {"type":"supplier","supplier":{...}}

data: {"type":"done"}
```

**Клиент** (`hooks/useSearch.ts`) читает поток через `ReadableStream`:
- Каждое `data:` строка парсится и применяется к state через `applyEvent()`
- Keepalive `: keepalive` строки каждые 15 сек предотвращают таймаут прокси
- AbortController позволяет прерывать поиск

---

## Скоринг поставщиков

**Completeness (полнота)** — % заполненных полей из 10:
`name, category, region, website, phone, email, moq, price, certifications, delivery`

**Trust (доверие)** — сумма confidence по 5 ключевым полям:
`name, website, phone, email, certifications`
- confidence 2 → 2 очка
- confidence 1 → 1 очко
- confidence 0 → 0 очков
- Максимум: 10 → нормируется 0-100

---

## Известные ограничения

| Проблема | Где | Решение |
|---|---|---|
| Кэш `/tmp` сбрасывается при cold start | `lib/cache.ts` | Мигрировать на Upstash Redis или Vercel KV |
| Firecrawl бесплатный план: 500 кредитов | `lib/providers/firecrawl.ts` | Апгрейд или условная активация |
| Rate limiter in-memory без Upstash | `lib/rate-limit.ts` | Добавить Upstash env vars |
| ЕГРЮЛ эндпоинт не верифицирован | `app/api/egrul/route.ts` | Проверить актуальность URL |
| Share URL: данные не обновляются при re-поиске | `lib/share.ts` | Добавить кнопку "Обновить" |
