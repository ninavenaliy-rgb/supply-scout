'use client'

import { useState, useCallback, useEffect, lazy, Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Search, AlertCircle, Download, Share2, Bell, BellOff, Map, Clock } from 'lucide-react'
import { useSearch } from '@/hooks/useSearch'
import { useSearchHistory } from '@/hooks/useSearchHistory'
import { useWatchlist } from '@/hooks/useWatchlist'
import { buildShareUrl } from '@/lib/share'
import SupplierCard from '@/components/SupplierCard'
import AgentLog from '@/components/AgentLog'
import CompareTable from '@/components/CompareTable'
import RecommendationBlock from '@/components/RecommendationBlock'
import WatchlistPanel from '@/components/WatchlistPanel'

const SupplierMap = lazy(() => import('@/components/SupplierMap'))

const QUICK_QUERIES = [
  'упаковка для кофе, Москва',
  'ингредиенты для выпечки, СПб',
  'специи оптом, Краснодар',
  'крафтовая тара, вся Россия',
  'упаковка с ЕАС сертификатами',
]

export default function Home() {
  const [inputQuery, setInputQuery] = useState('')
  const [shortlist, setShortlist] = useState<Set<string>>(new Set())
  const [showCompare, setShowCompare] = useState(false)
  const [showMap, setShowMap] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)

  const {
    suppliers, logMessages, recommendation, error,
    isDemoMode, isLoading, hasSearched, cost, activeQuery,
    search,
  } = useSearch()

  const { history, addToHistory, clearHistory } = useSearchHistory()
  const { watchlist, addWatch, removeWatch, markChecked, isWatched } = useWatchlist()

  const handleSearch = useCallback((q: string) => {
    setShortlist(new Set())
    setShowCompare(false)
    setShowMap(false)
    search(q)
    addToHistory(q)
  }, [search, addToHistory])

  // Update watchlist count after search
  useEffect(() => {
    if (!isLoading && activeQuery && suppliers.length > 0) {
      markChecked(activeQuery, suppliers.length)
    }
  }, [isLoading, activeQuery, suppliers.length, markChecked])

  const shareShortlist = useCallback(async () => {
    const list = shortlist.size > 0 ? suppliers.filter(s => shortlist.has(s.id)) : suppliers
    if (list.length === 0) return
    const url = buildShareUrl(list, activeQuery)
    await navigator.clipboard.writeText(url)
    setShareCopied(true)
    setTimeout(() => setShareCopied(false), 2000)
  }, [suppliers, shortlist, activeQuery])

  const toggleShortlist = useCallback((id: string) => {
    setShortlist(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }, [])

  const exportCSV = useCallback(() => {
    const list = shortlist.size > 0 ? suppliers.filter(s => shortlist.has(s.id)) : suppliers
    const headers = ['Название', 'Регион', 'Сайт', 'Телефон', 'Email', 'МОЗ', 'Цена', 'Сертификаты', 'Доставка', 'Полнота%', 'Доверие%']
    const rows = list.map(s => [
      s.name.value ?? '', s.region.value ?? '', s.website.value ?? '',
      s.contacts.phone.value ?? '', s.contacts.email.value ?? '',
      s.moq.value ?? '', s.price.value ?? '',
      s.certifications.value?.join('; ') ?? '',
      s.delivery.value ?? '', String(s.completeness), String(s.trust),
    ])
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
    const csv = [headers, ...rows].map(r => r.map(esc).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = 'поставщики.csv'; a.click()
    URL.revokeObjectURL(url)
  }, [suppliers, shortlist])

  const shortlistedSuppliers = suppliers.filter(s => shortlist.has(s.id))

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      {/* Header */}
      <header className="border-b border-border bg-card/50 px-6 py-4 sticky top-0 z-10 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">SupplyScout</h1>
            <p className="text-xs text-muted-foreground">AI-агент поиска поставщиков в России</p>
          </div>
          {isDemoMode && (
            <Badge variant="outline" className="text-yellow-400 border-yellow-400/30 bg-yellow-400/10 text-xs">
              демо-данные
            </Badge>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex-1 w-full">
        {/* Search */}
        <div className="max-w-2xl mx-auto mb-10">
          <div className="flex gap-2">
            <Input
              value={inputQuery}
              onChange={e => setInputQuery(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSearch(inputQuery)}
              placeholder="упаковка для кофе, Москва, нужны ЕАС сертификаты..."
              className="h-11"
              disabled={isLoading}
            />
            <Button onClick={() => handleSearch(inputQuery)} disabled={isLoading || !inputQuery.trim()} className="h-11 px-5 flex-shrink-0">
              <Search className="h-4 w-4 mr-2" />
              Найти
            </Button>
          </div>
          <div className="flex flex-wrap gap-2 mt-3">
            {QUICK_QUERIES.map(q => (
              <button key={q} type="button"
                onClick={() => { setInputQuery(q); handleSearch(q) }}
                disabled={isLoading}
                className="text-xs text-muted-foreground hover:text-foreground border border-border/40 rounded-full px-3 py-1 hover:border-border transition-colors disabled:opacity-40 cursor-pointer">
                {q}
              </button>
            ))}
            {history.length > 0 && (
              <button type="button" onClick={() => setShowHistory(v => !v)}
                className="text-xs text-muted-foreground/50 hover:text-muted-foreground border border-border/30 rounded-full px-3 py-1 transition-colors flex items-center gap-1">
                <Clock className="h-3 w-3" />История
              </button>
            )}
          </div>

          {/* Search history dropdown */}
          {showHistory && history.length > 0 && (
            <div className="mt-2 border border-border rounded-lg bg-card shadow-lg overflow-hidden">
              {history.map(q => (
                <button key={q} type="button"
                  onClick={() => { setInputQuery(q); handleSearch(q); setShowHistory(false) }}
                  className="w-full text-left text-xs px-3 py-2 hover:bg-secondary transition-colors text-muted-foreground hover:text-foreground border-b border-border/30 last:border-0">
                  {q}
                </button>
              ))}
              <button type="button" onClick={() => { clearHistory(); setShowHistory(false) }}
                className="w-full text-left text-xs px-3 py-2 hover:bg-secondary text-muted-foreground/50 hover:text-destructive transition-colors">
                Очистить историю
              </button>
            </div>
          )}
        </div>

        {/* Watchlist */}
        <WatchlistPanel watchlist={watchlist} onSearch={q => { setInputQuery(q); handleSearch(q) }} onRemove={removeWatch} />

        {/* Results */}
        {(isLoading || hasSearched) && (
          <div className="flex gap-6 items-start">
            <div className="flex-1 min-w-0">
              {recommendation && <RecommendationBlock text={recommendation} />}

              {suppliers.length > 0 && (
                <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                  <span className="text-sm text-muted-foreground">
                    Найдено: {suppliers.length}
                    {shortlist.size > 0 && ` · Выбрано: ${shortlist.size}`}
                  </span>
                  <div className="flex gap-2 flex-wrap">
                    {shortlist.size >= 2 && (
                      <Button variant="outline" size="sm" onClick={() => setShowCompare(v => !v)}>
                        {showCompare ? 'Скрыть' : `Сравнить (${shortlist.size})`}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => setShowMap(v => !v)}>
                      <Map className="h-3.5 w-3.5 mr-1.5" />{showMap ? 'Список' : 'Карта'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={shareShortlist}>
                      <Share2 className="h-3.5 w-3.5 mr-1.5" />{shareCopied ? 'Скопировано!' : 'Поделиться'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => isWatched(activeQuery) ? removeWatch(activeQuery) : addWatch(activeQuery)}>
                      {isWatched(activeQuery) ? <BellOff className="h-3.5 w-3.5 mr-1.5" /> : <Bell className="h-3.5 w-3.5 mr-1.5" />}
                      {isWatched(activeQuery) ? 'Не следить' : 'Следить'}
                    </Button>
                    <Button variant="outline" size="sm" onClick={exportCSV}>
                      <Download className="h-3.5 w-3.5 mr-1.5" />CSV
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => window.print()} className="no-print">
                      PDF
                    </Button>
                  </div>
                </div>
              )}

              {showCompare && shortlistedSuppliers.length >= 2 && (
                <div className="mb-6">
                  <CompareTable suppliers={shortlistedSuppliers} />
                </div>
              )}

              {showMap && suppliers.length > 0 && (
                <div className="mb-6">
                  <Suspense fallback={<Skeleton className="h-72 w-full rounded-lg" />}>
                    <SupplierMap
                      suppliers={suppliers}
                      onSelect={s => document.getElementById(`supplier-${s.id}`)?.scrollIntoView({ behavior: 'smooth' })}
                    />
                  </Suspense>
                </div>
              )}

              {error && (
                <Card className="border-destructive/40 bg-destructive/10 mb-4">
                  <CardContent className="flex items-center gap-2 py-4 px-5">
                    <AlertCircle className="h-4 w-4 text-destructive flex-shrink-0" />
                    <span className="text-sm text-destructive">{error}</span>
                  </CardContent>
                </Card>
              )}

              <div className="space-y-4">
                {suppliers.map(supplier => (
                  <div key={supplier.id} id={`supplier-${supplier.id}`}>
                    <SupplierCard supplier={supplier}
                      isShortlisted={shortlist.has(supplier.id)}
                      onToggleShortlist={() => toggleShortlist(supplier.id)}
                      query={activeQuery} />
                  </div>
                ))}

                {isLoading && suppliers.length < 3 &&
                  [...Array(3 - suppliers.length)].map((_, i) => (
                    <Card key={i} className="p-5">
                      <Skeleton className="h-5 w-48 mb-3" />
                      <div className="grid grid-cols-2 gap-3">
                        {[...Array(6)].map((_, j) => <Skeleton key={j} className="h-4 w-full" />)}
                      </div>
                    </Card>
                  ))}

                {!isLoading && hasSearched && suppliers.length === 0 && !error && (
                  <Card className="py-16 text-center">
                    <CardContent>
                      <p className="text-muted-foreground mb-1">Поставщики не найдены</p>
                      <p className="text-sm text-muted-foreground/60">Попробуйте переформулировать запрос или выбрать другой регион</p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>

            {logMessages.length > 0 && (
              <div className="w-64 xl:w-72 flex-shrink-0 hidden lg:block">
                <AgentLog messages={logMessages} isLoading={isLoading} />
              </div>
            )}
          </div>
        )}

        {!hasSearched && (
          <div className="text-center py-24 text-muted-foreground">
            <div className="text-5xl mb-4">🔍</div>
            <p className="text-lg font-medium text-foreground mb-2">Найдите поставщиков за минуты</p>
            <p className="text-sm max-w-sm mx-auto leading-relaxed">
              Введите категорию товара и регион — AI-агент найдёт и сравнит поставщиков с реальными ценами, контактами и сертификатами
            </p>
          </div>
        )}
      </main>

      {/* Footer — cost counter */}
      <footer className="border-t border-border/40 py-3 px-6 mt-auto">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <p className="text-xs text-muted-foreground/40">
            SupplyScout · Данные из открытых источников · Проверяйте у поставщика напрямую
          </p>
          {cost && (
            <p className="text-xs text-muted-foreground/50 tabular-nums">
              {cost.tokens.toLocaleString()} токенов · ~${cost.usd.toFixed(4)}
            </p>
          )}
        </div>
      </footer>
    </div>
  )
}
