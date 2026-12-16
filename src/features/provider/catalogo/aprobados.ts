// Bloque B1 · RF-085: los avisos `servicio_aprobado` sin leer (los escribe la base cuando el servicio
// se publica al aprobarse sus permisos). Se leen del servidor: funciona en cualquier dispositivo.
import type { SupabaseClient } from '@supabase/supabase-js'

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

/** Al pasar a modo proveedor: ¿le aprobaron servicios que no ha visto? Si tarda o falla, no. */
export function hayServiciosAprobados(client: SupabaseClient): Promise<boolean> {
  return Promise.race([
    leerAprobados(client).then(
      (avisos) => avisos.length > 0,
      () => false,
    ),
    new Promise<boolean>((listo) => setTimeout(() => listo(false), 2000)),
  ])
}
