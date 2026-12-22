// Bloque B5 · Reclamaciones de pago en el panel (RF-076). La base revisa `ver_dinero` para leerlas y
// `atender_reclamaciones` para responderlas.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorEquipo } from '../team/api'

export type EstadoReclamacion = 'abierta' | 'en_proceso' | 'resuelta'

export type ReclamacionPago = {
  id: string
  folio: string
  negocio: string
  dueno: string | null
  reservaFolio: string
  dia: string
  esperado: number
  recibido: number
  descripcion: string
  estado: EstadoReclamacion
  creada: string
  responder: string
  respuesta: string | null
  respondida: string | null
  atendio: string | null
  /** La pasarela ya liberó todos los cobros de la reserva. */
  liberado: boolean
}

export const ESTADO_RECLAMACION: Record<EstadoReclamacion, string> = {
  abierta: 'Sin responder',
  en_proceso: 'En revisión',
  resuelta: 'Resuelta',
}

/** Sin primera respuesta y con el plazo de 24 horas hábiles vencido. */
export const vencida = (r: ReclamacionPago, ahora: number) =>
  r.estado === 'abierta' && new Date(r.responder).getTime() < ahora

export async function leerReclamacionesPago(client: SupabaseClient): Promise<ReclamacionPago[]> {
  const { data, error } = await client.rpc('reclamaciones_pagos')
  if (error) throw new ErrorEquipo(error.message, error.code)
  return (data ?? []) as ReclamacionPago[]
}

export async function responderReclamacion(
  client: SupabaseClient,
  id: string,
  estado: 'en_proceso' | 'resuelta',
  respuesta: string,
) {
  const { error } = await client.rpc('responder_reclamacion', {
    p_reclamacion: id,
    p_estado: estado,
    p_respuesta: respuesta,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
}
