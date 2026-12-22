import { useState } from 'react'
import { AltoSuave } from '@/features/provider/calendar/AltoSuave'
import type { HorasLibres } from './api'
import { diaCorto } from './textos'
import s from './visitas.module.css'

/** Los días y horas en que se puede visitar el lugar. */
export function ElegirHora({
  libres,
  error,
  elegida,
  onElegir,
}: {
  libres: HorasLibres | null | undefined
  error?: boolean
  elegida?: string
  onElegir: (inicio: string) => void
}) {
  const [eleccion, setDia] = useState<string>()
  const dia = eleccion ?? elegida?.slice(0, 10) ?? libres?.dias[0]?.dia

  if (error) return <p className={s.nota}>No pudimos ver las horas. Revisa tu internet.</p>
  if (libres === undefined)
    return (
      <div className={s.dias} aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className={s.diaCargando} />
        ))}
      </div>
    )
  if (!libres) return null
  if (libres.dias.length === 0)
    return <p className={s.nota}>No hay horas libres en los próximos 30 días.</p>

  const horas = libres.dias.find((d) => d.dia === dia)?.horas ?? []
  return (
    <div className={s.elegir}>
      <div className={s.dias} role="group" aria-label="Día">
        {libres.dias.map((d) => {
          const c = diaCorto(d.dia)
          return (
            <button
              key={d.dia}
              type="button"
              className={s.dia}
              aria-pressed={d.dia === dia}
              onClick={() => setDia(d.dia)}
            >
              <small>{c.semana}</small>
              <strong>{c.numero}</strong>
              <small>{c.mes}</small>
            </button>
          )
        })}
      </div>
      <AltoSuave>
        <div key={dia} className={s.horas} role="group" aria-label="Hora">
          {horas.map((h) => {
            const inicio = `${dia}T${h}`
            return (
              <button
                key={h}
                type="button"
                className={s.hora}
                aria-pressed={inicio === elegida}
                onClick={() => onElegir(inicio)}
              >
                {h}
              </button>
            )
          })}
        </div>
      </AltoSuave>
    </div>
  )
}
