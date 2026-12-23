// Bloque A6 · Reseñas y reputación (RF-043, RF-045, RF-071, RF-120): funciones de la migración
// 20261229000001_resenas_y_reputacion.sql. La base decide quién puede opinar y qué ve cada quien.
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'
import { rutasDeFoto } from '@/shared/lib/archivos'

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

/** Lo que se califica de un negocio, además de la calificación general. */
export const TEMAS = [
  ['puntualidad', 'Puntualidad'],
  ['calidad', 'Calidad'],
  ['atencion', 'Atención'],
  ['precio', 'Relación calidad y precio'],
] as const
export type Tema = (typeof TEMAS)[number][0]

/** Lo que un proveedor califica de un cliente. */
export const TEMAS_CLIENTE = [
  ['pagos', 'Pagos a tiempo'],
  ['trato', 'Trato y respeto'],
  ['acuerdos', 'Cumplió lo acordado'],
] as const
export type TemaCliente = (typeof TEMAS_CLIENTE)[number][0]

export const MINIMO = 20
export const MAXIMO = 500
export const MAX_FOTOS = 5
/** Con menos reseñas, las barras y los promedios por tema dirían más de lo que se sabe. */
export const MINIMO_RESUMEN = 6

export const cuantas = (n: number) => (n === 1 ? '1 reseña' : `${n} reseñas`)

export type Resumen = {
  total: number
  promedio: number | null
  /** Cuántas hay de cada una, de 5 a 1 estrella. */
  estrellas: number[]
  con_fotos: number
  temas: Record<Tema, number | null>
}

export type Resena = {
  id: string
  estrellas: number
  comentario: string
  /** Rutas en la cubeta `publico`. */
  fotos: string[]
  respuesta: string | null
  publicada: string
  autor: string
  servicio: string | null
  evento: string | null
  fecha: string
  /** La escribió quien la está viendo. */
  mia: boolean
  reportada: boolean
}

export type ResenasDeNegocio = Resumen & { resenas: Resena[] }
export type ResenaRecibida = Resena & { reserva: string; respondida: string | null }
export type ResenasRecibidas = Resumen & { resenas: ResenaRecibida[] }

/** Un evento completado del cliente: qué escribió, si aún puede y si ya lo calificaron. */
export type MiResena = {
  reserva: string
  /** Último momento para calificar: 14 días después del evento. */
  hasta: string
  puede: boolean
  resena: {
    id: string
    estrellas: number
    puntualidad: number | null
    calidad: number | null
    atencion: number | null
    precio: number | null
    comentario: string
    fotos: string[]
    publicada: string | null
    respuesta: string | null
  } | null
  me_calificaron: boolean
  /** Ya reportó la calificación que le pusieron en esa reserva. */
  reporte: boolean
}

export type Reputacion = {
  desde: string | null
  eventos: number
  promedio: number | null
  calificaciones: number
  temas: Record<TemaCliente, number | null>
}

export type NuevaResena = Record<Tema, number> & {
  estrellas: number
  comentario: string
  fotos: string[]
}

export type Filtro = 'todas' | 'fotos' | '5' | '4' | '3' | '2' | '1'

/** `null` si el negocio no es público. */
export const leerResenas = (
  client: SupabaseClient,
  proveedor: string,
  filtro: Filtro = 'todas',
  desde = 0,
) =>
  rpc<ResenasDeNegocio | null>(client, 'resenas_negocio', {
    p_provider: proveedor,
    p_estrellas: filtro === 'todas' || filtro === 'fotos' ? null : Number(filtro),
    p_con_fotos: filtro === 'fotos',
    p_desde: desde,
  })

export const leerRecibidas = (client: SupabaseClient) =>
  rpc<ResenasRecibidas | null>(client, 'resenas_recibidas')

/** Los eventos completados de quien pregunta. */
export async function leerMisResenas(client: SupabaseClient): Promise<MiResena[]> {
  const filas = await rpc<MiResena[] | null>(client, 'mis_resenas')
  return Array.isArray(filas) ? filas : []
}

export const publicarResena = (client: SupabaseClient, reserva: string, r: NuevaResena) =>
  rpc<MiResena>(client, 'publicar_resena', {
    p_booking: reserva,
    p_rating: r.estrellas,
    p_puntualidad: r.puntualidad,
    p_calidad: r.calidad,
    p_atencion: r.atencion,
    p_precio: r.precio,
    p_comentario: r.comentario,
    p_fotos: r.fotos,
  })

/** Las fotos que ya no van en la reseña. Si falla no pasa nada: nadie las ve. */
export async function borrarFotos(client: SupabaseClient, rutas: string[]) {
  if (!rutas.length) return
  await client.storage
    .from('publico')
    .remove(rutas.flatMap(rutasDeFoto))
    .catch(() => undefined)
}

export const leerMiReputacion = (client: SupabaseClient) =>
  rpc<Reputacion | null>(client, 'mi_reputacion')

export const MOTIVOS = [
  { valor: 'falso', texto: 'Es falsa', detalle: 'Cuenta algo que no pasó' },
  { valor: 'ofensivo', texto: 'Es ofensiva', detalle: 'Insultos, amenazas o discriminación' },
  { valor: 'spam', texto: 'Es publicidad o spam', detalle: 'No habla del servicio' },
  {
    valor: 'competencia_desleal',
    texto: 'Es competencia desleal',
    detalle: 'Busca dañar al negocio o promover otro',
  },
] as const
export type Motivo = (typeof MOTIVOS)[number]['valor']

export const reportarResena = (
  client: SupabaseClient,
  resena: string,
  motivo: Motivo,
  nota: string,
) =>
  rpc<null>(client, 'reportar_resena', {
    p_review: resena,
    p_motivo: motivo,
    p_nota: nota || null,
  })

/** La calificación que el proveedor le puso al cliente en esa reserva. */
export const reportarCalificacion = (
  client: SupabaseClient,
  reserva: string,
  motivo: Motivo,
  nota: string,
) =>
  rpc<null>(client, 'reportar_calificacion', {
    p_booking: reserva,
    p_motivo: motivo,
    p_nota: nota || null,
  })
