'use client'
import { useState, useRef, useCallback } from 'react'
import type { Supplier, AgentEvent } from '@/lib/types'

export interface SearchState {
  suppliers: Supplier[]
  logMessages: string[]
  recommendation: string | null
  error: string | null
  isDemoMode: boolean
  isLoading: boolean
  hasSearched: boolean
  cost: { tokens: number; usd: number } | null
  activeQuery: string
}

export interface SearchActions {
  search: (query: string) => Promise<void>
  reset: () => void
  loadShared: (query: string, suppliers: import('@/lib/types').Supplier[]) => void
}

const INITIAL_STATE: SearchState = {
  suppliers: [],
  logMessages: [],
  recommendation: null,
  error: null,
  isDemoMode: false,
  isLoading: false,
  hasSearched: false,
  cost: null,
  activeQuery: '',
}

export function useSearch(): SearchState & SearchActions {
  const [state, setState] = useState<SearchState>(INITIAL_STATE)
  const abortRef = useRef<AbortController | null>(null)

  const reset = useCallback(() => {
    abortRef.current?.abort()
    setState(INITIAL_STATE)
  }, [])

  const loadShared = useCallback((query: string, suppliers: import('@/lib/types').Supplier[]) => {
    setState({ ...INITIAL_STATE, suppliers, activeQuery: query, hasSearched: true })
  }, [])

  const search = useCallback(async (query: string) => {
    const q = query.trim()
    if (!q) return

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setState({
      ...INITIAL_STATE,
      isLoading: true,
      hasSearched: true,
      activeQuery: q,
    })

    try {
      const response = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
        signal: controller.signal,
      })

      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        setState(s => ({ ...s, error: data.error ?? `Ошибка сервера ${response.status}`, isLoading: false }))
        return
      }

      if (!response.body) {
        setState(s => ({ ...s, error: 'Пустой ответ сервера', isLoading: false }))
        return
      }
      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) {
          // Guard: if server closed stream without emitting 'done', stop spinner
          setState(s => s.isLoading ? { ...s, isLoading: false } : s)
          break
        }

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue
          let event: AgentEvent
          try {
            event = JSON.parse(line.slice(6))
          } catch {
            continue
          }

          setState(s => applyEvent(s, event))
        }
      }
    } catch (err: unknown) {
      if ((err as { name?: string }).name === 'AbortError') return
      console.error('[useSearch]', err)
      setState(s => ({ ...s, error: 'Ошибка соединения. Проверьте подключение.', isLoading: false }))
    }
  }, [])

  return { ...state, search, reset, loadShared }
}

function applyEvent(state: SearchState, event: AgentEvent): SearchState {
  switch (event.type) {
    case 'status':
      return {
        ...state,
        logMessages: [...state.logMessages, event.message],
        isDemoMode: state.isDemoMode || event.message.includes('Демо-режим'),
      }
    case 'supplier':
      return { ...state, suppliers: [...state.suppliers, event.supplier] }
    case 'recommendation':
      return { ...state, recommendation: event.text }
    case 'cost':
      return { ...state, cost: { tokens: event.tokens, usd: event.estimatedUsd } }
    case 'done':
      return { ...state, isLoading: false }
    case 'error':
      return { ...state, error: event.message, isLoading: false }
    default:
      return state
  }
}
