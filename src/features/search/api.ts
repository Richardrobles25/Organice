// Consultas de búsqueda (funciones de la migración 20261201000001_busqueda.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Busqueda } from './busqueda'

export type Resultado = {
  provider_id: string
  slug: string
  name: string
  colonia: string | null
  rating_avg: number | string | null
  premium: boolean
  capacity_max: number | null
  price_from: number | string | null
  price_unit: 'fijo' | 'persona' | 'hora' | 'dia' | null
  /** RF-016/017 · Para filtrar y ordenar (migración 20261208000006). */
  included_items?: string[] | null
  bookings_count?: number | null
  lat?: number | null
  lng?: number | null
  /** Foto principal de un servicio suyo de la categoría; la agrega `conFotos`. */
  photo?: string
}

export type FechaCercana = { day: string; free_count: number }

/**
 * Pone a cada proveedor su foto: la principal de un servicio publicado de esa categoría.
 * Solo las aprobadas (el dueño y administración también leen las pendientes, así que se filtra).
 * Si las fotos fallan, los resultados se enseñan igual.
 */
async function conFotos(client: SupabaseClient, categoria: string, proveedores: Resultado[]) {
  if (!proveedores.length) return proveedores
  try {
    const { data, error } = await client
      .from('media')
      .select('provider_id, url, services!inner(active, categories!inner(slug))')
      .eq('type', 'foto')
      .eq('moderation_status', 'aprobado')
      .eq('services.active', true)
      .eq('services.categories.slug', categoria)
      .in(
        'provider_id',
        proveedores.map((p) => p.provider_id),
      )
      .order('is_main', { ascending: false })
      .order('position')
      .order('created_at')
    if (error) throw error
    const fotos = new Map<string, string>()
    for (const f of (data ?? []) as { provider_id: string; url: string }[]) {
      if (!fotos.has(f.provider_id)) fotos.set(f.provider_id, f.url)
    }
    return proveedores.map((p) => ({ ...p, photo: fotos.get(p.provider_id) }))
  } catch {
    return proveedores
  }
}

export async function buscar(client: SupabaseClient, busqueda: Busqueda) {
  const parametros = {
    p_date: busqueda.fecha,
    p_guests: busqueda.invitados,
    p_category: busqueda.categoria,
  }
  const [proveedores, cercanas] = await Promise.all([
    client.rpc('search_providers', parametros),
    client.rpc('search_nearby_dates', parametros),
  ])
  const error = proveedores.error ?? cercanas.error
  if (error) throw error
  return {
    proveedores: await conFotos(
      client,
      busqueda.categoria,
      (proveedores.data ?? []) as Resultado[],
    ),
    cercanas: (cercanas.data ?? []) as FechaCercana[],
  }
}

export type ResumenCategoria = {
  slug: string
  name: string
  /** Proveedores libres en la fecha; `null` si no se pidió fecha. */
  free_count: number | null
  price_from: number | string | null
  price_unit: 'fijo' | 'persona' | 'hora' | 'dia' | null
}

/** RF-014 · Las 7 categorías con su contador de libres y el precio más bajo. */
export async function resumenCategorias(client: SupabaseClient, fecha: string | null) {
  const { data, error } = await client.rpc('category_overview', { p_date: fecha })
  if (error) throw error
  return (data ?? []) as ResumenCategoria[]
}

/** Proveedores libres de una categoría en una fecha, sin filtrar por invitados. */
export async function libresDeCategoria(client: SupabaseClient, categoria: string, fecha: string) {
  const { data, error } = await client.rpc('search_providers', {
    p_date: fecha,
    p_guests: null,
    p_category: categoria,
  })
  if (error) throw error
  return conFotos(client, categoria, (data ?? []) as Resultado[])
}
