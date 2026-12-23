import { formatMoney } from '@/shared/lib/formato'
import type { ExtraElegido, OpcionExtra } from './api'
import s from './Extras.module.css'

// RF-063 · Cargos extra: lo que el proveedor ofrece aparte con precio fijo ("Hora extra, $800"). El
// cliente los agrega en la página del servicio o al apartar, y se suman al total.

const dinero = (n: number) => formatMoney(n, { cents: false })

export function ElegirExtras({
  opciones,
  elegidos,
  onCambio,
  className,
  soloVer,
}: {
  opciones: OpcionExtra[]
  elegidos: ExtraElegido[]
  /** Cuántos quiere de ese extra; 0 lo quita. */
  onCambio?: (id: string, cantidad: number) => void
  className?: string
  /** Por qué aquí no se pueden agregar: se ven sin botón. */
  soloVer?: string
}) {
  if (!opciones.length) return null
  return (
    <section className={className} aria-labelledby="extras">
      <h2 id="extras">{soloVer ? 'Extras de este servicio' : 'Extras que puedes agregar'}</h2>
      <p className={s.nota}>
        {soloVer ?? 'Son opcionales. Se suman al total y quedan en la misma reserva.'}
      </p>
      <ul className={s.lista}>
        {opciones.map((o) => {
          const cantidad = elegidos.find((x) => x.id === o.id)?.cantidad ?? 0
          return (
            <li key={o.id} data-elegido={cantidad > 0 || undefined}>
              <span className={s.datos}>
                <strong>{o.nombre}</strong>
                {dinero(o.precio)}
                {o.maximo > 1 ? ` cada uno, hasta ${o.maximo}` : ''}
              </span>
              {soloVer ? null : cantidad === 0 ? (
                <button
                  type="button"
                  className={s.boton}
                  aria-label={`Agregar ${o.nombre}`}
                  onClick={() => onCambio?.(o.id, 1)}
                >
                  Agregar
                </button>
              ) : o.maximo === 1 ? (
                <button
                  type="button"
                  className={s.boton}
                  data-puesto
                  aria-label={`Quitar ${o.nombre}`}
                  onClick={() => onCambio?.(o.id, 0)}
                >
                  Quitar
                </button>
              ) : (
                <span className={s.cuantos} role="group" aria-label={`Cuántos de ${o.nombre}`}>
                  <button
                    type="button"
                    aria-label={cantidad === 1 ? `Quitar ${o.nombre}` : `Uno menos de ${o.nombre}`}
                    onClick={() => onCambio?.(o.id, cantidad - 1)}
                  >
                    −
                  </button>
                  <span aria-live="polite">{cantidad}</span>
                  <button
                    type="button"
                    aria-label={`Uno más de ${o.nombre}`}
                    disabled={cantidad >= o.maximo}
                    onClick={() => onCambio?.(o.id, cantidad + 1)}
                  >
                    +
                  </button>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
