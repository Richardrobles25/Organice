import { formatDate, formatMoney } from '@/shared/lib/formato'
import { nombreCambio, type CambioPrecio } from '@/shared/lib/tarifas'
import {
  nombreExtra,
  totalExtras,
  type ExtraElegido,
  type OpcionPaquete,
  type OpcionRenta,
} from './api'

const dinero = (n: number) => formatMoney(n, { cents: false })
const conSigno = (n: number) => `${n < 0 ? '−' : '+'}${dinero(Math.abs(n))}`

/** Los renglones de la cuenta, de lo que cuesta cada cosa al total. */
export function conceptos({
  nombre,
  renta,
  cuantos,
  seguidos,
  solo,
  juntos = [],
  extras,
  total,
  cambios = [],
  veces = 1,
}: {
  /** El del servicio. */
  nombre: string
  /** RF-126 · La opción de varios días seguidos, si eligió más de uno. */
  renta?: OpcionRenta | null
  cuantos: number
  seguidos: number
  /** El servicio sin el paquete, ya con su descuento por días. */
  solo: number
  juntos?: OpcionPaquete[]
  extras: ExtraElegido[]
  total: number
  /** RF-062 · Los días que no cuestan el precio normal: se dice cuánto sube o baja y por qué. */
  cambios?: CambioPrecio[]
  /** Por cuánto se multiplica cada precio (invitados u horas). */
  veces?: number
}) {
  const porDias = renta && renta.descuentoPct > 0 ? renta : null
  const rebaja = juntos.reduce((t, o) => t + o.precio, solo) + totalExtras(extras) - total
  const diferencias = cambios.flatMap((c) =>
    c.normal === null ? [] : [{ c, monto: (c.tarifa.monto - c.normal) * veces * c.dias.length }],
  )
  const normal = (porDias?.subtotal ?? solo) - diferencias.reduce((t, d) => t + d.monto, 0)
  return [
    {
      concepto:
        nombre +
        (cuantos > 1 ? ` · ${cuantos} días` : '') +
        (diferencias.length ? ' · precio normal' : ''),
      monto: dinero(normal),
    },
    ...diferencias.map(({ c, monto }) => ({
      concepto:
        nombreCambio(c) +
        (cuantos === 1
          ? ''
          : c.dias.length === 1
            ? ` · ${formatDate(c.dias[0])}`
            : ` · ${c.dias.length} días`),
      monto: conSigno(monto),
    })),
    ...(porDias
      ? [
          {
            concepto: `Descuento por ${seguidos} días (${porDias.descuentoPct} %)`,
            monto: `−${dinero(porDias.subtotal - porDias.total)}`,
          },
        ]
      : []),
    ...juntos.map((o) => ({ concepto: o.nombre, monto: dinero(o.precio) })),
    ...(juntos.length
      ? [{ concepto: 'Descuento por apartarlos juntos', monto: `−${dinero(rebaja)}` }]
      : []),
    ...extras.map((x) => ({ concepto: nombreExtra(x), monto: dinero(x.precio * x.cantidad) })),
    ...(porDias || juntos.length || extras.length || diferencias.length
      ? [{ concepto: 'Total', monto: dinero(total) }]
      : []),
  ]
}
