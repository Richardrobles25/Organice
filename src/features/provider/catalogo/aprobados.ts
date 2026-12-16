// Bloque B1 · RF-085: los avisos `servicio_aprobado` sin leer (los escribe la base cuando el servicio
// se publica al aprobarse sus permisos). Se leen del servidor: funciona en cualquier dispositivo.
import type { SupabaseClient } from '@supabase/supabase-js'
import { leerMiNegocio } from '../registro/api'

export type AvisoAprobado = { id: string; servicio: string }

export async function leerAprobados(client: SupabaseClient): Promise<AvisoAprobado[]> {
  const { data, error } = await client
    .from('notifications')
    .select('id, data')
    .eq('type', 'servicio_aprobado')
    .is('read_at', null)
  if (error) throw error
  return ((data ?? []) as { id: string; data: { servicio_id?: string } }[]).map((n) => ({
    id: n.id,
    servicio: n.data.servicio_id ?? '',
  }))
}

export async function marcarVistos(client: SupabaseClient, avisos: AvisoAprobado[]) {
  if (!avisos.length) return
  await client
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .in(
      'id',
      avisos.map((x) => x.id),
    )
}

/** Al iniciar sesión: ¿le aprobaron servicios que no ha visto? Si algo falla, entra como siempre. */
export async function hayServiciosAprobados(client: SupabaseClient): Promise<boolean> {
  try {
    if (!(await leerAprobados(client)).length) return false
    // Con el negocio suspendido no puede abrir "Servicios".
    return (await leerMiNegocio(client))?.status === 'aprobado'
  } catch {
    return false
  }
}
