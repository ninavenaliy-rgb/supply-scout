'use client'
import { useState, useEffect, useCallback } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Copy, Check } from 'lucide-react'
import type { Supplier } from '@/lib/types'

interface Props {
  supplier: Supplier
  query: string
  onClose: () => void
}

export default function LetterDialog({ supplier, query, onClose }: Props) {
  const [letter, setLetter] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    const controller = new AbortController()

    fetch('/api/letter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ supplier, query }),
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((d: { letter: string }) => setLetter(d.letter))
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setLetter('Ошибка генерации письма. Проверьте подключение.')
        }
      })
      .finally(() => setLoading(false))

    return () => controller.abort()
  }, [supplier, query])

  const copyToClipboard = useCallback(async () => {
    if (!letter) return
    await navigator.clipboard.writeText(letter)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }, [letter])

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            Письмо поставщику: {supplier.name.value ?? 'компания'}
          </DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="space-y-2 py-4">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className={`h-4 ${i % 3 === 1 ? 'w-4/5' : 'w-full'}`} />
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <pre className="text-sm whitespace-pre-wrap bg-secondary/50 rounded-lg p-4 font-sans leading-relaxed max-h-72 overflow-y-auto">
              {letter}
            </pre>
            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={copyToClipboard}>
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 mr-1.5" />
                    Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 mr-1.5" />
                    Копировать
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
