# SupplyScout

AI-агент для поиска и сравнения поставщиков продуктов питания в РФ.

## Stack
- Next.js 15 App Router + TypeScript
- Vercel AI SDK v6 + @ai-sdk/anthropic
- Exa search + Firecrawl (fallback: MockProvider с 10 российскими поставщиками)
- Tailwind + shadcn/ui (dark mode по умолчанию)

## Models
- `claude-sonnet-4-6` — understand, rank, recommend, letter
- `claude-haiku-4-5-20251001` — field extraction per source (дешевле)

## Pipeline
```
request → understand → expand → search (кэш .cache/) → extract (параллельно)
        → dedupe/merge → score (completeness/trust) → recommend → SSE stream → UI
```

## Ключи (.env.local)
```
ANTHROPIC_API_KEY=   # обязателен для LLM
EXA_API_KEY=         # реальный поиск (без него → демо-данные)
FIRECRAWL_API_KEY=   # глубокий парсинг сайтов
```

## Команды
```bash
npm run dev      # запуск
npm run build    # проверка сборки
npm test         # юнит-тесты типов
```
