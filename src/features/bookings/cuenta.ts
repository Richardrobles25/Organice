import { formatMoney } from '@/shared/lib/formato'
import type { Apartado, OpcionPaquete } from './api'

const dinero = (n: number) => formatMoney(n, { cents: false })

/** Los renglones de la cuenta, de lo que cuesta cada cosa al total. */
export function conceptos({
  datos,
  cuantos,
  seguidos,
  solo,
  juntos,
  total,
}: {
  datos: Apartado
  cuantos: number
  seguidos: number
  /** El servicio sin el paquete, ya con su descuento por días. */
  solo: number
  juntos: OpcionPaquete[]
  total: number
}) {
  const renta = datos.renta
  const porDias = renta && renta.descuentoPct > 0 ? renta : null
  const rebaja = juntos.reduce((t, o) => t + o.precio, solo) - total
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
    ...(porDias || juntos.length ? [{ concepto: 'Total', monto: dinero(total) }] : []),
  ]
}
