'use client'
import { useEffect, useRef } from 'react'
import type { Supplier } from '@/lib/types'

// Russian city → [lat, lon] lookup
const CITY_COORDS: Record<string, [number, number]> = {
  'москва': [55.7558, 37.6173],
  'санкт-петербург': [59.9311, 30.3609],
  'спб': [59.9311, 30.3609],
  'петербург': [59.9311, 30.3609],
  'екатеринбург': [56.8389, 60.6057],
  'новосибирск': [54.9885, 82.9207],
  'казань': [55.7964, 49.1088],
  'краснодар': [45.0448, 38.9760],
  'нижний новгород': [56.2965, 43.9361],
  'самара': [53.2038, 50.1502],
  'уфа': [54.7388, 55.9721],
  'ростов-на-дону': [47.2357, 39.7015],
  'омск': [54.9885, 73.3242],
  'челябинск': [55.1644, 61.4368],
  'красноярск': [56.0153, 92.8932],
  'воронеж': [51.6720, 39.1843],
  'пермь': [58.0105, 56.2502],
  'волгоград': [48.7194, 44.5018],
  'саратов': [51.5462, 46.0086],
  'тюмень': [57.1553, 65.5618],
  'домодедово': [55.4416, 37.8017],
  'подмосковье': [55.7558, 37.6173],
  'московская обл': [55.7558, 37.6173],
}

function getCoords(region: string | null): [number, number] | null {
  if (!region) return null
  const lower = region.toLowerCase()
  for (const [city, coords] of Object.entries(CITY_COORDS)) {
    if (lower.includes(city)) return coords
  }
  return null
}

interface Props {
  suppliers: Supplier[]
  onSelect: (supplier: Supplier) => void
}

export default function SupplierMap({ suppliers, onSelect }: Props) {
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstanceRef = useRef<import('leaflet').Map | null>(null)

  const mapped = suppliers
    .map(s => ({ supplier: s, coords: getCoords(s.region.value) }))
    .filter((x): x is { supplier: Supplier; coords: [number, number] } => x.coords !== null)

  useEffect(() => {
    if (!mapRef.current || mapInstanceRef.current) return

    import('leaflet').then(L => {
      // Fix default marker icons
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      delete (L.Icon.Default.prototype as any)._getIconUrl
      L.Icon.Default.mergeOptions({
        iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
        iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
        shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
      })

      const map = L.map(mapRef.current!).setView([62, 85], 3)
      mapInstanceRef.current = map

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap',
      }).addTo(map)

      mapped.forEach(({ supplier, coords }) => {
        const popup = `
          <div style="min-width:180px">
            <strong>${supplier.name.value ?? 'Поставщик'}</strong><br/>
            <small>${supplier.region.value ?? ''}</small><br/>
            ${supplier.contacts.phone.value ? `📞 ${supplier.contacts.phone.value}<br/>` : ''}
            ${supplier.price.value ? `💰 ${supplier.price.value}<br/>` : ''}
            <a href="${supplier.website.value ?? '#'}" target="_blank" style="color:#3b82f6">Сайт →</a>
          </div>`

        L.marker(coords)
          .addTo(map)
          .bindPopup(popup)
          .on('click', () => onSelect(supplier))
      })
    })

    return () => {
      mapInstanceRef.current?.remove()
      mapInstanceRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (mapped.length === 0) {
    return (
      <div className="h-64 flex items-center justify-center border border-border rounded-lg text-sm text-muted-foreground">
        Нет поставщиков с определённым регионом
      </div>
    )
  }

  return (
    <div className="relative">
      <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
      <div ref={mapRef} className="h-72 rounded-lg border border-border z-0" />
      <div className="absolute top-2 right-2 bg-card/90 text-xs text-muted-foreground px-2 py-1 rounded z-[999]">
        {mapped.length} из {suppliers.length} на карте
      </div>
    </div>
  )
}
