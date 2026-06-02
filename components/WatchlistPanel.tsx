'use client'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Bell, BellOff, RefreshCw, Trash2 } from 'lucide-react'
import type { WatchedQuery } from '@/hooks/useWatchlist'

interface Props {
  watchlist: WatchedQuery[]
  onSearch: (query: string) => void
  onRemove: (query: string) => void
}

export default function WatchlistPanel({ watchlist, onSearch, onRemove }: Props) {
  if (watchlist.length === 0) return null

  return (
    <Card className="mb-6 border-primary/20">
      <CardHeader className="pb-2 pt-3 px-4">
        <div className="flex items-center gap-2">
          <Bell className="h-3.5 w-3.5 text-primary" />
          <span className="text-xs font-medium">Отслеживаемые запросы</span>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-3 space-y-2">
        {watchlist.map(w => (
          <div key={w.query} className="flex items-center justify-between gap-2 text-sm">
            <button
              type="button"
              onClick={() => onSearch(w.query)}
              className="flex-1 text-left text-foreground/80 hover:text-foreground transition-colors truncate"
            >
              {w.query}
            </button>
            <div className="flex items-center gap-2 flex-shrink-0">
              {w.lastChecked && (
                <span className="text-xs text-muted-foreground tabular-nums">
                  {w.lastCount} поставщ.
                </span>
              )}
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => onSearch(w.query)}>
                <RefreshCw className="h-3 w-3" />
              </Button>
              <Button variant="ghost" size="icon" className="h-6 w-6 text-muted-foreground hover:text-destructive" onClick={() => onRemove(w.query)}>
                <Trash2 className="h-3 w-3" />
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
