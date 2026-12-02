// Bloque B1 · RF-056: funciones `guardar_negocio` y `mi_negocio`
// (migración 20261202000001_registro_proveedor.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import type { MexicoTimeZone } from '@/shared/lib/formato'

export type Negocio = {
  nombre: string
  categorias: string[]
  estado: string
  municipio: string
  colonia: string
  zonaHoraria: MexicoTimeZone
  whatsapp: string
  descripcion: string
}

export type MiNegocio = Negocio & {
  id: string
  status: string
  enviado: boolean
}

type Fila = {
  id: string
  name: string
  description: string | null
  state: string | null
  municipality: string | null
  colonia: string | null
  time_zone: MexicoTimeZone
  status: string
  submitted_at: string | null
  categorias: string[]
  whatsapp: string | null
}

/** El negocio de quien está dentro, o `null` si todavía no lo registra. */
export async function leerMiNegocio(client: SupabaseClient): Promise<MiNegocio | null> {
  const { data, error } = await client.rpc('mi_negocio')
  if (error) throw error
  const fila = ((data ?? []) as Fila[])[0]
  if (!fila) return null
  return {
    id: fila.id,
    nombre: fila.name,
    categorias: fila.categorias,
    estado: fila.state ?? '',
    municipio: fila.municipality ?? '',
    colonia: fila.colonia ?? '',
    zonaHoraria: fila.time_zone,
    // La base lo guarda con +52; en el campo se escriben solo los 10 dígitos.
    whatsapp: (fila.whatsapp ?? '').replace(/^\+52/, ''),
    descripcion: fila.description ?? '',
    status: fila.status,
    enviado: fila.submitted_at !== null || fila.status !== 'pendiente',
  }
}

/** Crea o actualiza el borrador del negocio (paso 1). Devuelve su id. */
export async function guardarNegocio(client: SupabaseClient, n: Negocio): Promise<string> {
  const { data, error } = await client.rpc('guardar_negocio', {
    p_nombre: n.nombre,
    p_categorias: n.categorias,
    p_estado: n.estado,
    p_municipio: n.municipio,
    p_colonia: n.colonia,
    p_zona_horaria: n.zonaHoraria,
    p_whatsapp: n.whatsapp,
    p_descripcion: n.descripcion,
  })
  if (error) throw error
  return data as string
}
