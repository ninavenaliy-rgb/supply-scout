'use client'
import { useEffect, useRef } from 'react'
import { Card, CardHeader, CardContent } from '@/components/ui/card'

interface Props {
  messages: string[]
  isLoading: boolean
}

export default function AgentLog({ messages, isLoading }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  return (
    <Card className="sticky top-4">
      <CardHeader className="pb-2 pt-3 px-4">
        <div className="flex items-center gap-2">
          <div
            className={`h-2 w-2 rounded-full transition-colors ${
              isLoading ? 'bg-green-400 animate-pulse' : 'bg-muted'
            }`}
          />
          <span className="text-xs font-medium text-muted-foreground">
            {isLoading ? 'Агент работает' : 'Завершено'}
          </span>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="max-h-[420px] overflow-y-auto space-y-1">
          {messages.map((msg, i) => (
            <div key={i} className="text-xs text-muted-foreground font-mono leading-relaxed">
              {msg}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      </CardContent>
    </Card>
  )
}
