'use client'
import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  ExternalLink, Phone, Mail,
  Package, DollarSign, Award, Truck, Star, TrendingDown, ShieldCheck, ShieldAlert,
} from 'lucide-react'
import type { Supplier, Field } from '@/lib/types'
import LetterDialog from './LetterDialog'
import NegotiationDialog from './NegotiationDialog'
import TrustBadge from './TrustBadge'

type FieldType = 'phone' | 'email' | 'default'

interface FieldRowProps {
  field: Field<unknown>
  label: string
  icon: React.ReactNode
  type?: FieldType
}

function makeHref(value: string, type: FieldType): string | null {
  if (type === 'phone') return `tel:${value.replace(/\s/g, '')}`
  if (type === 'email') return `mailto:${value}`
  return null
}

function FieldRow({ field, label, icon, type = 'default' }: FieldRowProps) {
  const isEmpty = field.value === null || field.value === undefined
  const displayValue = isEmpty
    ? null
    : Array.isArray(field.value)
      ? (field.value as string[]).join(', ')
      : String(field.value)

  const href = displayValue ? makeHref(displayValue, type) : null

  return (
    <div className="flex items-start gap-1.5 text-sm min-w-0">
      <span className={`mt-0.5 flex-shrink-0 ${isEmpty ? 'text-muted-foreground/30' : 'text-muted-foreground'}`}>
        {icon}
      </span>
      <div className="flex-1 min-w-0 truncate">
        <span className="text-xs text-muted-foreground">{label}:</span>
        {isEmpty ? (
          <span className="ml-1 text-muted-foreground/35 italic text-xs">не найдено</span>
        ) : (
          <>
            {href ? (
              <a href={href} className="ml-1 text-foreground hover:text-primary transition-colors truncate">
                {displayValue}
              </a>
            ) : (
              <span className="ml-1 text-foreground truncate">{displayValue}</span>
            )}
            {field.confidence === 1 && (
              <span className="ml-1 text-muted-foreground/40 text-xs" title="Выведено косвенно">~</span>
            )}
            {field.confidence === 0 && (
              <span className="ml-1 text-yellow-500/60 text-xs" title="Достоверность не подтверждена">⚠</span>
            )}
            {field.sourceUrl && (
              <a
                href={field.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-1 inline-flex items-center text-muted-foreground/40 hover:text-primary transition-colors"
              >
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </>
        )}
      </div>
    </div>
  )
}

interface Props {
  supplier: Supplier
  isShortlisted: boolean
  onToggleShortlist: () => void
  query: string
}

interface EgrulData {
  found: boolean
  active?: boolean
  inn?: string
  name?: string
}

export default function SupplierCard({ supplier, isShortlisted, onToggleShortlist, query }: Props) {
  const [showLetter, setShowLetter] = useState(false)
  const [showNegotiation, setShowNegotiation] = useState(false)
  const [egrul, setEgrul] = useState<EgrulData | null>(null)

  // Auto-check ЕГРЮЛ when supplier has a name
  useEffect(() => {
    if (!supplier.name.value) return
    fetch('/api/egrul', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: supplier.name.value }),
    })
      .then(r => r.json())
      .then((d: EgrulData) => setEgrul(d))
      .catch(() => {})
  }, [supplier.name.value])

  return (
    <>
      <Card className={`transition-colors ${isShortlisted ? 'border-primary/40 bg-primary/5' : ''}`}>
        <CardHeader className="pb-3 pt-4 px-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 flex-1 min-w-0">
              <Checkbox checked={isShortlisted} onCheckedChange={onToggleShortlist} className="mt-0.5 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-medium">
                    {supplier.name.value ?? 'Без названия'}
                    {supplier.name.sourceUrl && (
                      <a href={supplier.name.sourceUrl} target="_blank" rel="noopener noreferrer" className="ml-1 text-muted-foreground/40 hover:text-primary">
                        <ExternalLink className="h-3 w-3 inline" />
                      </a>
                    )}
                  </h3>
                  {supplier.recommendation && (
                    <Badge className="text-xs bg-amber-500/20 text-amber-400 border-amber-400/30">
                      <Star className="h-3 w-3 mr-1" />Рекомендован
                    </Badge>
                  )}
                  {/* ЕГРЮЛ badge */}
                  {egrul?.found && (
                    <Badge className={`text-xs ${egrul.active ? 'bg-green-500/20 text-green-400 border-green-400/30' : 'bg-red-500/20 text-red-400 border-red-400/30'}`}>
                      {egrul.active ? <ShieldCheck className="h-3 w-3 mr-1" /> : <ShieldAlert className="h-3 w-3 mr-1" />}
                      {egrul.active ? `ЕГРЮЛ · ${egrul.inn}` : 'Ликвидирована'}
                    </Badge>
                  )}
                </div>
                {supplier.region.value && (
                  <p className="text-xs text-muted-foreground mt-0.5">{supplier.region.value}</p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 flex-shrink-0">
              <TrustBadge supplier={supplier} type="completeness" />
              <TrustBadge supplier={supplier} type="trust" />
            </div>
          </div>
        </CardHeader>

        <CardContent className="px-5 pb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
            <FieldRow field={supplier.contacts.phone} label="Телефон" icon={<Phone className="h-3.5 w-3.5" />} type="phone" />
            <FieldRow field={supplier.contacts.email} label="Email" icon={<Mail className="h-3.5 w-3.5" />} type="email" />
            <FieldRow field={supplier.moq} label="МОЗ" icon={<Package className="h-3.5 w-3.5" />} />
            <FieldRow field={supplier.price} label="Цена" icon={<DollarSign className="h-3.5 w-3.5" />} />
            <FieldRow field={supplier.certifications} label="Сертификаты" icon={<Award className="h-3.5 w-3.5" />} />
            <FieldRow field={supplier.delivery} label="Доставка" icon={<Truck className="h-3.5 w-3.5" />} />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex gap-1 flex-wrap">
              {supplier.sources.slice(0, 3).map((s) => {
                let hostname = s.url
                try { hostname = new URL(s.url).hostname.replace('www.', '') } catch {}
                return (
                  <a
                    key={s.url}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={s.title}
                    className="text-xs text-muted-foreground/40 hover:text-primary border border-border/30 rounded px-2 py-0.5 hover:border-border transition-colors truncate max-w-[130px]"
                  >
                    {hostname}
                  </a>
                )
              })}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowLetter(true)}
              className="text-xs h-7 flex-shrink-0"
            >
              <Mail className="h-3 w-3 mr-1.5" />
              Письмо
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowNegotiation(true)}
              className="text-xs h-7 flex-shrink-0 text-primary/70 hover:text-primary"
            >
              <TrendingDown className="h-3 w-3 mr-1.5" />
              Тактика
            </Button>
          </div>
        </CardContent>
      </Card>

      {showLetter && (
        <LetterDialog supplier={supplier} query={query} onClose={() => setShowLetter(false)} />
      )}
      {showNegotiation && (
        <NegotiationDialog supplier={supplier} query={query} onClose={() => setShowNegotiation(false)} />
      )}
    </>
  )
}
