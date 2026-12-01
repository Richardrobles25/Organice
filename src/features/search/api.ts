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
}

export type FechaCercana = { day: string; free_count: number }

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
    proveedores: (proveedores.data ?? []) as Resultado[],
    cercanas: (cercanas.data ?? []) as FechaCercana[],
  }
}
