import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { formatMonthYear, formatNumber } from '@/shared/lib/formato'
import { leerMiReputacion, type Reputacion } from './api'
import s from './Resenas.module.css'

// RF-120 · Lo que el cliente ve de su propia reputación: su promedio, desde cuándo tiene cuenta y
// cuántos eventos lleva. Nunca los comentarios ni quién lo calificó.

export function MiReputacion() {
  const { client } = useAuth()
  const [r, setR] = useState<Reputacion | null>(null)
  useEffect(() => {
    let vigente = true
    leerMiReputacion(client).then(
      (d) => vigente && setR(d && 'eventos' in d ? d : null),
      // Es un dato de más: si falla, el perfil se ve sin él.
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])
  if (!r) return null
  return (
    <section className={s.miReputacion} aria-labelledby="mi-reputacion">
      <h2 id="mi-reputacion">Tu reputación</h2>
      <dl className={s.cifras}>
        <div>
          <dt>Tu calificación</dt>
          <dd>{r.promedio === null ? 'Sin calificar' : `${formatNumber(r.promedio, 1)} de 5`}</dd>
        </div>
        <div>
          <dt>Eventos completados</dt>
          <dd>{r.eventos}</dd>
        </div>
        {r.desde && (
          <div>
            <dt>En ORGANICE desde</dt>
            <dd>{formatMonthYear(r.desde)}</dd>
          </div>
        )}
      </dl>
      <p className={s.apoyo}>
        Los proveedores te califican después de cada evento. Ni tu calificación ni sus comentarios
        son públicos: solo los ven los proveedores a los que ya les pagaste un anticipo.
      </p>
    </section>
  )
}
