// Bloque B1 · RF-062 y RF-063: reglas del catálogo (sin pantalla), para usarlas y probarlas aparte.

export type Unidad = 'fijo' | 'persona' | 'hora' | 'dia'
export type TipoServicio = 'principal' | 'extra'

export type Tarifa = {
  /** Nombre de la temporada ("Temporada alta"); vacío = todo el año. */
  temporada: string | null
  meses: number[] | null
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

/** Temporadas que el proveedor elige (se repiten cada año). */
export const TEMPORADAS: {
  id: string
  texto: string
  nombre: string | null
  meses: number[] | null
}[] = [
  { id: 'todo', texto: 'Base · todo el año', nombre: null, meses: null },
  {
    id: 'alta-nov-dic',
    texto: 'Temporada alta (nov y dic)',
    nombre: 'Temporada alta',
    meses: [11, 12],
  },
  {
    id: 'alta-may-jun',
    texto: 'Temporada alta (may y jun)',
    nombre: 'Temporada alta',
    meses: [5, 6],
  },
  {
    id: 'baja-ene-feb',
    texto: 'Temporada baja (ene y feb)',
    nombre: 'Temporada baja',
    meses: [1, 2],
  },
]

export const DIAS: { id: string; texto: string; dias: number[] | null }[] = [
  { id: 'todos', texto: 'Todos los días', dias: null },
  { id: 'lun-jue', texto: 'Lun a jue', dias: [1, 2, 3, 4] },
  { id: 'vie-dom', texto: 'Vie a dom', dias: [5, 6, 0] },
  { id: 'sab-dom', texto: 'Sáb y dom', dias: [6, 0] },
]

const igual = (a: number[] | null, b: number[] | null) =>
  JSON.stringify([...(a ?? [])].sort()) === JSON.stringify([...(b ?? [])].sort())

export const temporadaDe = (t: Pick<Tarifa, 'meses'>) =>
  TEMPORADAS.find((x) => igual(x.meses, t.meses)) ?? TEMPORADAS[0]
export const diasDe = (t: Pick<Tarifa, 'dias'>) =>
  DIAS.find((x) => igual(x.dias, t.dias)) ?? DIAS[0]

/** Texto corto de una tarifa: "Vie a dom · $18,000" sale de aquí sin el precio. */
export function nombreTarifa(t: Tarifa): string {
  const temporada = temporadaDe(t)
  const dias = diasDe(t)
  const partes = [temporada.nombre ?? '', dias.dias ? dias.texto : ''].filter(Boolean)
  return partes.join(' · ') || 'Todo el año'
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

/**
 * Precio base para calcular los pesos del anticipo: la tarifa más cara sin temporada (la de todo el
 * año, normalmente vie a dom). Si todas tienen temporada, la más cara.
 */
export function precioBase(tarifas: Tarifa[]): number {
  const validas = tarifas.filter((t) => t.monto > 0)
  const sinTemporada = validas.filter((t) => !t.meses?.length)
  const lista = sinTemporada.length ? sinTemporada : validas
  return lista.reduce((max, t) => Math.max(max, t.monto), 0)
}

export const tarifaBase = (tarifas: Tarifa[]) =>
  tarifas.find((t) => t.monto === precioBase(tarifas))

/** Comisión de ORGANICE al proveedor: 7 % en el plan gratuito y 4 % en Premium (CLAUDE.md). */
export function comision(precio: number, premium = false): number {
  return Math.round(precio * (premium ? 0.04 : 0.07))
}
