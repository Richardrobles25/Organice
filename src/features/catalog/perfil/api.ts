// RF-127 · Perfil público del negocio (función `provider_profile`, migración
// 20261228000001_perfil_negocio.sql). Nunca trae contacto ni dirección.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Categoria } from '@/features/search'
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
