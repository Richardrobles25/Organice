// Pieza 1.11 · RF-109 · Solicitudes de privacidad (derechos ARCO). La base revisa el permiso
// `atender_privacidad` y pide el código reciente para lo que cambia datos; aquí solo se piden los
// datos y se calcula el plazo.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorEquipo } from '../team/api'

export type TipoPrivacidad =
  'acceso' | 'rectificacion' | 'cancelacion' | 'oposicion' | 'portabilidad' | 'eliminacion'
export type EstadoPrivacidad = 'abierta' | 'en_proceso' | 'resuelta' | 'rechazada'

export const DERECHO: Record<TipoPrivacidad, string> = {
  acceso: 'Acceso',
  rectificacion: 'Rectificación',
  cancelacion: 'Cancelación',
  oposicion: 'Oposición',
  portabilidad: 'Portabilidad',
  eliminacion: 'Cancelación',
}

/** Qué pidió la persona, en palabras. */
export const QUE_PIDE: Record<TipoPrivacidad, string> = {
  acceso: 'quiere saber qué datos suyos tenemos',
  rectificacion: 'pidió corregir sus datos',
  cancelacion: 'pidió borrar sus datos',
  oposicion: 'no quiere que usemos sus datos para promociones',
  portabilidad: 'quiere una copia de sus datos',
  eliminacion: 'pidió borrar su cuenta',
}

export const ESTADO: Record<EstadoPrivacidad, string> = {
  abierta: 'Abierta',
  en_proceso: 'En proceso',
  resuelta: 'Resuelta',
  rechazada: 'Rechazada',
}

export type SolicitudPrivacidad = {
  id: string
  cuenta: string
  nombre: string | null
  correo: string | null
  tipo: TipoPrivacidad
  estado: EstadoPrivacidad
  detalle: string | null
  llego: string
  /** Último día para responder (AAAA-MM-DD). */
  vence: string
  respuesta: string | null
  atendio: string | null
  resuelta: string | null
}

export type DatosPersona = {
  perfil: {
    nombre: string | null
    apellido: string | null
    telefono: string | null
    nacimiento: string | null
    estado: string
    desde: string
  }
  correo: string | null
  conteos: { eventos: number; reservas: number; favoritos: number; consentimientos: number }
  promociones: boolean
  /** Lo que impide borrar la cuenta, en palabras. */
  impedimentos: string[]
}

export const abierta = (s: SolicitudPrivacidad) =>
  s.estado === 'abierta' || s.estado === 'en_proceso'

export const esBorrado = (t: TipoPrivacidad) => t === 'cancelacion' || t === 'eliminacion'
export const esCopia = (t: TipoPrivacidad) => t === 'acceso' || t === 'portabilidad'

function revisar(error: { message: string; code?: string } | null) {
  if (error) throw new ErrorEquipo(error.message, error.code)
}

/** Días hábiles (lunes a viernes) desde `hoy` hasta `vence`; negativo si ya pasó. */
export function diasHabilesHasta(vence: string, hoy = new Date()): number {
  const [a, m, d] = vence.split('-').map(Number)
  const fin = new Date(a, m - 1, d)
  const ini = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate())
  // Cuenta los días hábiles después del primero y hasta el último, incluido.
  const [desde, hasta, signo] = fin >= ini ? [ini, fin, 1] : [fin, ini, -1]
  let n = 0
  for (const x = new Date(desde); x < hasta;) {
    x.setDate(x.getDate() + 1)
    if (x.getDay() !== 0 && x.getDay() !== 6) n++
  }
  return n * signo
}

/** Cómo va el plazo: beige si quedan 3 días hábiles o menos; rojo si ya venció. */
export function plazo(s: SolicitudPrivacidad, hoy = new Date()) {
  if (!abierta(s)) return { texto: 'Respondida', tono: undefined }
  const n = diasHabilesHasta(s.vence, hoy)
  if (n < 0)
    return {
      texto: `Venció hace ${-n} ${-n === 1 ? 'día hábil' : 'días hábiles'}`,
      tono: 'vencida' as const,
    }
  if (n === 0) return { texto: 'Vence hoy', tono: 'por_vencer' as const }
  return {
    texto: `${n} ${n === 1 ? 'día hábil' : 'días hábiles'}`,
    tono: n <= 3 ? ('por_vencer' as const) : undefined,
  }
}

export async function leerSolicitudes(client: SupabaseClient): Promise<SolicitudPrivacidad[]> {
  const { data, error } = await client.rpc('privacidad_lista')
  revisar(error)
  return (data ?? []) as SolicitudPrivacidad[]
}

export async function leerDatos(
  client: SupabaseClient,
  solicitud: string,
  completo = false,
): Promise<DatosPersona & Record<string, unknown>> {
  const { data, error } = await client.rpc('privacidad_datos', {
    p_solicitud: solicitud,
    p_completo: completo,
  })
  revisar(error)
  return data as DatosPersona & Record<string, unknown>
}

export async function marcarEnProceso(client: SupabaseClient, solicitud: string) {
  const { error } = await client.rpc('privacidad_en_proceso', { p_solicitud: solicitud })
  revisar(error)
}

export async function corregirDatos(
  client: SupabaseClient,
  solicitud: string,
  datos: { nombre: string; apellido: string; telefono: string },
) {
  const { error } = await client.rpc('privacidad_corregir', {
    p_solicitud: solicitud,
    p_nombre: datos.nombre,
    p_apellido: datos.apellido,
    p_telefono: datos.telefono,
  })
  revisar(error)
}

export async function apagarPromociones(client: SupabaseClient, solicitud: string) {
  const { error } = await client.rpc('privacidad_sin_promociones', { p_solicitud: solicitud })
  revisar(error)
}

export async function borrarDatos(client: SupabaseClient, solicitud: string) {
  const { error } = await client.rpc('privacidad_borrar', { p_solicitud: solicitud })
  revisar(error)
}

export async function cerrarSolicitud(
  client: SupabaseClient,
  solicitud: string,
  estado: 'resuelta' | 'rechazada',
  respuesta: string,
) {
  const { error } = await client.rpc('privacidad_cerrar', {
    p_solicitud: solicitud,
    p_estado: estado,
    p_respuesta: respuesta,
  })
  revisar(error)
}
