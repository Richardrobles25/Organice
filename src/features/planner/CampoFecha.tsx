import { useEffect, useId, useRef, useState } from 'react'
import { Calendar, monthWeeks, toIsoDay, type DayStatus } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import s from './armador.module.css'

type Props = { valor: string; hoy: string; onCambio: (fecha: string) => void; etiqueta?: string }

/** Campo "Fecha" del armador: abre el calendario de ORGANICE (en español, de mañana en adelante). */
export function CampoFecha({ valor, hoy, onCambio, etiqueta = 'Fecha' }: Props) {
  const id = useId()
  const [abierto, setAbierto] = useState(false)
  const [mes, setMes] = useState(() => {
    const [a, m] = (valor || hoy).split('-').map(Number)
    return { anio: a, mes: m - 1 }
  })
  const caja = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false)
    }
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierto])

  const dias: Record<string, DayStatus> = {}
  for (const dia of monthWeeks(mes.anio, mes.mes).flat()) {
    if (dia && toIsoDay(dia) > hoy) dias[toIsoDay(dia)] = 'available'
  }

  return (
    <div className={s.campo} ref={caja}>
      <span id={`${id}-etiqueta`}>{etiqueta}</span>
      <button
        type="button"
        className={s.fecha}
        data-vacio={!valor}
        aria-expanded={abierto}
        aria-labelledby={`${id}-etiqueta ${id}-valor`}
        onClick={() => setAbierto((v) => !v)}
      >
        <span id={`${id}-valor`}>{valor ? formatDate(valor) : 'Elige la fecha'}</span>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {abierto && (
        <div className={s.calendario} role="dialog" aria-label="Elegir fecha">
          <Calendar
            year={mes.anio}
            month={mes.mes}
            days={dias}
            showStatus={false}
            selected={valor ? { from: valor, to: valor } : undefined}
            onMonthChange={(anio, m) => setMes({ anio, mes: m })}
            onSelect={(fecha) => {
              onCambio(fecha)
              setAbierto(false)
            }}
          />
        </div>
      )}
    </div>
  )
}
