# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # dev server → http://localhost:3000
npm run build    # production build + TypeScript check
npm run start    # production server
npx tsx lib/types.test.ts  # run unit tests (no test runner, raw tsx)
```

## Environment (.env.local)

```
OPENAI_API_KEY=      # required for all LLM calls
EXA_API_KEY=         # enables real web search (without it → MockProvider + demo badge)
FIRECRAWL_API_KEY=   # optional deep scraping
```

## Architecture

**Stack:** Next.js 16 App Router, AI SDK v6, OpenAI provider (`@ai-sdk/openai`), Zod, shadcn/ui dark mode.

### Data model — `lib/types.ts`

Every supplier field is wrapped in `Field<T>`:
```ts
type Field<T> = { value: T | null; sourceUrl: string | null; confidence: 0 | 1 | 2 }
```
`confidence: 2` = explicitly stated on page, `1` = inferred, `0` = absent. Fields with `value: null` render as "не найдено" in the UI — never invent values.

`computeCompleteness(s)` — % of 10 key fields filled.  
`computeTrust(s)` — confidence-weighted score on 5 credibility fields.

### Agent pipeline — `lib/agent/orchestrator.ts`

Single file containing the full 7-step pipeline. All LLM calls use AI SDK v6 pattern:
```ts
const { output } = await generateText({ model: SONNET, output: Output.object({ schema }), prompt })
```
- `SONNET = openai('gpt-4o')` — understand, recommend, generate letter
- `HAIKU = openai('gpt-4o-mini')` — extract fields per source doc (cheaper, runs in parallel)

Steps: `understand` → `expand` (4–6 queries) → `searchDocs` (parallel, cached) → `extractFromDoc` (parallel, max 6 docs) → `dedupe` (merge by name, keep higher confidence) → `scoreSuppliers` → `buildRecommendation`.

`generateLetter(supplier, query)` is a separate export used by `/api/letter`.

### Search providers — `lib/providers/`

`createSearchProvider()` in `factory.ts` returns `{ provider, isMock }`:
- `EXA_API_KEY` set → `ExaProvider` (real web search via exa.ai)
- no key → `MockProvider` (10 hardcoded Russian suppliers, shuffled)

`FirecrawlProvider` exists for deep scraping but is not wired into the main pipeline yet — only the `scrape(url)` method is used.

### Caching — `lib/cache.ts`

File-based cache in `.cache/` (gitignored), keyed by MD5 of query string, 1-hour TTL. Used only for search results, not LLM calls.

### Streaming — `app/api/search/route.ts`

Returns `text/event-stream`. Each `AgentEvent` is serialized as `data: {...}\n\n`. The client (`app/page.tsx`) reads the stream with `ReadableStream` + `TextDecoder`, splitting on `\n` and parsing `data:` lines.

`AgentEvent` union: `status | supplier | recommendation | letter | cost | done | error`.

### UI — `app/page.tsx`

Single client component holding all state. Suppliers append to the list as `supplier` events arrive (streaming effect). `shortlist` is a `Set<string>` of supplier IDs — when ≥2 are selected, the Compare button appears.

Key child components: `SupplierCard` (renders Field with source link or "не найдено"), `AgentLog` (live scrolling status sidebar, hidden on mobile), `CompareTable` (side-by-side table), `LetterDialog` (fetches `/api/letter` on mount).

## Switching AI provider

To change provider, edit the two constants at the top of `lib/agent/orchestrator.ts`:
```ts
import { openai } from '@ai-sdk/openai'
const SONNET = openai('gpt-4o')
const HAIKU = openai('gpt-4o-mini')
```
Any AI SDK v6 compatible provider works — swap import and model string.
