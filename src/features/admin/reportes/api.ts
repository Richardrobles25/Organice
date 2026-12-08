// Pieza 1.11 · Reportes de usuarios. La base revisa el permiso `moderar`.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorEquipo } from '../team/api'

export type TipoReporte = 'perfil' | 'negocio' | 'mensaje' | 'foto'
export type MotivoReporte = 'acoso' | 'fraude' | 'ofensivo' | 'falso' | 'spam' | 'otro'
export type EstadoReporte = 'abierto' | 'resuelto' | 'descartado'

export const TIPO: Record<TipoReporte, string> = {
  perfil: 'Perfil',
  negocio: 'Negocio',
  mensaje: 'Mensaje',
  foto: 'Foto',
}

export const MOTIVO: Record<MotivoReporte, string> = {
  acoso: 'Acoso',
  fraude: 'Fraude o engaño',
  ofensivo: 'Contenido ofensivo',
  falso: 'Cuenta o datos falsos',
  spam: 'Spam',
  otro: 'Otro',
}

export const ESTADO: Record<EstadoReporte, string> = {
  abierto: 'Abierto',
  resuelto: 'Resuelto',
  descartado: 'Descartado',
}

/** Acoso y fraude se atienden primero (en rojo). */
export const urgente = (m: MotivoReporte) => m === 'acoso' || m === 'fraude'

export type Reporte = {
  id: string
  tipo: TipoReporte
  objetivo: string
  nombre: string | null
  motivo: MotivoReporte
  detalle: string | null
  estado: EstadoReporte
  accion: 'ninguna' | 'advertencia' | null
  nota: string | null
  reporto: string | null
  atendio: string | null
  llego: string
  resuelto: string | null
  contenido: string | null
  veces: number
}

export async function leerReportes(client: SupabaseClient): Promise<Reporte[]> {
  const { data, error } = await client.rpc('reportes_lista')
  if (error) throw new ErrorEquipo(error.message, error.code)
  return (data ?? []) as Reporte[]
}

export async function resolverReporte(
  client: SupabaseClient,
  id: string,
  estado: 'resuelto' | 'descartado',
  accion: 'ninguna' | 'advertencia',
  nota: string,
) {
  const { error } = await client.rpc('resolver_reporte', {
    p_reporte: id,
    p_estado: estado,
    p_accion: accion,
    p_nota: nota,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
}
