import type { OpcionRenta } from '@/features/bookings/api'
import { Select } from '@/shared/components'
import { formatDate, formatMoney } from '@/shared/lib/formato'
import type { Servicio } from './api'
import s from './ficha.module.css'

// RF-126 · Rentar varios días seguidos: con el primer día y el turno elegidos, se elige el último.

export function UltimoDia({
  servicio,
  opciones,
  fallo,
  dias,
  onDias,
}: {
  servicio: Servicio
  opciones: OpcionRenta[]
  fallo: boolean
  dias: number
  onDias: (dias: number) => void
}) {
  if (fallo)
    return (
      <p className={s.nota} role="alert">
        No pudimos revisar los días siguientes. Revisa tu internet y vuelve a elegir el turno.
      </p>
    )
  if (!opciones.length) return null
  if (opciones.length === 1)
    return (
      <p className={s.nota}>
        Desde esa fecha solo queda libre un día. Para rentar varios, elige otro primer día.
      </p>
    )
  const alcanza = opciones[opciones.length - 1].dias
  return (
    <div className={s.ultimoDia}>
      <label htmlFor="ultimo-dia">Último día</label>
      <Select
        id="ultimo-dia"
        value={dias}
        options={opciones.map((o) => ({
          value: o.dias,
          label:
            (o.dias === 1 ? 'Solo ese día' : `${formatDate(o.hasta)} · ${o.dias} días`) +
            ` · ${formatMoney(o.total, { cents: false })}` +
            (o.descuentoPct ? ` (${o.descuentoPct} % menos)` : ''),
        }))}
        onChange={onDias}
      />
      <p className={s.nota}>
        {dias > 1 &&
          'El lugar es tuyo todo ese tiempo, también las noches: puedes dejar tu montaje puesto. '}
        {alcanza < servicio.diasMax && `Desde esa fecha quedan libres ${alcanza} días seguidos.`}
      </p>
    </div>
  )
}
