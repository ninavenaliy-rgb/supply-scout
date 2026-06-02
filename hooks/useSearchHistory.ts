'use client'
import { useState, useEffect, useCallback } from 'react'

const KEY = 'supplyscout_history'
const MAX = 10

export function useSearchHistory() {
  const [history, setHistory] = useState<string[]>([])

  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY)
      if (stored) setHistory(JSON.parse(stored))
    } catch {}
  }, [])

  const addToHistory = useCallback((query: string) => {
    setHistory(prev => {
      const next = [query, ...prev.filter(q => q !== query)].slice(0, MAX)
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const clearHistory = useCallback(() => {
    setHistory([])
    try { localStorage.removeItem(KEY) } catch {}
  }, [])

  return { history, addToHistory, clearHistory }
}
