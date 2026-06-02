# SupplyScout

AI-агент поиска и сравнения поставщиков продуктов питания в России.

## Быстрый старт

```bash
npm install
cp .env.example .env.local
# Добавьте ключи в .env.local (см. ниже)
npm run dev
```

Открыть: http://localhost:3000

Без ключей приложение работает в **демо-режиме** с тестовыми данными (бейдж «демо-данные»).

## Ключи

| Переменная | Назначение | Обязательно |
|---|---|---|
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway (Claude) | Да, для AI |
| `EXA_API_KEY` | Реальный веб-поиск | Нет (→ демо) |
| `FIRECRAWL_API_KEY` | Глубокий парсинг сайтов | Нет |

Vercel: `vercel env pull .env.local` — получит VERCEL_OIDC_TOKEN автоматически.

## Пайплайн

```
Запрос → understand (Sonnet) → expand (Haiku) → search (параллельно, кэш)
       → extract (Haiku) → dedupe → score → recommend (Sonnet) → SSE → UI
```

## Обоснование формата

Рынок food-поставщиков фрагментирован, единой базы нет. Агент собирает данные из открытых источников за минуты вместо часов ручного поиска. Каждое поле привязано к источнику — исключает выдуманных поставщиков и даёт проверяемость. Сравнительная таблица и экспорт CSV делают сервис применимым в реальном процессе закупки.

## Демо-запросы

1. `упаковка для кофе, Москва, нужны ЕАС сертификаты`
2. `ингредиенты для выпечки оптом, Санкт-Петербург`
3. `специи и пряности, Краснодар, от 100 кг`
4. `крафтовая биоразлагаемая упаковка, вся Россия`

## Стек

- Next.js 16 App Router + TypeScript
- Vercel AI SDK v6 (generateText + Output.object)
- Модели: anthropic/claude-sonnet-4.6 + anthropic/claude-haiku-4.5
- Exa Search (fallback: MockProvider с 10 поставщиками)
- Tailwind CSS + shadcn/ui dark mode + Zod

## Деплой

```bash
vercel deploy
vercel env add AI_GATEWAY_API_KEY
vercel env add EXA_API_KEY
```
