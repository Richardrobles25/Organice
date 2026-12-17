// Consultas de búsqueda (migraciones 20261201000001_busqueda.sql y 20261220000001_servicios_en_busqueda.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Busqueda } from './busqueda'

/** Un servicio libre. `name` es el nombre del servicio; `business`, el del negocio que lo ofrece. */
export type Resultado = {
  service_id: string
  name: string
  provider_id: string
  slug: string
  business: string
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
  /** Su portada, si ya está aprobada. */
  photo?: string | null
}

export type FechaCercana = { day: string; free_count: number }

export async function buscar(client: SupabaseClient, busqueda: Busqueda) {
  const parametros = {
    p_date: busqueda.fecha,
    p_guests: busqueda.invitados,
    p_category: busqueda.categoria,
  }
  const [proveedores, cercanas] = await Promise.all([
    client.rpc('search_services', parametros),
    client.rpc('search_nearby_dates', parametros),
  ])
  const error = proveedores.error ?? cercanas.error
  if (error) throw error
  return {
    proveedores: (proveedores.data ?? []) as Resultado[],
    cercanas: (cercanas.data ?? []) as FechaCercana[],
  }
}

export type ResumenCategoria = {
  slug: string
  name: string
  /** Servicios libres en la fecha; `null` si no se pidió fecha. */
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

/** Servicios libres de una categoría en una fecha, sin filtrar por invitados. */
export async function libresDeCategoria(client: SupabaseClient, categoria: string, fecha: string) {
  const { data, error } = await client.rpc('search_services', {
    p_date: fecha,
    p_guests: null,
    p_category: categoria,
  })
  if (error) throw error
  return (data ?? []) as Resultado[]
}
