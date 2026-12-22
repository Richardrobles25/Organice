// Bloque A5 · RF-040 · Visitas al lugar (20261223000001_visitas.sql). La base decide qué horas están
// libres y quién puede qué; aquí solo se piden los datos.
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'

export type Visita = {
  id: string
  /** Fecha y hora local del lugar: `2027-02-13T10:00`. */
  inicio: string
  fin: string
  estado: 'confirmada' | 'cancelada' | 'realizada'
  personas: number
  nota: string | null
  canceladaPor: 'cliente' | 'proveedor' | null
  motivo: string | null
  servicio: { id: string; nombre: string } | null
  negocio: { id: string; nombre: string; slug: string }
  /** Solo para el cliente. */
  direccion?: string | null
  colonia?: string | null
  /** Solo para el proveedor: el nombre, sin datos de contacto. */
  cliente?: string | null
}

export type HorasLibres = { minutos: number; dias: { dia: string; horas: string[] }[] }

export type Horario = { dia: number; inicio: string; fin: string }
export type Ajustes = { minutos: number; horarios: Horario[] }
export type Rango = { inicio: string; fin: string }
/** El horario de visitas de una fecha. `especial`: es distinto al de siempre (abierto, cambiado o cerrado). */
export type DiaVisitas = { dia: string; especial: boolean; horarios: Rango[] }
export type CalendarioVisitas = { minutos: number; dias: DiaVisitas[] }

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

/** `null` si el negocio no recibe visitas. */
export const horasLibres = (
  client: SupabaseClient,
  servicio: string,
  desde: string,
  hasta: string,
  /** Al cambiar la hora: la visita que se mueve, para que su hora actual no estorbe. */
  visita?: string,
) =>
  rpc<HorasLibres | null>(client, 'visit_slots', {
    p_service: servicio,
    p_from: desde,
    p_to: hasta,
    p_visit: visita ?? null,
  })

export const agendarVisita = (
  client: SupabaseClient,
  servicio: string,
  inicio: string,
  personas: number,
  nota: string,
) =>
  rpc<Visita>(client, 'book_visit', {
    p_service: servicio,
    p_inicio: inicio,
    p_people: personas,
    p_note: nota,
  })

export const cambiarHora = (client: SupabaseClient, visita: string, inicio: string) =>
  rpc<Visita>(client, 'reschedule_visit', { p_visit: visita, p_inicio: inicio })

export const cancelarVisita = (client: SupabaseClient, visita: string, motivo: string) =>
  rpc<Visita>(client, 'cancel_visit', { p_visit: visita, p_reason: motivo })

export const misVisitas = (client: SupabaseClient) => rpc<Visita[]>(client, 'my_visits')

export const visitasDelNegocio = (
  client: SupabaseClient,
  negocio: string,
  desde: string,
  hasta: string,
) => rpc<Visita[]>(client, 'list_visits', { p_provider: negocio, p_from: desde, p_to: hasta })

export const leerAjustes = (client: SupabaseClient, negocio: string) =>
  rpc<Ajustes>(client, 'visit_settings', { p_provider: negocio })

export const guardarAjustes = (client: SupabaseClient, negocio: string, ajustes: Ajustes) =>
  rpc<Ajustes>(client, 'save_visit_settings', {
    p_provider: negocio,
    p_minutes: ajustes.minutos,
    p_hours: ajustes.horarios,
  })

/** El horario de visitas de cada día entre dos fechas (hasta 62 días). */
export const calendarioVisitas = (
  client: SupabaseClient,
  negocio: string,
  desde: string,
  hasta: string,
) =>
  rpc<CalendarioVisitas>(client, 'visit_calendar', {
    p_provider: negocio,
    p_from: desde,
    p_to: hasta,
  })

/**
 * Cambia el horario de visitas de un día. `null`: vuelve al de siempre; `[]`: ese día no hay
 * visitas. Las que ya estaban agendadas se quedan.
 */
export const guardarDia = (
  client: SupabaseClient,
  negocio: string,
  dia: string,
  horarios: Rango[] | null,
) =>
  rpc<DiaVisitas>(client, 'save_visit_day', {
    p_provider: negocio,
    p_day: dia,
    p_hours: horarios,
  })

/** La visita sigue en pie y todavía no pasa. */
export const vigente = (v: Visita) => v.estado === 'confirmada'

export const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : 'Revisa tu internet e inténtalo de nuevo.'
