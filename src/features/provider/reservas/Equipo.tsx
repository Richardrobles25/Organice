import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { formatDate, formatTime } from '@/shared/lib/formato'
import { leerEquipoEvento, type DetalleReservaProveedor, type EquipoEvento } from './api'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Equipo del evento, etapa 1 (RF-125): los demás proveedores apartados de la misma
// fiesta. Solo aparece cuando hay más de uno. El chat entre ellos llega con el bloque A5.

export function Equipo({ r, celular }: { r: DetalleReservaProveedor; celular?: boolean }) {
  const { client } = useAuth()
  const [equipo, setEquipo] = useState<EquipoEvento | null>(null)
  useEffect(() => {
    let vigente = true
    // Es un extra de la reserva: si falla, el resto de la pantalla sigue igual.
    leerEquipoEvento(client, r.id).then(
      (e) => vigente && setEquipo(e),
      () => vigente && setEquipo(null),
    )
    return () => {
      vigente = false
    }
    // Con otra fecha o turno pueden cambiar el salón que me toca y los días.
  }, [client, r.id, r.status, r.inicio])
  if (!equipo) return null

  const z = { timeZone: equipo.zona }
  const { lugar } = equipo
  const donde = !lugar
    ? null
    : lugar.esMio
      ? 'La fiesta es en tu salón'
      : `La fiesta es en ${[lugar.nombre, lugar.colonia].filter(Boolean).join(', ')}`
  const otroDia = lugar && lugar.dia !== equipo.miDia ? `el ${formatDate(lugar.dia)}` : null
  const contexto = [
    [donde, otroDia].filter(Boolean).join(' '),
    equipo.invitados ? `${equipo.invitados} invitados` : null,
  ]
    .filter(Boolean)
    .join(' · ')

  const lista = (
    <ul className={s.equipo}>
      {equipo.proveedores.map((p) => (
        <li key={p.id}>
          <div>
            <strong>{p.negocio}</strong>
            <span>
              {p.categoria} · {p.servicio}
            </span>
          </div>
          <div>
            <strong>
              {formatTime(p.inicio, z)} a {formatTime(p.fin, z)}
            </strong>
            <span>
              {[p.turno, p.dia === equipo.miDia ? null : formatDate(p.dia)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
        </li>
      ))}
    </ul>
  )

  if (celular)
    return (
      <>
        <h2 className={s.etiqueta}>Equipo del evento</h2>
        <div className={s.grupo}>
          {contexto && <p className={s.equipoContexto}>{contexto}</p>}
          {lista}
        </div>
      </>
    )
  return (
    <section className={s.tarjeta} aria-labelledby="equipo-evento">
      <h2 id="equipo-evento">Equipo del evento</h2>
      {contexto && <p className={s.atenuado}>{contexto}</p>}
      {lista}
    </section>
  )
}
