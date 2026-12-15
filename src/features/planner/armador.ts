// Bloque A4 · Armador de fiesta: lo que no depende de la pantalla ni de la base.
import { CATEGORIAS, MAX_INVITADOS, type Categoria } from '@/features/search/busqueda'

export const TIPOS = [
  { valor: 'xv', nombre: 'XV años' },
  { valor: 'boda', nombre: 'Boda' },
  { valor: 'cumpleanos', nombre: 'Cumpleaños' },
  { valor: 'bautizo', nombre: 'Bautizo' },
  { valor: 'otro', nombre: 'Otra fiesta' },
] as const

export const MOMENTOS = [
  { valor: 'dia', nombre: 'Día' },
  { valor: 'tarde', nombre: 'Tarde' },
  { valor: 'noche', nombre: 'Noche' },
] as const

export type Momento = (typeof MOMENTOS)[number]['valor']

export const PASOS = ['Tu evento', 'Salón', 'Comida', 'Espectáculo', 'Extras', 'Resumen'] as const

/** RF-027 · Las categorías que se eligen en cada paso de servicios (del 2 al 5). */
export type Grupo = { paso: number; titulo: string; categorias: Categoria[] }
export const GRUPOS: Grupo[] = [
  { paso: 2, titulo: 'Elige tu salón', categorias: ['salones'] },
  { paso: 3, titulo: 'Elige la comida', categorias: ['catering', 'pasteleria'] },
  { paso: 4, titulo: 'Elige el espectáculo', categorias: ['espectaculos'] },
  { paso: 5, titulo: 'Agrega los extras', categorias: ['mobiliario', 'decoracion', 'fotografia'] },
]
export const PASO_RESUMEN = PASOS.length

/** El paso del Armador donde se elige una categoría (el de salón si no se conoce). */
export function pasoDe(categoria?: string | null) {
  return GRUPOS.find((g) => g.categorias.some((c) => c === categoria))?.paso ?? 2
}

/** El paso al que se regresa al retomar una fiesta guardada. */
export function pasoInicial(pedido: number, guardado: number) {
  if (Number.isInteger(pedido) && pedido >= 1 && pedido <= PASOS.length) return pedido
  return Math.min(PASOS.length, Math.max(2, guardado))
}

/** Lo que se captura en el paso 1, tal como se escribe. */
export type Formulario = {
  tipo: string
  fecha: string
  invitados: string
  presupuesto: string
  momento: Momento
}

export type DatosEvento = {
  tipo: string
  nombre: string
  fecha: string
  invitados: number
  presupuesto: number | null
  momento: Momento
}

export const nombreTipo = (tipo: string | null) =>
  TIPOS.find((t) => t.valor === tipo)?.nombre ?? 'Mi fiesta'

/** Revisa el paso 1. Devuelve los datos listos para guardar o el mensaje de lo que falta. */
export function revisar(f: Formulario, hoy: string): DatosEvento | string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.fecha)) return 'Elige la fecha de tu fiesta.'
  if (f.fecha <= hoy) return 'Elige una fecha a partir de mañana.'
  const invitados = Number(f.invitados)
  if (!Number.isInteger(invitados) || invitados < 1 || invitados > MAX_INVITADOS)
    return 'Escribe cuántos invitados esperas.'
  const limpio = f.presupuesto.replace(/[$,\s]/g, '')
  const presupuesto = limpio === '' ? null : Number(limpio)
  if (presupuesto !== null && (!Number.isFinite(presupuesto) || presupuesto <= 0))
    return 'El presupuesto debe ser una cantidad mayor a cero, o déjalo vacío.'
  return {
    tipo: f.tipo,
    nombre: nombreTipo(f.tipo),
    fecha: f.fecha,
    invitados,
    presupuesto: presupuesto === null ? null : Math.round(presupuesto),
    momento: f.momento,
  }
}

export type Elegido = {
  item_id: string
  service_id: string
  service_name: string
  provider_slug: string
  provider_name: string
  category_slug: string | null
  category_name: string | null
  shift_id: string | null
  shift_name: string | null
  total: number | null
  deposit: number | null
  fee: number | null
  requires_deposit: boolean
  /** Falso si lo guardado ya no está libre ese día (RF-030). */
  available: boolean
  booking_id: string | null
  booking_status: string | null
  photo: string | null
}

/** RF-029 · Las cuentas del evento: lo que lleva, por categoría, y lo que falta por apartar. */
export function cuentas(elegidos: Elegido[], presupuesto: number | null) {
  const vivos = elegidos.filter((e) => e.booking_id !== null || e.available)
  const pendientes = vivos.filter((e) => e.booking_id === null)
  const suma = (lista: Elegido[], campo: 'total' | 'deposit' | 'fee') =>
    lista.reduce((n, e) => n + (e[campo] ?? 0), 0)
  const total = suma(vivos, 'total')
  const porCategoria = CATEGORIAS.map((c) => ({
    slug: c.slug as Categoria,
    nombre: c.nombre,
    total: suma(
      vivos.filter((e) => e.category_slug === c.slug),
      'total',
    ),
  })).filter((c) => c.total > 0)
  return {
    total,
    porCategoria,
    tarifa: suma(pendientes, 'fee'),
    anticipo: suma(pendientes, 'deposit'),
    porApartar: suma(pendientes, 'total'),
    pendientes,
    yaNoLibres: elegidos.filter((e) => e.booking_id === null && !e.available),
    exigeAnticipo: pendientes.some((e) => e.requires_deposit),
    excedente: presupuesto !== null && total > presupuesto ? total - presupuesto : 0,
    /** La categoría donde más se gasta: ahí conviene buscar algo más económico. */
    masCara: [...porCategoria].sort((a, b) => b.total - a.total)[0]?.slug ?? null,
  }
}

/** Dirección del paso de servicios de una fiesta, en la categoría dada. */
export function aMiFiesta(evento: string, categoria?: string) {
  const paso = String(pasoDe(categoria))
  return `/armar/${evento}?${new URLSearchParams({ paso, ...(categoria ? { categoria } : {}) })}`
}

// ------------------------------------------------------------ RF-028 · Pendientes
export type Pendiente = {
  id: string
  titulo: string
  esencial: boolean
  categoria: string | null
  hecho: boolean
}

/**
 * Un pendiente con categoría queda resuelto en cuanto la fiesta tiene un servicio de esa
 * categoría (elegido o apartado); los demás, cuando el cliente los marca.
 */
export function resolverPendientes(lista: Pendiente[], elegidos: Elegido[]) {
  const conServicio = new Set(
    elegidos.filter((e) => e.booking_id !== null || e.available).map((e) => e.category_slug),
  )
  const filas = lista.map((p) => ({
    ...p,
    porServicio: p.categoria !== null && conServicio.has(p.categoria),
    listo: p.hecho || (p.categoria !== null && conServicio.has(p.categoria)),
  }))
  return {
    filas,
    esenciales: filas.filter((p) => p.esencial),
    opcionales: filas.filter((p) => !p.esencial),
    faltanEsenciales: filas.filter((p) => p.esencial && !p.listo).length,
    hechos: filas.filter((p) => p.listo).length,
  }
}

// ------------------------------------------------------------ RF-025 · Comparador
export const MAX_COMPARAR = 3

/** Agrega o quita un servicio de la comparación; nunca deja más de tres. */
export function alternarComparar(lista: string[], id: string): string[] {
  if (lista.includes(id)) return lista.filter((x) => x !== id)
  return lista.length >= MAX_COMPARAR ? lista : [...lista, id]
}
