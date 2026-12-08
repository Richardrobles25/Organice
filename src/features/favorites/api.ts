// RF-026 · Favoritos (tabla `favorites` y funciones de la migración 20261209000003_favoritos.sql).
import type { SupabaseClient } from '@supabase/supabase-js'

export type Favorito = {
  provider_id: string
  slug: string
  name: string
  colonia: string | null
  category_slug: string
  category_name: string
  capacity_max: number | null
  price_from: number | string | null
  price_unit: 'fijo' | 'persona' | 'hora' | 'dia' | null
  rating_avg: number | string | null
  premium: boolean
  photo: string | null
  /** Si tiene algo libre en la fecha pedida; `null` si no se pidió fecha. */
  is_free: boolean | null
  saved_at: string
  /** Solo en una lista compartida: nombre de pila de quien la comparte. */
  owner_name?: string | null
}

/** Los negocios que la persona tiene guardados (solo sus identificadores). */
export async function idsGuardados(client: SupabaseClient, usuario: string): Promise<string[]> {
  const { data, error } = await client
    .from('favorites')
    .select('provider_id')
    .eq('user_id', usuario)
  if (error) throw error
  return ((data ?? []) as { provider_id: string }[]).map((f) => f.provider_id)
}

export async function guardar(client: SupabaseClient, usuario: string, proveedor: string) {
  const { error } = await client
    .from('favorites')
    .upsert(
      { user_id: usuario, provider_id: proveedor },
      { onConflict: 'user_id,provider_id', ignoreDuplicates: true },
    )
  if (error) throw error
}

export async function quitar(client: SupabaseClient, usuario: string, proveedor: string) {
  const { error } = await client
    .from('favorites')
    .delete()
    .eq('user_id', usuario)
    .eq('provider_id', proveedor)
  if (error) throw error
}

export async function misFavoritos(client: SupabaseClient, fecha: string | null) {
  const { data, error } = await client.rpc('my_favorites', { p_date: fecha || null })
  if (error) throw error
  return (data ?? []) as Favorito[]
}

/** Código del enlace para compartir la lista (se crea la primera vez). */
export async function codigoParaCompartir(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('share_favorites')
  if (error || typeof data !== 'string') throw error ?? new Error('Sin código')
  return data
}

export async function favoritosCompartidos(
  client: SupabaseClient,
  codigo: string,
  fecha: string | null,
) {
  const { data, error } = await client.rpc('shared_favorites', {
    p_token: codigo,
    p_date: fecha || null,
  })
  if (error) throw error
  return (data ?? []) as Favorito[]
}
