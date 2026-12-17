// Figma: "Salones similares libres" y "Completa tu fiesta". Salen de la búsqueda real.
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { useFavoritos } from '@/features/favorites'
import {
  aFicha,
  CATEGORIAS,
  libresDeCategoria,
  type Categoria,
  type Resultado,
} from '@/features/search'
import { ProviderCard } from '@/shared/components'
import { formatDayMonth, formatMoney } from '@/shared/lib/formato'
import s from './ficha.module.css'

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

type Tarjeta = Resultado & { categoria: Categoria }

export function Sugeridos({
  categoria,
  fecha,
  excepto,
}: {
  categoria: Categoria
  fecha: string
  excepto: string
}) {
  const { client } = useAuth()
  const { esFavorito, alternar } = useFavoritos()
  const [filas, setFilas] = useState<{ similares: Tarjeta[]; otros: Tarjeta[] }>()

  useEffect(() => {
    let activo = true
    const libres = async (c: Categoria) =>
      (await libresDeCategoria(client, c, fecha))
        .filter((p) => p.provider_id !== excepto)
        .map((p) => ({ ...p, categoria: c }))
    const otras = CATEGORIAS.map((c) => c.slug).filter((c) => c !== categoria)
    Promise.all([libres(categoria), ...otras.map(libres)]).then(
      ([similares, ...resto]) =>
        activo &&
        setFilas({
          similares: similares.slice(0, 5),
          // Uno de cada categoría.
          otros: resto.flatMap((r) => r.slice(0, 1)).slice(0, 5),
        }),
      // Si fallan, la ficha se ve igual sin sugerencias.
      () => {},
    )
    return () => {
      activo = false
    }
  }, [client, categoria, fecha, excepto])

  if (!filas) return null
  const nombre = CATEGORIAS.find((c) => c.slug === categoria)!.libres
  const secciones = [
    [`Más ${nombre.toLowerCase()} el ${formatDayMonth(fecha)}`, filas.similares],
    [`Completa tu fiesta con lo libre el ${formatDayMonth(fecha)}`, filas.otros],
  ] as const

  return (
    <>
      {secciones.map(
        ([titulo, tarjetas]) =>
          tarjetas.length > 0 && (
            <section key={titulo} className={s.sugeridos}>
              <h2>{titulo}</h2>
              <ul>
                {tarjetas.map((p) => (
                  <li key={p.service_id}>
                    <ProviderCard
                      name={p.name}
                      business={p.business}
                      detail={[p.capacity_max && `Hasta ${p.capacity_max} invitados`, p.colonia]
                        .filter(Boolean)
                        .join(' · ')}
                      href={aFicha(
                        p.slug,
                        { categoria: p.categoria, fecha, invitados: null },
                        p.service_id,
                      )}
                      price={
                        p.price_from === null
                          ? 'consultar'
                          : formatMoney(p.price_from, { cents: false })
                      }
                      unit={UNIDAD[p.price_unit ?? 'fijo']}
                      rating={p.rating_avg === null ? undefined : Number(p.rating_avg)}
                      photo={p.photo ?? undefined}
                      premium={p.premium}
                      favorite={esFavorito(p.provider_id)}
                      onToggleFavorite={() =>
                        alternar({ id: p.provider_id, name: p.business, photo: p.photo })
                      }
                    />
                  </li>
                ))}
              </ul>
            </section>
          ),
      )}
    </>
  )
}
