import { Barras, EstrellasFijas, TEMAS_CLIENTE } from '@/features/reviews'
import { formatMonthYear, formatNumber } from '@/shared/lib/formato'
import type { ClienteDeReserva } from './api'
import s from './ReservasProveedor.module.css'

// Bloque A6 · La reputación del cliente para el proveedor (RF-071, RF-120). La antigüedad y los
// eventos se ven desde que aparta; el promedio, los temas y los comentarios, con el anticipo pagado.
// Nunca se dice qué negocio escribió cada comentario.

/** `diciembre 2026` del mes que manda la base (AAAA-MM). */
const mes = (cuando: string) => formatMonthYear(`${cuando}-01`)

export function HistorialCliente({ c, pagado }: { c: ClienteDeReserva; pagado: boolean }) {
  if (!pagado || c.calificaciones == null) return null
  if (!c.calificaciones)
    return (
      <p className={s.atenuado}>
        Todavía nadie lo califica. Podrás hacerlo cuando termine el evento.
      </p>
    )
  return (
    <div className={s.reputacion}>
      <p>
        <strong>{formatNumber(c.promedio ?? 0, 1)} de 5</strong>{' '}
        <span className={s.atenuado}>
          {c.calificaciones} {c.calificaciones === 1 ? 'calificación' : 'calificaciones'}
        </span>
      </p>
      {c.temas && (
        <Barras
          titulo="Promedio de cada tema"
          anchas
          filas={TEMAS_CLIENTE.filter(([k]) => c.temas![k] != null).map(([k, nombre]) => ({
            nombre,
            parte: c.temas![k]! / 5,
            dato: formatNumber(c.temas![k]!, 1),
          }))}
        />
      )}
      {!!c.comentarios?.length && (
        <>
          <h4>Lo que dicen otros proveedores</h4>
          <ul>
            {c.comentarios.map((x, i) => (
              <li key={i}>
                <span>
                  <EstrellasFijas valor={x.estrellas} />
                  <small className={s.atenuado}>{mes(x.cuando)}</small>
                </span>
                <p>{x.texto}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
