import { useState } from 'react'
import { aFicha, type Categoria } from '@/features/search'
import { ProviderCard } from '@/shared/components'
import { formatDate, formatMoney } from '@/shared/lib/formato'
import { useFavoritos } from './almacen'
import type { Favorito } from './api'
import s from './favoritos.module.css'

// RF-026 · Tarjetas de una lista de favoritos (la propia o una compartida), con pestañas por
// categoría y, si se venía buscando una fecha, quién está libre ese día.

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

export function ListaFavoritos({ favoritos, fecha }: { favoritos: Favorito[]; fecha: string }) {
  const { esFavorito, alternar } = useFavoritos()
  const [categoria, setCategoria] = useState<string | null>(null)
  const [resaltar, setResaltar] = useState(true)

  const pestanas = [...new Map(favoritos.map((f) => [f.category_slug, f.category_name]))]
  const elegida = pestanas.some(([slug]) => slug === categoria) ? categoria : null
  const visibles = elegida ? favoritos.filter((f) => f.category_slug === elegida) : favoritos
  const diaCorto = fecha ? `${fecha.slice(8)}/${fecha.slice(5, 7)}` : ''

  return (
    <>
      <div className={s.filtros}>
        {pestanas.length > 1 && (
          <div className={s.pestanas} role="group" aria-label="Categorías">
            {[[null, 'Todos'] as const, ...pestanas].map(([slug, nombre]) => (
              <button
                key={slug ?? 'todos'}
                type="button"
                aria-pressed={slug === elegida}
                onClick={() => setCategoria(slug)}
              >
                {nombre}{' '}
                <span>
                  {slug
                    ? favoritos.filter((f) => f.category_slug === slug).length
                    : favoritos.length}
                </span>
              </button>
            ))}
          </div>
        )}
        {fecha && (
          <label className={s.interruptor}>
            <input
              type="checkbox"
              role="switch"
              checked={resaltar}
              onChange={(e) => setResaltar(e.target.checked)}
            />
            <span aria-hidden="true" />
            Resaltar los libres el {formatDate(fecha)}
          </label>
        )}
      </div>

      <ul className={s.rejilla}>
        {visibles.map((f, i) => (
          <li key={f.provider_id} style={{ '--i': Math.min(i, 9) } as never}>
            <ProviderCard
              name={f.name}
              detail={[
                f.capacity_max ? `Hasta ${f.capacity_max} invitados` : f.category_name,
                f.colonia,
              ]
                .filter(Boolean)
                .join(' · ')}
              href={aFicha(f.slug, {
                categoria: f.category_slug as Categoria,
                fecha,
                invitados: null,
              })}
              price={
                f.price_from === null ? 'consultar' : formatMoney(f.price_from, { cents: false })
              }
              unit={UNIDAD[f.price_unit ?? 'fijo']}
              rating={f.rating_avg === null ? undefined : Number(f.rating_avg)}
              premium={f.premium}
              photo={f.photo ?? undefined}
              favorite={esFavorito(f.provider_id)}
              onToggleFavorite={() => alternar({ id: f.provider_id, name: f.name, photo: f.photo })}
              status={
                resaltar && f.is_free !== null
                  ? {
                      label: `${f.is_free ? 'Libre' : 'Ocupado'} el ${diaCorto}`,
                      muted: !f.is_free,
                    }
                  : undefined
              }
            />
          </li>
        ))}
      </ul>
    </>
  )
}
