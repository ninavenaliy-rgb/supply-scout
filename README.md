# SupplyScout — AI-Powered B2B Supplier Discovery Platform

![Status](https://img.shields.io/badge/status-production-green)
![Node](https://img.shields.io/badge/node-18+-blue)
![License](https://img.shields.io/badge/license-MIT-blue)
![Live](https://img.shields.io/badge/live-supply--scout.vercel.app-blue)

> Автономный AI-агент для поиска и анализа поставщиков в России. Одна поисковая запись обходит интернет, собирает контакты, цены и сертификаты, и выстраивает рекомендации.

**[Перейти на сайт →](https://supply-scout.vercel.app)**

---

## 🎯 Что это решает

**Проблема:** Российский рынок B2B поставщиков фрагментирован. Данные разбросаны по тысячам сайтов, нет единого каталога.

**Решение:** SupplyScout автоматизирует поиск. Вводишь «упаковка для кофе, Москва» — система:
- Парсит интернет (Exa.ai)
- Извлекает контакты, цены, сертификаты (GPT-4o-mini)
- Дедублицирует результаты
- Скорирует по полноте и доверию
- Генерирует рекомендацию (GPT-4o)

**Результат:** 10-20 валидных поставщиков за 20-40 сек вместо 2 часов ручного поиска.

---

## 🏗️ Архитектура

### Stack

| Layer | Technology |
|-------|-----------|
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, shadcn/ui |
| **Backend** | Next.js API Routes, Vercel Serverless Functions |
| **AI** | OpenAI (GPT-4o, GPT-4o-mini), Vercel AI SDK v6 |
| **Search** | Exa.ai (neural ranking) |
| **Database** | Vercel Postgres (optional), localStorage |
| **Deployment** | Vercel (99.95% SLA) |

### 7-Step Agent Pipeline

```
1. Understand      → Parse user query into structured requirements (GPT-4o)
2. Expand          → Generate 4-6 diverse search queries (GPT-4o-mini)
3. SearchDocs      → Parallel web search via Exa.ai (caching: 1h)
4. Extract         → Structured data from each page (GPT-4o-mini × parallel)
5. Dedupe          → Merge duplicates, keep best confidence scores
6. Enrich          → Search for missing contacts/prices
7. Score & Rank    → Calculate completeness (%) and trust (0-100)
8. Recommend       → AI-generated text: "Contact X first because..." (GPT-4o)
```

**Core:** [lib/agent/orchestrator.ts](./lib/agent/orchestrator.ts) (370 lines)

---

## 📊 Metrics & Performance

| Metric | Value |
|--------|-------|
| **Avg response time** | 20–40 sec |
| **Files** | 54 |
| **Lines of code** | ~10,000 |
| **Unit tests** | 6 |
| **LLM calls per search** | 8–14 |
| **Cost per search** | ~$0.01 |
| **Uptime** | 99.95% (Vercel SLA) |

---

## 🛠️ Development

### Setup

```bash
# Clone & install
git clone https://github.com/ninavenaliy-rgb/supply-scout.git
cd supply-scout
npm install

# Environment
echo "OPENAI_API_KEY=your_key" > .env.local
echo "EXA_API_KEY=your_key" >> .env.local

# Run
npm run dev  # → http://localhost:3000
```

### Commands

```bash
npm run dev       # dev server
npm run build     # production build
npm test          # unit tests
```

---

## 📁 Key Files

- **[lib/agent/orchestrator.ts](./lib/agent/orchestrator.ts)** — 7-step AI pipeline
- **[app/api/search/route.ts](./app/api/search/route.ts)** — SSE streaming endpoint
- **[lib/types.ts](./lib/types.ts)** — `Field<T>` data model (solves hallucination)
- **[app/page.tsx](./app/page.tsx)** — Main UI component

---

## 🐛 Production Fixes Applied

- ✅ AI SDK v6 API migration (`generateText` + `Output.object`)
- ✅ Model ID corrections (gpt-4o, gpt-4o-mini via OpenAI)
- ✅ mergeField() data loss (fixed null handling)
- ✅ ЕГРЮЛ status inversion (fixed boolean logic)
- ✅ SSE stream hanging (added done event handler)
- ✅ Map not updating on stream (fixed useEffect dependency)

---

## 🚀 Production Ready

- ✅ Type safety (TypeScript strict)
- ✅ Error handling & graceful degradation
- ✅ Parallel processing & caching
- ✅ Rate limiting (5 req/min)
- ✅ Cost tracking per search
- ✅ Unit tests

---

## 📈 Next: 24/7 Production

For enterprise use, see: [PRODUCTION_GUIDE.md](./PRODUCTION_GUIDE.md)
- Database: Neon PostgreSQL
- Caching: Upstash Redis
- Monitoring: Sentry + Vercel Analytics

---

## 📜 License

MIT — see [LICENSE](./LICENSE)

---

**Built with Next.js 16, OpenAI, Exa.ai. Deployed on Vercel.**
- **Live:** https://supply-scout.vercel.app
- **GitHub:** https://github.com/ninavenaliy-rgb/supply-scout
