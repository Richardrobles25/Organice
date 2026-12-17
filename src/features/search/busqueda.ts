// RF-013 · Qué se busca (categoría, fecha e invitados) y cómo viaja en la dirección de la página.
import { todayIn } from '@/shared/lib/formato'

/** Las 7 categorías (los `slug` de `public.categories`). */
export const CATEGORIAS = [
  { slug: 'salones', nombre: 'Salones', libres: 'Salones libres' },
  { slug: 'catering', nombre: 'Catering', libres: 'Catering libre' },
  { slug: 'espectaculos', nombre: 'Espectáculos', libres: 'Espectáculos libres' },
  { slug: 'mobiliario', nombre: 'Mobiliario', libres: 'Mobiliario libre' },
  { slug: 'decoracion', nombre: 'Decoración', libres: 'Decoración libre' },
  { slug: 'fotografia', nombre: 'Fotografía', libres: 'Fotografía libre' },
  { slug: 'pasteleria', nombre: 'Pastelería', libres: 'Pastelería libre' },
] as const

export type Categoria = (typeof CATEGORIAS)[number]['slug']

export type Busqueda = {
  categoria: Categoria
  /** AAAA-MM-DD, o vacío si todavía no se elige. */
  fecha: string
  invitados: number | null
}

export const MAX_INVITADOS = 5000
const GUARDADA = 'organice:busqueda'

export function categoriaDe(slug: string) {
  return CATEGORIAS.find((c) => c.slug === slug) ?? CATEGORIAS[0]
}

function fechaValida(texto: string): boolean {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto)
  if (!partes) return false
  const [, a, m, d] = partes.map(Number)
  const fecha = new Date(Date.UTC(a, m - 1, d))
  return fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d && texto >= todayIn()
}

/** Lee la búsqueda de la dirección; lo que no sea válido queda vacío. */
export function leerBusqueda(parametros: URLSearchParams): Busqueda {
  const fecha = parametros.get('fecha') ?? ''
  const invitados = Number(parametros.get('invitados'))
  return {
    categoria: categoriaDe(parametros.get('categoria') ?? '').slug,
    fecha: fechaValida(fecha) ? fecha : '',
    invitados:
      Number.isInteger(invitados) && invitados >= 1 && invitados <= MAX_INVITADOS
        ? invitados
        : null,
  }
}

export function aDireccion(busqueda: Busqueda): string {
  const p = new URLSearchParams({ categoria: busqueda.categoria })
  if (busqueda.fecha) p.set('fecha', busqueda.fecha)
  if (busqueda.invitados) p.set('invitados', String(busqueda.invitados))
  return `/buscar?${p}`
}

/** RF-020 · Dirección de la ficha, conservando lo que se buscaba; con `servicio`, abre ese. */
export function aFicha(slug: string, busqueda: Busqueda, servicio?: string): string {
  const p = new URLSearchParams(aDireccion(busqueda).split('?')[1])
  if (servicio) p.set('servicio', servicio)
  return `/negocio/${slug}?${p}`
}

/** La última búsqueda se recuerda mientras la pestaña siga abierta (RF-013: búsqueda persistente). */
export function recordarBusqueda(busqueda: Busqueda) {
  try {
    sessionStorage.setItem(GUARDADA, aDireccion(busqueda).split('?')[1])
  } catch {
    // Sin almacenamiento: solo no se recuerda.
  }
}

export function ultimaBusqueda(): Busqueda {
  try {
    return leerBusqueda(new URLSearchParams(sessionStorage.getItem(GUARDADA) ?? ''))
  } catch {
    return leerBusqueda(new URLSearchParams())
  }
}

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}
