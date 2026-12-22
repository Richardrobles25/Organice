import { useState } from 'react'
import { Calendar, monthWeeks, toIsoDay, type DayStatus } from '@/shared/components'
import { formatDate, todayIn } from '@/shared/lib/formato'
import type { Resena } from './api'
import s from './perfil.module.css'

// RF-127 · Piezas del perfil que comparten la computadora y el teléfono.

/** Calendario de hoy en adelante; qué está libre se ve en cada servicio. */
export function ElegirDia({ fecha, onFecha }: { fecha: string; onFecha: (f: string) => void }) {
  const hoy = todayIn()
  const [mes, setMes] = useState(() => {
    const [a, m] = (fecha || hoy).split('-').map(Number)
    return { anio: a, mes: m - 1 }
  })
  const dias: Record<string, DayStatus> = {}
  for (const dia of monthWeeks(mes.anio, mes.mes).flat()) {
    if (dia && toIsoDay(dia) >= hoy) dias[toIsoDay(dia)] = 'available'
  }
  return (
    <Calendar
      year={mes.anio}
      month={mes.mes}
      days={dias}
      showStatus={false}
      selected={fecha ? { from: fecha, to: fecha } : undefined}
      onMonthChange={(anio, m) => setMes({ anio, mes: m })}
      onSelect={onFecha}
    />
  )
}

export function UnaResena({ r, negocio }: { r: Resena; negocio: string }) {
  return (
    <li className={s.resena}>
      <p className={s.quien}>
        <strong>{r.autor}</strong>
        <span>{r.estrellas} de 5</span>
      </p>
      <p className={s.deQue}>
        {r.servicio} · {formatDate(r.publicada)}
      </p>
      <p>{r.comentario}</p>
      {r.respuesta && (
        <blockquote className={s.respuesta}>
          <strong>Respuesta de {negocio}</strong>
          <p>{r.respuesta}</p>
        </blockquote>
      )}
    </li>
  )
}
