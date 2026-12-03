// Bloque B1 · RF-062 y RF-063: reglas del catálogo (sin pantalla), para usarlas y probarlas aparte.
import { formatDate, formatDayMonth } from '@/shared/lib/formato'

export type Unidad = 'fijo' | 'persona' | 'hora' | 'dia'
export type TipoServicio = 'principal' | 'extra'

export type Tarifa = {
  /** Nombre de la excepción ("Semana Santa", "Fines de semana"); vacío en el precio normal. */
  temporada: string | null
  /** Fechas `AAAA-MM-DD` en que aplica; vacías = cualquier fecha. */
  desde: string | null
  hasta: string | null
  /** Las fechas se repiten cada año (se compara mes y día). */
  cadaAnio: boolean
  /** 0 = domingo … 6 = sábado; vacío = todos los días. */
  dias: number[] | null
  unidad: Unidad
  monto: number
}

export const UNIDADES: { id: Unidad; texto: string; por: string }[] = [
  { id: 'fijo', texto: 'Por evento', por: 'evento' },
  { id: 'persona', texto: 'Por persona', por: 'persona' },
  { id: 'hora', texto: 'Por hora', por: 'hora' },
  { id: 'dia', texto: 'Por día', por: 'día' },
]

export const porUnidad = (u: Unidad) => UNIDADES.find((x) => x.id === u)?.por ?? 'evento'

export const DIAS: { id: string; texto: string; dias: number[] | null }[] = [
  { id: 'todos', texto: 'Cualquier día', dias: null },
  { id: 'lun-jue', texto: 'Lun a jue', dias: [1, 2, 3, 4] },
  { id: 'vie-dom', texto: 'Vie a dom', dias: [5, 6, 0] },
  { id: 'sab-dom', texto: 'Sáb y dom', dias: [6, 0] },
]

const igual = (a: number[] | null, b: number[] | null) =>
  JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort())

export const diasDe = (t: Pick<Tarifa, 'dias'>) =>
  DIAS.find((x) => igual(x.dias, t.dias)) ?? DIAS[0]

/** El precio normal: sin fechas ni días. Las demás tarifas son excepciones. */
export const esNormal = (t: Pick<Tarifa, 'desde' | 'dias'>) => !t.desde && !t.dias?.length

/** "14 de febrero · cada año", "21/03/2027 al 28/03/2027". */
export function textoFechas(t: Pick<Tarifa, 'desde' | 'hasta' | 'cadaAnio'>): string {
  if (!t.desde || !t.hasta) return ''
  const f = t.cadaAnio ? formatDayMonth : formatDate
  const rango = t.desde === t.hasta ? f(t.desde) : `${f(t.desde)} al ${f(t.hasta)}`
  return t.cadaAnio ? `${rango} · cada año` : rango
}

/** Texto corto de una tarifa: "Precio normal", "Semana Santa", "Fines de semana · Vie a dom". */
export function nombreTarifa(t: Tarifa): string {
  if (esNormal(t)) return 'Precio normal'
  const dias = diasDe(t)
  const partes = [t.temporada?.trim() || textoFechas(t), dias.dias ? dias.texto : '']
  return partes.filter(Boolean).join(' · ')
}

const mesDia = (fecha: string) => fecha.slice(5).replace('-', '')
const diasEntre = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000

/** ¿La tarifa aplica ese día? (igual que `private.tarifa_aplica` en la base) */
export function tarifaAplica(t: Tarifa, fecha: string): boolean {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay()
  if (t.dias?.length && !t.dias.includes(dia)) return false
  if (!t.desde || !t.hasta) return true
  if (!t.cadaAnio) return fecha >= t.desde && fecha <= t.hasta
  const [d, ini, fin] = [mesDia(fecha), mesDia(t.desde), mesDia(t.hasta)]
  return ini <= fin ? d >= ini && d <= fin : d >= ini || d <= fin
}

/**
 * Precio de una fecha (igual que `precio_de_fecha` en la base): gana la tarifa más específica. Una
 * con fechas le gana a una sin fechas, y entre dos con fechas gana el rango más corto; luego, una
 * con días de la semana le gana a una sin días; si aún empatan, la más cara.
 */
