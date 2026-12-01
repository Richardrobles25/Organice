import { useEffect, useRef, useState } from 'react'
import { Calendar, monthWeeks, toIsoDay, type DayStatus } from '@/shared/components'
import { formatDate, todayIn } from '@/shared/lib/formato'
import { IconoCampo } from './inicio/iconos'
import s from './search.module.css'

type Props = { id: string; valor: string; onCambio: (fecha: string) => void; error?: boolean }

/** Campo "¿Cuándo?": muestra DD/MM/AAAA en cualquier dispositivo y abre un calendario. */
export function SelectorFecha({ id, valor, onCambio, error }: Props) {
  const hoy = todayIn()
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

  // Se puede elegir cualquier día de hoy en adelante; la disponibilidad se ve en los resultados.
  const dias: Record<string, DayStatus> = {}
  for (const dia of monthWeeks(mes.anio, mes.mes).flat()) {
    if (dia && toIsoDay(dia) >= hoy) dias[toIsoDay(dia)] = 'available'
  }

  return (
    <div className={s.campo} ref={caja}>
      <span className={s.icono}>
        <IconoCampo tipo="cuando" />
      </span>
      <span className={s.etiqueta} id={`${id}-etiqueta`}>
        ¿Cuándo?
      </span>
      <button
        type="button"
        id={id}
        className={s.valor}
        data-vacio={!valor}
        aria-expanded={abierto}
        aria-invalid={error || undefined}
        aria-labelledby={`${id}-etiqueta ${id}`}
        onClick={() => setAbierto((v) => !v)}
      >
        {valor ? formatDate(valor) : 'Elige la fecha'}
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
