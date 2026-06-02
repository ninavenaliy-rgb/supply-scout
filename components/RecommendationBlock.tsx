import { Card, CardContent } from '@/components/ui/card'
import { Sparkles } from 'lucide-react'

export default function RecommendationBlock({ text }: { text: string }) {
  return (
    <Card className="mb-5 border-primary/30 bg-primary/5">
      <CardContent className="pt-4 pb-4 px-5">
        <div className="flex gap-2">
          <Sparkles className="h-4 w-4 text-primary mt-0.5 flex-shrink-0" />
          <div>
            <div className="text-xs text-primary font-medium mb-1">Рекомендация AI</div>
            <p className="text-sm text-foreground/90 leading-relaxed">{text}</p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
