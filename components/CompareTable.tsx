'use client'
import { useState, useMemo } from 'react'
import { Card, CardHeader, CardContent } from '@/components/ui/card'
import { ExternalLink } from 'lucide-react'
import type { Supplier, Field } from '@/lib/types'

type SortKey = 'completeness' | 'trust'

interface Props {
  suppliers: Supplier[]
}

function CellValue({ field }: { field: Field<unknown> }) {
  if (field.value === null || field.value === undefined) {
    return <span className="text-muted-foreground/35 text-xs italic">—</span>
  }
  const v = Array.isArray(field.value)
    ? (field.value as string[]).join(', ')
    : String(field.value)
  return (
    <span className="text-sm">
      {v}
      {field.sourceUrl && (
        <a href={field.sourceUrl} target="_blank" rel="noopener noreferrer"
          className="ml-1 text-muted-foreground/40 hover:text-primary inline-flex items-center">
          <ExternalLink className="h-3 w-3" />
        </a>
      )}
    </span>
  )
}

type RowDef = { label: string; render: (s: Supplier) => React.ReactNode }

const ROWS: RowDef[] = [
  { label: 'Регион', render: s => <CellValue field={s.region} /> },
  { label: 'Телефон', render: s => <CellValue field={s.contacts.phone} /> },
  { label: 'Email', render: s => <CellValue field={s.contacts.email} /> },
  { label: 'МОЗ', render: s => <CellValue field={s.moq} /> },
  { label: 'Цена', render: s => <CellValue field={s.price} /> },
  { label: 'Сертификаты', render: s => <CellValue field={s.certifications} /> },
  { label: 'Доставка', render: s => <CellValue field={s.delivery} /> },
  {
    label: 'Полнота', render: s => (
      <span className={`text-sm font-medium tabular-nums ${s.completeness >= 70 ? 'text-green-400' : s.completeness >= 40 ? 'text-yellow-400' : 'text-muted-foreground'}`}>
        {s.completeness}%
      </span>
    ),
  },
  {
    label: 'Доверие', render: s => (
      <span className={`text-sm font-medium tabular-nums ${s.trust >= 60 ? 'text-green-400' : s.trust >= 30 ? 'text-yellow-400' : 'text-muted-foreground'}`}>
        {s.trust}%
      </span>
    ),
  },
]

export default function CompareTable({ suppliers }: Props) {
  const [sort, setSort] = useState<SortKey>('completeness')
  const [filterRegion, setFilterRegion] = useState('')
  const [filterCerts, setFilterCerts] = useState(false)
  const [filterContacts, setFilterContacts] = useState(false)

  const regions = useMemo(
    () => [...new Set(suppliers.map(s => s.region.value).filter(Boolean))] as string[],
    [suppliers]
  )

  const filtered = useMemo(() => {
    return suppliers
      .filter(s => !filterRegion || s.region.value === filterRegion)
      .filter(s => !filterCerts || (s.certifications.value && s.certifications.value.length > 0))
      .filter(s => !filterContacts || (s.contacts.phone.value || s.contacts.email.value))
      .sort((a, b) => sort === 'completeness' ? b.completeness - a.completeness : b.trust - a.trust)
  }, [suppliers, sort, filterRegion, filterCerts, filterContacts])

  return (
    <Card>
      <CardHeader className="pb-3 pt-4 px-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <span className="text-sm font-medium">Сравнение ({filtered.length} / {suppliers.length})</span>
          <div className="flex items-center gap-3 flex-wrap">
            {/* Region filter */}
            {regions.length > 1 && (
              <select
                value={filterRegion}
                onChange={e => setFilterRegion(e.target.value)}
                className="text-xs bg-secondary border border-border rounded px-2 py-1 text-muted-foreground"
              >
                <option value="">Все регионы</option>
                {regions.map(r => <option key={r} value={r}>{r}</option>)}
              </select>
            )}
            {/* Certs filter */}
            <label className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={filterCerts}
                onChange={e => setFilterCerts(e.target.checked)}
                className="rounded"
              />
              Только с сертификатами
            </label>
            {/* Contacts filter */}
            <label className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground">
              <input
                type="checkbox"
                checked={filterContacts}
                onChange={e => setFilterContacts(e.target.checked)}
                className="rounded"
              />
              Только с контактами
            </label>
            {/* Sort */}
            <select
              value={sort}
              onChange={e => setSort(e.target.value as SortKey)}
              className="text-xs bg-secondary border border-border rounded px-2 py-1 text-muted-foreground"
            >
              <option value="completeness">По полноте</option>
              <option value="trust">По доверию</option>
            </select>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-5 pb-5 overflow-x-auto">
        {filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">
            Нет поставщиков, соответствующих фильтрам
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left text-xs text-muted-foreground pb-2 pr-4 font-normal w-28">Поле</th>
                {filtered.map(s => (
                  <th key={s.id} className="text-left text-xs text-foreground pb-2 px-3 font-medium min-w-[160px]">
                    {s.name.value ?? 'Поставщик'}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map(row => (
                <tr key={row.label} className="border-b border-border/40">
                  <td className="py-2 pr-4 text-xs text-muted-foreground whitespace-nowrap">{row.label}</td>
                  {filtered.map(s => (
                    <td key={s.id} className="py-2 px-3 max-w-[200px]">{row.render(s)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  )
}
