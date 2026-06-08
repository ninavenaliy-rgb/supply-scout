'use client'
import { useState, useEffect, useCallback } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Copy, Check, TrendingDown } from 'lucide-react'
import type { Supplier } from '@/lib/types'

interface Props {
  supplier: Supplier
  query: string
  onClose: () => void
}

export default function NegotiationDialog({ supplier, query, onClose }: Props) {
  const [tactics, setTactics] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/negotiate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplier, query }),
      signal: controller.signal,
    })
      .then(r => r.json())
      .then((d: { tactics: string }) => setTactics(d.tactics))
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setTactics('Ошибка генерации тактики.')
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [supplier, query])

  const copy = useCallback(async () => {
    if (!tactics) return
    await navigator.clipboard.writeText(tactics)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [tactics])

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <TrendingDown className="h-4 w-4 text-primary" />
            Тактика переговоров: {supplier.name.value}
          </DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="space-y-2 py-4">
            {[...Array(5)].map((_, i) => <Skeleton key={i} className={`h-4 ${i % 3 === 1 ? 'w-4/5' : 'w-full'}`} />)}
          </div>
        ) : (
          <div className="space-y-4">
            <pre className="text-sm whitespace-pre-wrap bg-secondary/50 rounded-lg p-4 font-sans leading-relaxed max-h-80 overflow-y-auto">
              {tactics}
            </pre>
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={copy}>
                {copied ? <><Check className="h-3.5 w-3.5 mr-1.5" />Скопировано</> : <><Copy className="h-3.5 w-3.5 mr-1.5" />Копировать</>}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
