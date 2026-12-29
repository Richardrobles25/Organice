// Bloque A4 · Armador de fiesta: lo que no depende de la pantalla ni de la base.
import { CATEGORIAS, MAX_INVITADOS, type Categoria } from '@/features/search/busqueda'
import type { Opcion } from './api'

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

export const PASOS = ['Tu evento', 'Servicios', 'Resumen'] as const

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
  /** Hora de inicio del turno y zona del negocio, para saber hasta cuándo se paga. */
  start_time?: string
  zona?: string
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

/**
 * Dirección para seguir eligiendo servicios de una fiesta, en la categoría dada: la pantalla del
 * evento si se venía de ahí, o el paso 2 del Armador.
 */
export function aMiFiesta(evento: string, categoria?: string, enEvento = false) {
  if (enEvento)
    return `/eventos/${evento}/servicios${categoria ? `?${new URLSearchParams({ categoria })}` : ''}`
  return `/armar/${evento}?${new URLSearchParams({ paso: '2', ...(categoria ? { categoria } : {}) })}`
}

/** Lo que se acaba de agregar o quitar desde la ficha; viaja al Armador para avisarlo ahí. */
export type CambioFiesta = {
  tipo: 'agregado' | 'quitado'
  negocio: string
  foto: string | null
  /** Para poder deshacer; falta si el servicio ya no está libre. */
  opcion?: Opcion
}
