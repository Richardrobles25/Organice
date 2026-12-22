import { fotoChica } from '@/shared/lib/archivos'
import { formatMoney } from '@/shared/lib/formato'
import type { OpcionPaquete } from './api'
import s from './Reservas.module.css'

// RF-063 · Paquetes: al apartar un servicio se le pueden sumar otros del mismo negocio (el salón con su
// mobiliario) con el descuento que puso el proveedor. Todo queda en una sola reserva.

const dinero = (n: number) => formatMoney(n, { cents: false })

export function ElegirPaquete({
  opciones,
  juntos,
  onCambio,
  celular,
}: {
  opciones: OpcionPaquete[]
  juntos: OpcionPaquete[]
  onCambio: (ids: string[]) => void
  celular?: boolean
}) {
  if (!opciones.length) return null
  const elegidos = juntos.map((o) => o.servicio)
  return (
    <section className={celular ? s.paqueteCelular : s.tarjeta} aria-labelledby="paquete">
      <h2 id="paquete">Apártalo junto y ahorra</h2>
      <p className={s.nota}>
        Son del mismo proveedor. Quedan en una sola reserva: se paga, se cambia de fecha y se
        cancela todo junto.
      </p>
      {opciones.map((o) => (
        <label key={o.servicio} className={s.opcion} data-apagada={!o.libre || undefined}>
          <input
            type="checkbox"
            checked={elegidos.includes(o.servicio)}
            disabled={!o.libre}
            onChange={(e) =>
              onCambio(
                e.target.checked
                  ? [...elegidos, o.servicio]
                  : elegidos.filter((x) => x !== o.servicio),
              )
            }
          />
          {o.foto && <img className={s.fotoPaquete} src={fotoChica(o.foto)} alt="" />}
          <span>
            <strong>
              {o.nombre} · {dinero(o.precio)}
            </strong>
            {o.motivo ?? `${o.categoria}. Con ${o.descuento} % menos en los dos.`}
          </span>
        </label>
      ))}
    </section>
  )
}
