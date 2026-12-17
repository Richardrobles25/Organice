// RF-094 · Fotos por revisar (migración 20261220000002_revisar_fotos.sql).
import type { SupabaseClient } from '@supabase/supabase-js'

export type FotoPorRevisar = {
  id: string
  url: string
  seccion: string | null
  principal: boolean
  subida: string
  negocio: string
  nombre_negocio: string
  /** Sin servicio son el logo o la portada del negocio. */
  servicio: string | null
  nombre_servicio: string | null
}

export type GrupoFotos = {
  negocio: string
  nombre: string
  desde: string
  total: number
  lugares: { clave: string; nombre: string; fotos: FotoPorRevisar[] }[]
}

export async function leerFotosPorRevisar(client: SupabaseClient): Promise<FotoPorRevisar[]> {
  const { data, error } = await client.rpc('admin_fotos')
  if (error) throw error
  return (data ?? []) as FotoPorRevisar[]
}

export async function revisarFotos(
  client: SupabaseClient,
  fotos: string[],
  decision: 'aprobado' | 'rechazado',
  nota: string,
) {
  const { error } = await client.rpc('admin_revisar_fotos', {
    p_fotos: fotos,
    p_decision: decision,
    p_nota: nota.trim() || null,
  })
  if (error) throw new Error(error.message || 'No pudimos guardar la decisión. Inténtalo de nuevo.')
}

/** Por negocio (primero el que lleva más esperando) y, dentro, por servicio. */
export function agruparFotos(lista: FotoPorRevisar[]): GrupoFotos[] {
  const grupos = new Map<string, GrupoFotos>()
  for (const f of lista) {
    const g = grupos.get(f.negocio) ?? {
      negocio: f.negocio,
      nombre: f.nombre_negocio,
      desde: f.subida,
      total: 0,
      lugares: [],
    }
    grupos.set(f.negocio, g)
    g.total++
    const clave = f.servicio ?? f.negocio
    const lugar = g.lugares.find((x) => x.clave === clave)
    if (lugar) lugar.fotos.push(f)
    else
      g.lugares.push({
        clave,
        nombre: f.nombre_servicio ?? 'Logo y portada del negocio',
        fotos: [f],
      })
  }
  return [...grupos.values()]
}
