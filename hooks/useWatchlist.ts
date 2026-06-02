'use client'
import { useState, useEffect, useCallback } from 'react'

const KEY = 'supplyscout_watchlist'

export interface WatchedQuery {
  query: string
  addedAt: string
  lastChecked: string | null
  lastCount: number
}

export function useWatchlist() {
  const [watchlist, setWatchlist] = useState<WatchedQuery[]>([])

  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY)
      if (stored) setWatchlist(JSON.parse(stored))
    } catch {}
  }, [])

  const save = (list: WatchedQuery[]) => {
    setWatchlist(list)
    try { localStorage.setItem(KEY, JSON.stringify(list)) } catch {}
  }

  const addWatch = useCallback((query: string) => {
    setWatchlist(prev => {
      if (prev.some(w => w.query === query)) return prev
      const next = [{ query, addedAt: new Date().toISOString(), lastChecked: null, lastCount: 0 }, ...prev]
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const removeWatch = useCallback((query: string) => {
    setWatchlist(prev => {
      const next = prev.filter(w => w.query !== query)
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const markChecked = useCallback((query: string, count: number) => {
    setWatchlist(prev => {
      const next = prev.map(w =>
        w.query === query ? { ...w, lastChecked: new Date().toISOString(), lastCount: count } : w
      )
      try { localStorage.setItem(KEY, JSON.stringify(next)) } catch {}
      return next
    })
  }, [])

  const isWatched = useCallback((query: string) =>
    watchlist.some(w => w.query === query), [watchlist])

  return { watchlist, addWatch, removeWatch, markChecked, isWatched, save }
}
