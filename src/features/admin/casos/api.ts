// Pieza 1.11 · Casos de soporte. La base revisa el permiso `atender_casos`.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorEquipo } from '../team/api'

export type Canal = 'correo' | 'whatsapp' | 'telefono' | 'app'
export type Prioridad = 'normal' | 'urgente'
export type EstadoCaso = 'abierto' | 'esperando_cliente' | 'resuelto'

export const CANAL: Record<Canal, string> = {
  correo: 'Correo',
  whatsapp: 'WhatsApp',
  telefono: 'Teléfono',
  app: 'App',
}

export const ESTADO: Record<EstadoCaso, string> = {
  abierto: 'Abierto',
  esperando_cliente: 'Esperando cliente',
  resuelto: 'Resuelto',
}

export type Caso = {
  id: string
  folio: number
  asunto: string
  persona: string | null
  contacto: string | null
  canal: Canal
  prioridad: Prioridad
  estado: EstadoCaso
  responsable: string | null
  responsable_nombre: string | null
  vence: string
  creado: string
  actualizado: string
}

export type Evento = {
  id: string
  tipo: 'creado' | 'mensaje' | 'nota' | 'respuesta' | 'estado' | 'asignado'
  autor: string | null
  texto: string | null
  creado: string
}

export type Persona = { id: string; nombre: string | null }
export type Guardada = { id: string; titulo: string; texto: string }

function revisar(error: { message: string; code?: string } | null) {
  if (error) throw new ErrorEquipo(error.message, error.code)
}

/** Plazo: beige si quedan menos de 2 horas, rojo si ya venció. Los resueltos no tienen plazo. */
export function plazo(c: Caso, ahora = Date.now()): 'vencido' | 'por_vencer' | null {
  if (c.estado !== 'abierto') return null
  const falta = new Date(c.vence).getTime() - ahora
  if (falta < 0) return 'vencido'
  if (falta < 2 * 3600_000) return 'por_vencer'
  return null
}

export async function leerCasos(client: SupabaseClient): Promise<Caso[]> {
  const { data, error } = await client.rpc('casos_lista')
  revisar(error)
  return (data ?? []) as Caso[]
}

export async function leerHistorial(client: SupabaseClient, caso: string): Promise<Evento[]> {
  const { data, error } = await client.rpc('caso_historial', { p_caso: caso })
  revisar(error)
  return (data ?? []) as Evento[]
}

export async function crearCaso(
  client: SupabaseClient,
  c: { correo: string; asunto: string; canal: Canal; prioridad: Prioridad; mensaje: string },
): Promise<string> {
  const { data, error } = await client.rpc('crear_caso', {
    p_correo: c.correo,
    p_asunto: c.asunto,
    p_canal: c.canal,
    p_prioridad: c.prioridad,
    p_mensaje: c.mensaje,
  })
  revisar(error)
  return data as string
}

export async function comentar(
  client: SupabaseClient,
  caso: string,
  tipo: 'nota' | 'respuesta' | 'mensaje',
  texto: string,
) {
  const { error } = await client.rpc('comentar_caso', {
    p_caso: caso,
    p_tipo: tipo,
    p_texto: texto,
  })
  revisar(error)
}

export async function asignar(client: SupabaseClient, caso: string, persona: string | null) {
  const { error } = await client.rpc('asignar_caso', { p_caso: caso, p_persona: persona })
  revisar(error)
}

export async function cambiarEstado(client: SupabaseClient, caso: string, estado: EstadoCaso) {
  const { error } = await client.rpc('cambiar_estado_caso', { p_caso: caso, p_estado: estado })
  revisar(error)
}

export async function leerResponsables(client: SupabaseClient): Promise<Persona[]> {
  const { data, error } = await client.rpc('casos_responsables')
  revisar(error)
  return (data ?? []) as Persona[]
}

export async function leerGuardadas(client: SupabaseClient): Promise<Guardada[]> {
  const { data, error } = await client.rpc('respuestas_guardadas')
  revisar(error)
  return (data ?? []) as Guardada[]
}
