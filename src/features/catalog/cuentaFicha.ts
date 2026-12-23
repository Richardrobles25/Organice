import {
  anticipoDe,
  plazoVencido,
  totalExtras,
  type ExtraElegido,
  type OpcionRenta,
} from '@/features/bookings/api'
import { conceptos } from '@/features/bookings/cuenta'
import { addDays, formatMoney } from '@/shared/lib/formato'
import {
  cambiosDePrecio,
  cuandoAplica,
  esNormal,
  pesosPor,
  tarifaDeFecha,
  vecesPrecio,
  type Tarifa,
} from '@/shared/lib/tarifas'
import type { Servicio, TurnoDia } from './api'

// RF-062 · Lo que cuesta con lo elegido en la página del servicio. Sigue las mismas reglas que la
// pantalla de apartar, para que el total no cambie al pasar de una a otra.

export type CuentaFicha = ReturnType<typeof cuentaDeFicha>

export function cuentaDeFicha({
  servicio,
  fecha,
  dias,
  turno,
  invitados,
  opcion,
  extras,
  hoy,
}: {
  servicio: Servicio
  fecha: string
  /** Los días marcados en el calendario. */
  dias: number
  turno?: TurnoDia
  invitados: number
  /** RF-126 · Lo que cuesta la renta de esos días, ya con el turno. */
  opcion?: OpcionRenta
  extras: ExtraElegido[]
  /** AAAA-MM-DD en la hora del negocio. */
  hoy: string
}) {
  const losDias = fecha ? Array.from({ length: dias }, (_, i) => addDays(fecha, i)) : []
  // Sin fecha se enseña el más bajo ("Desde").
  const tarifa = fecha ? tarifaDeFecha(servicio.tarifas, fecha) : undefined
  const unitario = fecha ? (tarifa?.monto ?? null) : servicio.precio ? servicio.precio.amount : null
  const unidad = tarifa?.unidad ?? servicio.precio?.unit ?? 'fijo'
  const veces = vecesPrecio(
    unidad,
    invitados,
    turno && { inicio: turno.start_time, fin: turno.end_time },
  )
  const solo = opcion
    ? opcion.total
    : dias > 1 || unitario === null || veces === null
      ? null
      : unitario * veces
  const total = solo === null ? null : solo + totalExtras(extras)
  // Regla P05 · Si el plazo del saldo ya pasó, se paga todo al apartar.
  const pronto = fecha !== '' && plazoVencido(fecha, hoy, servicio.saldoDias)
  const anticipo = total === null ? null : pronto ? total : anticipoDe(total, servicio.anticipoPct)
  return {
    losDias,
    unidad,
    /** Lo que cuesta esa fecha por evento, persona u hora; sin fecha, el más bajo. */
    unitario,
    total,
    anticipo,
    /** Se paga todo al apartar porque ya pasó el plazo del saldo. */
    pronto,
    /** Con fecha, pero el proveedor no tiene precio para ese día. */
    sinPrecio: fecha !== '' && unitario === null,
    renglones:
      total === null
        ? []
        : conceptos({
            nombre: servicio.name,
            renta: opcion && opcion.dias > 1 ? opcion : null,
            cuantos: opcion?.dias ?? 1,
            seguidos: opcion?.dias ?? 1,
            solo: solo!,
            extras,
            total,
            cambios: cambiosDePrecio(servicio.tarifas, losDias),
            veces: veces ?? 1,
          }),
  }
}

/** El precio normal y los de ciertas fechas, sin las que ya pasaron; vacío si solo hay uno. */
export function preciosPorFecha(tarifas: Tarifa[], hoy: string) {
  const vigentes = tarifas
    .filter((t) => t.monto > 0 && (t.cadaAnio || !t.hasta || t.hasta >= hoy))
    .sort((a, b) => Number(esNormal(b)) - Number(esNormal(a)) || a.monto - b.monto)
  if (!vigentes.some((t) => !esNormal(t))) return []
  return vigentes.map((t) => ({
    concepto: esNormal(t)
      ? 'Precio normal'
      : [t.temporada?.trim(), cuandoAplica(t)].filter(Boolean).join(', '),
    monto: pesosPor(t.monto, t.unidad),
  }))
}

/** Aquí se eligen los extras, salvo en tu propio servicio o armando una fiesta. */
export const extrasSoloVer = (esMio: boolean, evento: string | null) =>
  esMio
    ? 'Tus clientes los agregan al apartar.'
    : evento
      ? 'Todavía no se pueden agregar al armar la fiesta completa; sí al apartar este servicio por separado.'
      : undefined

/** El total cuando ya eligió turno o extras; antes, lo que cuesta esa fecha. */
export const precioDelPie = (c: CuentaFicha, conTotal: boolean) => {
  const monto = conTotal && c.total !== null ? c.total : c.unitario
  return monto === null ? 'Consultar' : formatMoney(monto, { cents: !Number.isInteger(monto) })
}
