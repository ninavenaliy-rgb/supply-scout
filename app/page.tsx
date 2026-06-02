'use client'

import { useState, useRef, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Search, AlertCircle, Download } from 'lucide-react'
import type { Supplier, AgentEvent } from '@/lib/types'
import SupplierCard from '@/components/SupplierCard'
import AgentLog from '@/components/AgentLog'
import CompareTable from '@/components/CompareTable'
import RecommendationBlock from '@/components/RecommendationBlock'

const QUICK_QUERIES = [
  'упаковка для кофе, Москва',
  'ингредиенты для выпечки, СПб',
  'специи оптом, Краснодар',
  'крафтовая тара, вся Россия',
  'упаковка с ЕАС сертификатами',
]

export default function Home() {
  const [query, setQuery] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [suppliers, setSuppliers] = useState<Supplier[]>([])
  const [logMessages, setLogMessages] = useState<string[]>([])
  const [recommendation, setRecommendation] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [isDemoMode, setIsDemoMode] = useState(false)
  const [shortlist, setShortlist] = useState<Set<string>>(new Set())
  const [showCompare, setShowCompare] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const activeQueryRef = useRef('')

  const handleEvent = useCallback((event: AgentEvent) => {
    if (event.type === 'status') {
      setLogMessages((prev) => [...prev, event.message])
      if (event.message.includes('Демо-режим')) setIsDemoMode(true)
    } else if (event.type === 'supplier') {
      setSuppliers((prev) => [...prev, event.supplier])
    } else if (event.type === 'recommendation') {
      setRecommendation(event.text)
    } else if (event.type === 'error') {
      setError(event.message)
      setIsLoading(false)
    } else if (event.type === 'done') {
      setIsLoading(false)
    }
  }, [])

  const handleSearch = useCallback(async (searchQuery: string) => {
    const q = searchQuery.trim()
    if (!q) return

    setSuppliers([])
    setLogMessages([])
    setRecommendation(null)
    setError(null)
    setIsLoading(true)
    setHasSearched(true)
    setShortlist(new Set())
    setShowCompare(false)
    setIsDemoMode(false)
    activeQueryRef.current = q

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
        signal: controller.signal,
      })

      const reader = response.body!.getReader()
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
          try {
            const event: AgentEvent = JSON.parse(line.slice(6))
            handleEvent(event)
          } catch { /* malformed SSE line */ }
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string }).name !== 'AbortError') {
        setError('Ошибка соединения. Проверьте подключение и попробуйте снова.')
        setIsLoading(false)
      }
    }
  }, [handleEvent])

  const toggleShortlist = useCallback((id: string) => {
    setShortlist((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const exportCSV = useCallback(() => {
    const list = shortlist.size > 0 ? suppliers.filter((s) => shortlist.has(s.id)) : suppliers
    const headers = ['Название', 'Регион', 'Сайт', 'Телефон', 'Email', 'МОЗ', 'Цена', 'Сертификаты', 'Доставка', 'Полнота%', 'Доверие%']
    const rows = list.map((s) => [
      s.name.value ?? '',
      s.region.value ?? '',
      s.website.value ?? '',
      s.contacts.phone.value ?? '',
      s.contacts.email.value ?? '',
      s.moq.value ?? '',
      s.price.value ?? '',
      s.certifications.value?.join('; ') ?? '',
      s.delivery.value ?? '',
      String(s.completeness),
      String(s.trust),
    ])
    const escape = (v: string) => `"${v.replace(/"/g, '""')}"`
    const csv = [headers, ...rows].map((r) => r.map(escape).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'поставщики.csv'
    a.click()
    URL.revokeObjectURL(url)
  }, [suppliers, shortlist])

  const shortlistedSuppliers = suppliers.filter((s) => shortlist.has(s.id))

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header */}
      <header className="border-b border-border bg-card/50 px-6 py-4 sticky top-0 z-10 backdrop-blur-sm">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold tracking-tight">SupplyScout</h1>
            <p className="text-xs text-muted-foreground">AI-агент поиска поставщиков в России</p>
          </div>
          {isDemoMode && (
            <Badge
              variant="outline"
              className="text-yellow-400 border-yellow-400/30 bg-yellow-400/10 text-xs"
            >
              демо-данные
            </Badge>
          )}
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        {/* Search */}
        <div className="max-w-2xl mx-auto mb-10">
          <div className="flex gap-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch(query)}
              placeholder="упаковка для кофе, Москва, нужны ЕАС сертификаты..."
              className="h-11"
              disabled={isLoading}
            />
            <Button
              onClick={() => handleSearch(query)}
              disabled={isLoading || !query.trim()}
              className="h-11 px-5 flex-shrink-0"
            >
              <Search className="h-4 w-4 mr-2" />
              Найти
            </Button>
          </div>

          <div className="flex flex-wrap gap-2 mt-3">
            {QUICK_QUERIES.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => { setQuery(q); handleSearch(q) }}
                disabled={isLoading}
                className="text-xs text-muted-foreground hover:text-foreground border border-border/40 rounded-full px-3 py-1 hover:border-border transition-colors disabled:opacity-40 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Results */}
        {(isLoading || hasSearched) && (
          <div className="flex gap-6 items-start">
            {/* Main column */}
            <div className="flex-1 min-w-0">
              {recommendation && <RecommendationBlock text={recommendation} />}

              {suppliers.length > 0 && (
                <div className="flex items-center justify-between mb-4">
                  <span className="text-sm text-muted-foreground">
                    Найдено: {suppliers.length}
                    {shortlist.size > 0 && ` · Выбрано: ${shortlist.size}`}
                  </span>
                  <div className="flex gap-2">
                    {shortlist.size >= 2 && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setShowCompare((v) => !v)}
                      >
                        {showCompare ? 'Скрыть' : `Сравнить (${shortlist.size})`}
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={exportCSV}>
                      <Download className="h-3.5 w-3.5 mr-1.5" />
                      CSV
                    </Button>
                  </div>
                </div>
              )}

              {showCompare && shortlistedSuppliers.length >= 2 && (
                <div className="mb-6">
                  <CompareTable suppliers={shortlistedSuppliers} />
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
                {suppliers.map((supplier) => (
                  <SupplierCard
                    key={supplier.id}
                    supplier={supplier}
                    isShortlisted={shortlist.has(supplier.id)}
                    onToggleShortlist={() => toggleShortlist(supplier.id)}
                    query={activeQueryRef.current}
                  />
                ))}

                {isLoading && suppliers.length < 3 &&
                  [...Array(3 - suppliers.length)].map((_, i) => (
                    <Card key={i} className="p-5">
                      <Skeleton className="h-5 w-48 mb-3" />
                      <div className="grid grid-cols-2 gap-3">
                        {[...Array(6)].map((_, j) => <Skeleton key={j} className="h-4 w-full" />)}
                      </div>
                    </Card>
                  ))
                }

                {!isLoading && hasSearched && suppliers.length === 0 && !error && (
                  <Card className="py-16 text-center">
                    <CardContent>
                      <p className="text-muted-foreground mb-1">Поставщики не найдены</p>
                      <p className="text-sm text-muted-foreground/60">
                        Попробуйте переформулировать запрос или выбрать другой регион
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>

            {/* Agent log sidebar */}
            {logMessages.length > 0 && (
              <div className="w-64 xl:w-72 flex-shrink-0 hidden lg:block">
                <AgentLog messages={logMessages} isLoading={isLoading} />
              </div>
            )}
          </div>
        )}

        {/* Landing state */}
        {!hasSearched && (
          <div className="text-center py-24 text-muted-foreground">
            <div className="text-5xl mb-4">🔍</div>
            <p className="text-lg font-medium text-foreground mb-2">
              Найдите поставщиков за минуты
            </p>
            <p className="text-sm max-w-sm mx-auto leading-relaxed">
              Введите категорию товара и регион — AI-агент найдёт и сравнит поставщиков
              с реальными ценами, контактами и сертификатами
            </p>
          </div>
        )}
      </main>

      {hasSearched && suppliers.length > 0 && (
        <footer className="border-t border-border/40 mt-12 py-4 px-6">
          <p className="max-w-7xl mx-auto text-xs text-muted-foreground/40 text-center">
            SupplyScout · Данные извлечены из открытых источников · Проверяйте информацию напрямую у поставщика
          </p>
        </footer>
      )}
    </div>
  )
}
