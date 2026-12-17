import type { SupabaseClient } from '@supabase/supabase-js'
import type { Unidad } from '@/features/provider/catalogo/catalogo'

// RF-085 y RF-095 · Lo que se enseña de los servicios de un negocio en Administración · Negocios.
// Las reglas de la base deciden qué ve cada rol; aquí no hay datos de contacto.

export type FotoServicio = {
  id: string
  url: string
  seccion: string | null
  pendiente: boolean
}

export type DetalleServicio = {
  id: string
  descripcion: string | null
  minimo: number | null
  maximo: number | null
  minutos: number | null
  incluye: string[]
  adicionales: { nombre: string; precio: number }[]
  /** El más bajo de sus precios. */
  precio: { monto: number; unidad: Unidad } | null
  variasTarifas: boolean
  fotos: FotoServicio[]
}

type Fila = {
  id: string
  description: string | null
  capacity_min: number | null
  capacity_max: number | null
  duration_min: number | null
  included_items: string[] | null
  prices: { amount: number | string; unit: Unidad }[] | null
  service_addons: { name: string; price: number | string }[] | null
}

type FilaFoto = {
  id: string
  url: string
  service_id: string | null
  type: string
  section: string | null
  position: number
  is_main: boolean
  moderation_status: string
}

export async function leerServicios(
  client: SupabaseClient,
  negocio: string,
): Promise<Record<string, DetalleServicio>> {
  const [servicios, fotos] = await Promise.all([
    client
      .from('services')
      .select(
        'id, description, capacity_min, capacity_max, duration_min, included_items, prices(amount, unit), service_addons(name, price)',
      )
      .eq('provider_id', negocio),
    client
      .from('media')
      .select('id, url, service_id, type, section, position, is_main, moderation_status')
      .eq('provider_id', negocio),
  ])
  if (servicios.error) throw servicios.error
  // Si las fotos fallan, los servicios se ven igual.
  const todas = ((fotos.data ?? []) as FilaFoto[])
    .filter((f) => f.type === 'foto' && f.moderation_status !== 'rechazado')
    .sort((a, b) => Number(b.is_main) - Number(a.is_main) || a.position - b.position)

  return Object.fromEntries(
    ((servicios.data ?? []) as unknown as Fila[]).map((x) => {
      const precios = [...(x.prices ?? [])].sort((a, b) => Number(a.amount) - Number(b.amount))
      const detalle: DetalleServicio = {
        id: x.id,
        descripcion: x.description,
        minimo: x.capacity_min,
        maximo: x.capacity_max,
        minutos: x.duration_min,
        incluye: x.included_items ?? [],
        adicionales: (x.service_addons ?? []).map((a) => ({
          nombre: a.name,
          precio: Number(a.price),
        })),
        precio: precios[0] ? { monto: Number(precios[0].amount), unidad: precios[0].unit } : null,
        variasTarifas: precios.length > 1,
        fotos: todas
          .filter((f) => f.service_id === x.id)
          .map((f) => ({
            id: f.id,
            url: f.url,
            seccion: f.section,
            pendiente: f.moderation_status === 'pendiente',
          })),
      }
      return [x.id, detalle]
    }),
  )
}
