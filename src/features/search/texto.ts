// RF-015 · Buscar servicios por nombre o palabra clave, o por su negocio (función
// `search_services_text`, migración 20261220000001_servicios_en_busqueda.sql) y las búsquedas recientes, que se guardan en el navegador.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Categoria } from './busqueda'

export type Hallazgo = {
  service_id: string
  /** Nombre del servicio. */
  name: string
  provider_id: string
  slug: string
  business: string
  colonia: string | null
  category_slug: Categoria
  category_name: string
  capacity_max: number | null
  price_from: number | string | null
  price_unit: 'fijo' | 'persona' | 'hora' | 'dia' | null
  rating_avg: number | string | null
  premium: boolean
  photo: string | null
  /** Si está libre en la fecha pedida; `null` si no se pidió fecha. */
  is_free: boolean | null
  /** Cuántos servicios coinciden en total. */
  total: number
}

/** Desde cuántas letras se busca. */
export const MIN_LETRAS = 2
const MAX_RECIENTES = 5
const GUARDADAS = 'organice:busquedas-recientes'

export async function buscarTexto(
  client: SupabaseClient,
  texto: string,
  fecha: string | null,
  limite: number,
) {
  const { data, error } = await client.rpc('search_services_text', {
    p_query: texto,
    p_date: fecha || null,
    p_limit: limite,
  })
  if (error) throw error
  const hallazgos = (data ?? []) as Hallazgo[]
  return { hallazgos, total: hallazgos[0]?.total ?? 0 }
}

export type NegocioHallado = {
  slug: string
  name: string
  municipality: string | null
  state: string | null
  /** Cuántos servicios tiene publicados. */
  services: number
  logo: string | null
  rating_avg: number | string | null
}

/**
 * RF-127 · Negocios que se llaman así, aparte de los servicios. Si falla, se queda sin negocios: la
 * búsqueda de servicios sigue igual.
 */
export async function buscarNegocios(
  client: SupabaseClient,
  texto: string,
  limite: number,
): Promise<NegocioHallado[]> {
  const { data, error } = await client.rpc('search_businesses', { p_query: texto, p_limit: limite })
  return error ? [] : ((data ?? []) as NegocioHallado[])
}

/** "3 servicios · Tepic". */
export const detalleNegocio = (n: NegocioHallado) =>
  [n.services === 1 ? '1 servicio' : `${n.services} servicios`, n.municipality ?? n.state]
    .filter(Boolean)
    .join(' · ')

/** Minúsculas y sin acentos, letra por letra (no cambia el largo del texto). */
export function sinAcentos(texto: string): string {
  return [...texto]
    .map((letra) => letra.normalize('NFD').replace(/[̀-ͯ]/g, '') || letra)
    .join('')
    .toLowerCase()
}

/** Parte un texto para poner en negritas lo que coincide con lo buscado. */
export function resaltar(texto: string, buscado: string): { texto: string; fuerte: boolean }[] {
  const aguja = sinAcentos(buscado.trim())
  const desde = aguja ? sinAcentos(texto).indexOf(aguja) : -1
  if (desde < 0 || sinAcentos(texto).length !== texto.length) return [{ texto, fuerte: false }]
  return [
    { texto: texto.slice(0, desde), fuerte: false },
    { texto: texto.slice(desde, desde + aguja.length), fuerte: true },
    { texto: texto.slice(desde + aguja.length), fuerte: false },
  ].filter((parte) => parte.texto)
}

export function leerRecientes(): string[] {
  try {
    const lista: unknown = JSON.parse(localStorage.getItem(GUARDADAS) ?? '[]')
    return Array.isArray(lista)
      ? lista.filter((x): x is string => typeof x === 'string').slice(0, MAX_RECIENTES)
      : []
  } catch {
    return []
  }
}

/** Pone la búsqueda al principio de las recientes, sin repetirla. */
export function guardarReciente(texto: string): string[] {
  const limpia = texto.trim().replace(/\s+/g, ' ')
  if (limpia.length < MIN_LETRAS) return leerRecientes()
  const lista = [
    limpia,
    ...leerRecientes().filter((r) => sinAcentos(r) !== sinAcentos(limpia)),
  ].slice(0, MAX_RECIENTES)
  try {
    localStorage.setItem(GUARDADAS, JSON.stringify(lista))
  } catch {
    // Sin almacenamiento: solo no se recuerda.
  }
  return lista
}

export function borrarRecientes() {
  try {
    localStorage.removeItem(GUARDADAS)
  } catch {
    // Nada que borrar.
  }
}

export function aBusquedaTexto(texto: string): string {
  return `/buscar?${new URLSearchParams({ q: texto.trim() })}`
}
