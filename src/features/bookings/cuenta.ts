import { formatMoney } from '@/shared/lib/formato'
import {
  nombreExtra,
  totalExtras,
  type Apartado,
  type ExtraElegido,
  type OpcionPaquete,
} from './api'

const dinero = (n: number) => formatMoney(n, { cents: false })

/** Los renglones de la cuenta, de lo que cuesta cada cosa al total. */
export function conceptos({
  datos,
  cuantos,
  seguidos,
  solo,
  juntos,
  extras,
  total,
}: {
  datos: Apartado
  cuantos: number
  seguidos: number
  /** El servicio sin el paquete, ya con su descuento por días. */
  solo: number
  juntos: OpcionPaquete[]
  extras: ExtraElegido[]
  total: number
}) {
  const renta = datos.renta
  const porDias = renta && renta.descuentoPct > 0 ? renta : null
  const rebaja = juntos.reduce((t, o) => t + o.precio, solo) + totalExtras(extras) - total
  return [
    {
      concepto: datos.servicio.nombre + (cuantos > 1 ? ` · ${cuantos} días` : ''),
      monto: dinero(porDias?.subtotal ?? solo),
    },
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
    ...(porDias || juntos.length || extras.length
      ? [{ concepto: 'Total', monto: dinero(total) }]
      : []),
  ]
}
