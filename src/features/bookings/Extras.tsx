import { Select } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import type { ExtraElegido, OpcionExtra } from './api'
import s from './Reservas.module.css'

// RF-063 · Cargos extra: lo que el proveedor ofrece aparte con precio fijo ("Hora extra, $800"). El
// cliente los agrega al apartar y se suman al total.

const dinero = (n: number) => formatMoney(n, { cents: false })

export function ElegirExtras({
  opciones,
  elegidos,
  onCambio,
  celular,
}: {
  opciones: OpcionExtra[]
  elegidos: ExtraElegido[]
  /** Cuántos quiere de ese extra; 0 lo quita. */
  onCambio: (id: string, cantidad: number) => void
  celular?: boolean
}) {
  if (!opciones.length) return null
  return (
    <section className={celular ? s.paqueteCelular : s.tarjeta} aria-labelledby="extras">
      <h2 id="extras">Agrega extras</h2>
      <p className={s.nota}>Son opcionales. Se suman al total y quedan en la misma reserva.</p>
      {opciones.map((o) => {
        const cantidad = elegidos.find((x) => x.id === o.id)?.cantidad ?? 0
        return (
          <div key={o.id} className={s.extra} data-elegido={cantidad > 0 || undefined}>
            <label>
              <input
                type="checkbox"
                checked={cantidad > 0}
                onChange={(e) => onCambio(o.id, e.target.checked ? 1 : 0)}
              />
              <span>
                <strong>{o.nombre}</strong>
                {dinero(o.precio)}
                {o.maximo > 1 ? ' cada uno' : ''}
              </span>
            </label>
            {cantidad > 0 && o.maximo > 1 && (
              <div className={s.extraCuantos}>
                <Select
                  variante="compacto"
                  aria-label={`Cuántos de ${o.nombre}`}
                  value={String(cantidad)}
                  options={Array.from({ length: o.maximo }, (_, i) => ({
                    value: String(i + 1),
                    label: String(i + 1),
                  }))}
                  onChange={(v) => onCambio(o.id, Number(v))}
                />
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}
