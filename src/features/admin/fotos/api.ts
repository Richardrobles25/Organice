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
  /** El servicio todavía no se publica: se revisan junto con sus permisos. */
  primera?: boolean
}

export type GrupoFotos = {
  negocio: string
  nombre: string
  desde: string
  total: number
  lugares: { clave: string; nombre: string; fotos: FotoPorRevisar[] }[]
}

export type LugarFotos = GrupoFotos['lugares'][number]
export type DecisionFotos = 'aprobado' | 'rechazado'
export type AvisoFotos = { tipo: 'bien' | 'error'; texto: string }

export const contarFotos = (n: number) => `${n} ${n === 1 ? 'foto' : 'fotos'}`

/** Dónde se revisan: las de un servicio nuevo, con sus permisos; las demás, en Fotos. */
export const dondeRevisar = (l: LugarFotos) =>
  l.fotos[0].primera ? `/admin/permisos?ver=fotos:${l.clave}` : `/admin/fotos?ver=${l.clave}`

/** Cuántos pendientes suma cada módulo del menú. */
export function repartirFotos(lista: FotoPorRevisar[]) {
  const nuevas = lista.filter((f) => f.primera)
  return {
    serviciosNuevos: new Set(nuevas.map((f) => f.servicio)).size,
    sueltas: lista.length - nuevas.length,
  }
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
