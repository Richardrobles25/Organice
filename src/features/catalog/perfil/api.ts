// RF-127 · Perfil público del negocio (función `provider_profile`, migración
// 20261228000001_perfil_negocio.sql). Nunca trae contacto ni dirección.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Categoria } from '@/features/search'
import { fotoChica } from '@/shared/lib/archivos'
import { formatMoney } from '@/shared/lib/formato'
import type { Unidad } from '../api'

type Imagen = { url: string; pendiente: boolean } | null

export type ServicioPerfil = {
  id: string
  nombre: string
  categoria: Categoria
  categoria_nombre: string
  capacidad: number | null
  desde: number | string | null
  unidad: Unidad | null
  foto: string | null
  /** Si está libre en la fecha pedida; `null` si no se pidió fecha. */
  libre: boolean | null
}

export type Resena = {
  id: string
  estrellas: number
  comentario: string
  respuesta: string | null
  publicada: string
  autor: string
  servicio: string
}

export type Perfil = {
  id: string
  slug: string
  nombre: string
  descripcion: string | null
  historia: string | null
  anio: number | null
  municipio: string | null
  estado: string | null
  cobertura_km: number | null
  premium: boolean
  calificacion: number | string | null
  /** Es el negocio de quien lo está viendo. */
  mio: boolean
  /** Aprobado y con algún servicio publicado; si no, solo lo ve su dueño. */
  publico: boolean
  logo: Imagen
  portada: Imagen
  servicios: ServicioPerfil[]
  total_resenas: number
  /** Las 20 más recientes. */
  resenas: Resena[]
}

/** `null` si el negocio no existe o no es público. */
export async function cargarPerfil(
  client: SupabaseClient,
  slug: string,
  fecha: string,
  invitados: number | null,
): Promise<Perfil | null> {
  const { data, error } = await client.rpc('provider_profile', {
    p_slug: slug,
    p_date: fecha || null,
    p_guests: invitados,
  })
  if (error) throw error
  return data as Perfil | null
}

export type FotoPerfil = { id: string; url: string; seccion: string | null }

export type Galeria = {
  /** Las fotos aprobadas de sus servicios, agrupadas por el nombre del servicio. */
  fotos: FotoPerfil[]
  /** La descripción de cada servicio. */
  textos: Record<string, string>
}

/** Lo que el perfil enseña de más en la computadora. Si falla, el perfil se ve sin ello. */
export async function cargarGaleria(client: SupabaseClient, slug: string): Promise<Galeria> {
  const [fotos, servicios] = await Promise.all([
    client
      .from('media')
      .select('id, url, service_id, services!inner(name, active), providers!inner(slug)')
      .eq('providers.slug', slug)
      .eq('services.active', true)
      .eq('type', 'foto')
      .eq('moderation_status', 'aprobado')
      .order('is_main', { ascending: false })
      .order('position')
      .order('created_at'),
    client
      .from('services')
      .select('id, description, providers!inner(slug)')
      .eq('providers.slug', slug)
      .eq('active', true),
  ])
  const filas = (fotos.data ?? []) as unknown as {
    id: string
    url: string
    services: { name: string } | null
  }[]
  return {
    fotos: filas.map((f) => ({ id: f.id, url: f.url, seccion: f.services?.name ?? null })),
    textos: Object.fromEntries(
      (servicios.data ?? []).filter((x) => x.description).map((x) => [x.id, x.description]),
    ),
  }
}

/**
 * Las fotos de arriba: su portada y las que no salen ya junto a cada servicio, para no repetir.
 * `todas` es lo que abre la galería.
 */
export function fotosDe(
  p: Perfil,
  galeria: Galeria,
): { arriba: FotoPerfil[]; todas: FotoPerfil[] } {
  const portada = p.portada && { id: 'portada', url: p.portada.url, seccion: 'Portada' }
  const sinPortada = galeria.fotos.filter((f) => f.url !== portada?.url)
  const enServicios = new Set(p.servicios.map((x) => x.foto && fotoChica(x.foto)))
  const otras = sinPortada.filter((f) => !enServicios.has(fotoChica(f.url)))
  const arriba = [...(portada ? [portada] : []), ...otras].slice(0, 5)
  // La primera (la portada, si tiene) va al centro, donde es más grande.
  const [primera, ...lados] = arriba
  const mitad = Math.floor(lados.length / 2)
  return {
    arriba: arriba.length < 3 ? arriba : [...lados.slice(0, mitad), primera, ...lados.slice(mitad)],
    todas: [...(portada ? [portada] : []), ...sinPortada],
  }
}

/** Parte los servicios en renglones de 2 a 4 sin dejar uno solo al final (5 son 2 y 3, 7 son 3 y 4). */
export function renglonesDe<T>(servicios: T[]): T[][] {
  const n = servicios.length
  if (n <= 4) return n ? [servicios] : []
  const cuantos = Math.ceil(n / 4)
  const renglones: T[][] = []
  for (let i = 0, desde = 0; i < cuantos; i++) {
    const tamano = Math.floor((n - desde) / (cuantos - i))
    renglones.push(servicios.slice(desde, desde + tamano))
    desde += tamano
  }
  return renglones
}

/** Sin portada se usa la mejor foto de sus servicios. */
export const portadaDe = (p: Perfil): string | null =>
  p.portada?.url ?? p.servicios.find((x) => x.foto)?.foto ?? null

/** "Salones, Catering · Tepic, Nayarit". */
export function resumenDe(p: Perfil): string {
  const categorias = [...new Set(p.servicios.map((x) => x.categoria_nombre))].join(', ')
  const zona = [p.municipio, p.estado].filter(Boolean).join(', ')
  return [categorias, zona].filter(Boolean).join(' · ')
}

/** Lo que da confianza, sin inventar números: un negocio sin reseñas es "Nuevo en ORGANICE". */
export function datosDe(p: Perfil): string[] {
  return [
    p.publico && 'Negocio verificado',
    p.anio && `Desde ${p.anio}`,
    !p.total_resenas && 'Nuevo en ORGANICE',
  ].filter((x): x is string => Boolean(x))
}

/** Hasta dónde va, solo si ofrece algo que se lleva al evento. */
export const alcanceDe = (p: Perfil): string | null =>
  p.cobertura_km && p.servicios.some((x) => x.categoria !== 'salones')
    ? `Va a eventos hasta a ${p.cobertura_km} km de su zona.`
    : null

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const
export const unidadDe = (x: ServicioPerfil) => UNIDAD[x.unidad ?? 'fijo']

export const precioDe = (x: ServicioPerfil) =>
  x.desde === null ? 'consultar' : formatMoney(x.desde, { cents: false })

export const libreDe = (x: ServicioPerfil) =>
  x.libre === null ? undefined : x.libre ? 'Libre ese día' : 'Ocupado ese día'

export const totalResenas = (n: number) => (n === 1 ? '1 reseña' : `${n} reseñas`)

/** Lo que solo ve su dueño: si ya es público y qué le falta aprobar. */
export function textoDeDueno(p: Perfil): string {
  if (!p.publico)
    return 'Todavía no lo ven tus clientes: aparecerá cuando tu negocio esté aprobado y tengas un servicio publicado.'
  const porAprobar = [p.logo?.pendiente && 'tu logo', p.portada?.pendiente && 'tu portada'].filter(
    Boolean,
  )
  return porAprobar.length
    ? `Así te ven tus clientes, menos ${porAprobar.join(' y ')}: por ahora solo tú lo ves, hasta que el equipo de ORGANICE lo apruebe.`
    : 'Así te ven tus clientes. Comparte este enlace con quien quieras.'
}
