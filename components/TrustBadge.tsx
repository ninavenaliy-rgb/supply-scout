'use client'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Supplier } from '@/lib/types'

// Mirror the field lists from lib/types.ts to stay in sync with actual scores
const COMPLETENESS_FIELDS: Array<{ label: string; get: (s: Supplier) => { value: unknown } }> = [
  { label: 'Название',     get: s => s.name },
  { label: 'Категория',    get: s => s.category },
  { label: 'Регион',       get: s => s.region },
  { label: 'Сайт',         get: s => s.website },
  { label: 'Телефон',      get: s => s.contacts.phone },
  { label: 'Email',        get: s => s.contacts.email },
  { label: 'МОЗ',          get: s => s.moq },
  { label: 'Цена',         get: s => s.price },
  { label: 'Сертификаты',  get: s => s.certifications },
  { label: 'Доставка',     get: s => s.delivery },
]

const TRUST_FIELDS: Array<{ label: string; get: (s: Supplier) => { value: unknown; confidence: 0|1|2 } }> = [
  { label: 'Название',     get: s => s.name },
  { label: 'Сайт',         get: s => s.website },
  { label: 'Телефон',      get: s => s.contacts.phone },
  { label: 'Email',        get: s => s.contacts.email },
  { label: 'Сертификаты',  get: s => s.certifications },
]

interface Props {
  supplier: Supplier
  type: 'completeness' | 'trust'
}

export default function TrustBadge({ supplier, type }: Props) {
  const value = type === 'completeness' ? supplier.completeness : supplier.trust
  const color = type === 'completeness'
    ? value >= 70 ? 'text-green-400' : value >= 40 ? 'text-yellow-400' : 'text-muted-foreground'
    : value >= 60 ? 'text-green-400' : value >= 30 ? 'text-yellow-400' : 'text-muted-foreground'

  const label = type === 'completeness' ? 'Полнота' : 'Доверие'

  const breakdown = type === 'completeness'
    ? COMPLETENESS_FIELDS.map(f => {
        const field = f.get(supplier)
        const filled = field.value !== null && field.value !== undefined
        return `${filled ? '✓' : '○'} ${f.label}`
      })
    : TRUST_FIELDS.map(f => {
        const field = f.get(supplier)
        if (field.value === null || field.value === undefined) return `+0  ${f.label} (нет данных)`
        const pts = field.confidence === 2 ? 20 : field.confidence === 1 ? 10 : 0
        return `+${pts} ${f.label} (conf ${field.confidence})`
      })

  const description = type === 'completeness'
    ? `% ключевых полей заполнено (${COMPLETENESS_FIELDS.length} полей)`
    : 'Сумма confidence-оценок по ключевым полям'

  return (
    <Tooltip>
      <TooltipTrigger>
        <div className="text-right cursor-help select-none">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className={`text-sm font-medium tabular-nums ${color}`}>{value}%</div>
        </div>
      </TooltipTrigger>
      <TooltipContent side="left" className="max-w-[220px] p-3 space-y-2">
        <p className="text-xs text-muted-foreground">{description}</p>
        <div className="space-y-0.5">
          {breakdown.map((line, i) => (
            <p key={i} className="text-xs font-mono">{line}</p>
          ))}
        </div>
        <p className="text-xs font-medium border-t border-border/50 pt-1.5">Итого: {value}%</p>
      </TooltipContent>
    </Tooltip>
  )
}