export function tarifaDeFecha(tarifas: Tarifa[], fecha: string): Tarifa | undefined {
  const largo = (t: Tarifa) => (t.desde && t.hasta ? diasEntre(t.desde, t.hasta) : Infinity)
  return tarifas
    .filter((t) => t.monto > 0 && tarifaAplica(t, fecha))
    .sort(
      (a, b) =>
        largo(a) - largo(b) ||
        Number(!a.dias?.length) - Number(!b.dias?.length) ||
        b.monto - a.monto,
    )[0]
}

/** Regla de CLAUDE.md: el anticipo es del 20 % al 50 % del precio, con mínimo de $500. */
export const PCT_MIN = 20
export const PCT_MAX = 50
export const ANTICIPO_MIN = 500

/** Anticipo en pesos de una tarifa (nunca más que el precio ni menos de $500). */
export function anticipo(precio: number, pct: number): number {
  return Math.min(precio, Math.max(ANTICIPO_MIN, Math.round((precio * pct) / 100)))
}

/** Porcentaje que representa un monto en pesos sobre el precio base (para el campo enlazado). */
export function pctDesdeMonto(monto: number, precioBase: number): number {
  if (!precioBase) return 0
  return Math.round((monto / precioBase) * 1000) / 10
}

/** Pesos que representa un porcentaje sobre el precio base (para el campo enlazado). */
export function montoDesdePct(pct: number, precioBase: number): number {
  return Math.round((precioBase * pct) / 100)
}

export type RevisionAnticipo = { ok: boolean; mensaje: string }

export function revisarAnticipo(pct: number, precioBase: number): RevisionAnticipo {
  if (!Number.isFinite(pct)) return { ok: false, mensaje: 'Escribe el anticipo.' }
  if (pct < PCT_MIN) return { ok: false, mensaje: `Es menos del ${PCT_MIN} %. Sube el anticipo.` }
  if (pct > PCT_MAX) return { ok: false, mensaje: `Es más del ${PCT_MAX} %. Baja el anticipo.` }
  if (precioBase && montoDesdePct(pct, precioBase) < ANTICIPO_MIN) {
    return {
      ok: true,
      mensaje: `Dentro de la regla. Como da menos de $${ANTICIPO_MIN}, se cobran $${ANTICIPO_MIN}.`,
    }
  }
  return {
    ok: true,
    mensaje: `Dentro de la regla: entre ${PCT_MIN} % y ${PCT_MAX} %, más de $${ANTICIPO_MIN}.`,
  }
}

/** Precio base para calcular los pesos del anticipo y lo que recibes: el precio normal (0 si falta). */
export function precioBase(tarifas: Tarifa[]): number {
  return tarifas.find((t) => esNormal(t) && t.monto > 0)?.monto ?? 0
}

export const tarifaBase = (tarifas: Tarifa[]) =>
  tarifas.find((t) => t.monto === precioBase(tarifas))

/**
 * Lo que cobra ORGANICE (RF-095, `mis_cuotas()`): al proveedor una comisión sobre el precio (la
 * general, 7 %, o la propia que le fija administración a un fundador) y al cliente una tarifa de
 * servicio encima (3 %, apagada durante la beta). Por ahora no hay plan Premium. Mientras se leen
 * de la base se usan los valores de CLAUDE.md.
 */
export type Cuotas = { comision: number; tarifaServicio: number; tarifaServicioActiva: boolean }
export const CUOTAS_INICIALES: Cuotas = {
  comision: 0.07,
  tarifaServicio: 0.03,
  tarifaServicioActiva: false,
}

export function comision(precio: number, tasa = CUOTAS_INICIALES.comision): number {
  return Math.round(precio * tasa)
}

/** Lo que le queda al proveedor de un precio. */
export const teQueda = (precio: number, tasa?: number) => precio - comision(precio, tasa)

/** Lo que paga el cliente por un precio (con la tarifa de servicio si está activa). */
export const pagaCliente = (precio: number, c: Cuotas) =>
  precio + (c.tarifaServicioActiva ? Math.round(precio * c.tarifaServicio) : 0)

/** "7 %", "4 %", "0 %". */
export const porciento = (tasa: number) => `${Math.round(tasa * 1000) / 10} %`
