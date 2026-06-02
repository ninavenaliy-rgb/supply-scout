'use client'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import type { Supplier } from '@/lib/types'

interface Props {
  supplier: Supplier
  type: 'completeness' | 'trust'
}

function getCompletenessBreakdown(s: Supplier): string[] {
  const lines: string[] = []
  const check = (label: string, val: unknown) =>
    lines.push(`${val !== null && val !== undefined ? '✓' : '○'} ${label}`)

  check('Название', s.name.value)
  check('Категория', s.category.value)
  check('Регион', s.region.value)
  check('Сайт', s.website.value)
  check('Телефон', s.contacts.phone.value)
  check('Email', s.contacts.email.value)
  check('МОЗ', s.moq.value)
  check('Цена', s.price.value)
  check('Сертификаты', s.certifications.value)
  check('Доставка', s.delivery.value)
  return lines
}

function getTrustBreakdown(s: Supplier): string[] {
  const conf = (c: 0|1|2) => c === 2 ? '+20' : c === 1 ? '+10' : '+0'
  return [
    `${conf(s.name.confidence)} Название (confidence ${s.name.confidence})`,
    `${conf(s.website.confidence)} Сайт (confidence ${s.website.confidence})`,
    `${conf(s.contacts.phone.confidence)} Телефон (confidence ${s.contacts.phone.confidence})`,
    `${conf(s.contacts.email.confidence)} Email (confidence ${s.contacts.email.confidence})`,
    `${conf(s.certifications.confidence)} Сертификаты (confidence ${s.certifications.confidence})`,
  ]
}

export default function TrustBadge({ supplier, type }: Props) {
  const value = type === 'completeness' ? supplier.completeness : supplier.trust
  const color = type === 'completeness'
    ? value >= 70 ? 'text-green-400' : value >= 40 ? 'text-yellow-400' : 'text-muted-foreground'
    : value >= 60 ? 'text-green-400' : value >= 30 ? 'text-yellow-400' : 'text-muted-foreground'

  const label = type === 'completeness' ? 'Полнота' : 'Доверие'
  const breakdown = type === 'completeness'
    ? getCompletenessBreakdown(supplier)
    : getTrustBreakdown(supplier)

  const description = type === 'completeness'
    ? '% заполненных полей из 10 ключевых'
    : 'Уровень доверия на основе confidence-оценок'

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
        <p className="text-xs font-medium border-t border-border/50 pt-1.5">
          Итого: {value}%
        </p>
      </TooltipContent>
    </Tooltip>
  )
}
