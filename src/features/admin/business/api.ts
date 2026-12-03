// Bloque B1 · RF-095 · Administración de negocios: la comisión propia de cada negocio (proveedores
// fundadores). Todo pasa por funciones de la base que revisan que la cuenta sea de administración.
import type { SupabaseClient } from '@supabase/supabase-js'

export type NegocioAdmin = {
  id: string
  nombre: string
  lugar: string
  status: string
  dueno: string
  correo: string
  fundador: boolean
  /** Comisión que paga (0 a 1): la propia o la general. */
  comision: number
  comisionPropia: boolean
  creado: string
}

export async function soyAdmin(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.rpc('soy_admin')
  if (error) return false
  return data === true
}

type Fila = {
  id: string
  nombre: string
  municipio: string | null
  estado: string | null
  status: string
  dueno: string | null
  correo: string | null
  fundador: boolean
  comision: number | string
  comision_propia: boolean
  creado: string
}

export async function leerNegocios(client: SupabaseClient): Promise<NegocioAdmin[]> {
  const { data, error } = await client.rpc('admin_negocios')
  if (error) throw error
  return ((data ?? []) as Fila[]).map((f) => ({
    id: f.id,
    nombre: f.nombre,
    lugar: [f.municipio, f.estado].filter(Boolean).join(', '),
    status: f.status,
    dueno: f.dueno?.trim() ?? '',
    correo: f.correo ?? '',
    fundador: f.fundador,
    comision: Number(f.comision),
    comisionPropia: f.comision_propia,
    creado: f.creado,
  }))
}

/** Pone la comisión propia (0 a 1) o la quita (`null`) para volver a la general. */
export async function fijarComision(
  client: SupabaseClient,
  negocio: string,
  tasa: number | null,
  motivo: string,
) {
  const { error } = await client.rpc('fijar_comision', {
    p_negocio: negocio,
    p_tasa: tasa,
    p_motivo: motivo,
  })
  if (error) throw new Error(error.message)
}

/** Estado del negocio en palabras. */
export const ESTADOS: Record<string, string> = {
  pendiente: 'En registro o revisión',
  aprobado: 'Aprobado',
  falta_info: 'Falta información',
  rechazado: 'Rechazado',
  suspendido: 'Suspendido',
}
