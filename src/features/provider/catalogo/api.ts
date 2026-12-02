// Bloque B1 · RF-062 y RF-063: funciones `mi_catalogo` y `guardar_servicio`
// (migración 20261203000001_catalogo.sql) y fotos de cada servicio (tabla `media`).
import type { SupabaseClient } from '@supabase/supabase-js'
import { urlPublica } from '@/shared/lib/archivos'
import type { Tarifa, TipoServicio, Unidad } from './catalogo'

export type Servicio = {
  id: string
  nombre: string
  descripcion: string
  tipo: TipoServicio
  categoria: string
  publicado: boolean
  capacidadMax: number | null
  duracionHoras: number | null
  incluye: string[]
  /** El anticipo propio del servicio; `null` = usa el del negocio. */
  anticipoPct: number | null
  exigeAnticipo: boolean | null
  /** El que realmente aplica (propio o del negocio). */
  anticipoPctEfectivo: number
  exigeAnticipoEfectivo: boolean
  precioDesde: number | null
  unidad: Unidad | null
  foto: string | null
  tarifas: Tarifa[]
}

type Fila = {
  id: string
  name: string
  description: string | null
  kind: TipoServicio
  categoria: string
  active: boolean
  capacity_max: number | null
  duration_min: number | null
  included_items: string[]
  deposit_pct: number | null
  requires_deposit: boolean | null
  deposit_pct_efectivo: number
  requires_deposit_efectivo: boolean
  price_from: number | string | null
  price_unit: Unidad | null
  foto: string | null
  tarifas: {
    temporada: string | null
    meses: number[] | null
    dias: number[] | null
    unidad: Unidad
    monto: number | string
  }[]
}

export async function leerCatalogo(client: SupabaseClient): Promise<Servicio[]> {
  const { data, error } = await client.rpc('mi_catalogo')
  if (error) throw error
  return ((data ?? []) as Fila[]).map((f) => ({
    id: f.id,
    nombre: f.name,
    descripcion: f.description ?? '',
    tipo: f.kind,
    categoria: f.categoria,
    publicado: f.active,
    capacidadMax: f.capacity_max,
    duracionHoras: f.duration_min ? f.duration_min / 60 : null,
    incluye: f.included_items ?? [],
    anticipoPct: f.deposit_pct,
    exigeAnticipo: f.requires_deposit,
    anticipoPctEfectivo: f.deposit_pct_efectivo,
    exigeAnticipoEfectivo: f.requires_deposit_efectivo,
    precioDesde: f.price_from === null ? null : Number(f.price_from),
    unidad: f.price_unit,
    foto: f.foto,
    tarifas: f.tarifas.map((t) => ({ ...t, monto: Number(t.monto) })),
  }))
}

export type DatosServicio = {
  nombre: string
  descripcion: string
  categoria: string
  tipo: TipoServicio
  capacidadMax: number | null
  duracionHoras: number | null
  incluye: string[]
  anticipoPct: number | null
  exigeAnticipo: boolean | null
  tarifas: Tarifa[]
  publicar: boolean
}

/** Crea (`id` vacío) o actualiza un servicio con sus tarifas. Devuelve su id. */
export async function guardarServicio(
  client: SupabaseClient,
  id: string | null,
  d: DatosServicio,
): Promise<string> {
  const { data, error } = await client.rpc('guardar_servicio', {
    p_servicio: id,
    p_datos: {
      nombre: d.nombre,
      descripcion: d.descripcion,
      categoria: d.categoria,
      tipo: d.tipo,
      capacidad_max: d.capacidadMax,
      duracion_horas: d.duracionHoras,
      incluye: d.incluye,
      anticipo_pct: d.anticipoPct,
      exige_anticipo: d.exigeAnticipo,
      publicar: d.publicar,
      tarifas: d.tarifas.map((t) => ({
        temporada: t.temporada,
        meses: t.meses,
        dias: t.dias,
        unidad: t.unidad,
        monto: t.monto,
      })),
    },
  })
  if (error) throw error
  return data as string
}

/** Anticipo por defecto del negocio, para un servicio nuevo. */
export async function anticipoDelNegocio(client: SupabaseClient, negocio: string) {
  const { data, error } = await client
    .from('providers')
    .select('deposit_pct, requires_deposit_to_book')
    .eq('id', negocio)
    .single()
  if (error) throw error
  return { pct: data.deposit_pct as number, exige: data.requires_deposit_to_book as boolean }
}

export type Foto = { id: string; url: string; principal: boolean }

export async function fotosDelServicio(client: SupabaseClient, servicio: string): Promise<Foto[]> {
  const { data, error } = await client
    .from('media')
    .select('id, url, is_main')
    .eq('service_id', servicio)
    .eq('type', 'foto')
    .order('position')
  if (error) throw error
  return (data ?? []).map((m) => ({ id: m.id, url: m.url, principal: m.is_main }))
}

/** Registra una foto ya subida a `publico/proveedores/<negocio>/servicios/<servicio>/`. */
export async function agregarFoto(
  client: SupabaseClient,
  negocio: string,
  servicio: string,
  ruta: string,
  principal: boolean,
  posicion: number,
) {
  const { error } = await client.from('media').insert({
    provider_id: negocio,
    service_id: servicio,
    type: 'foto',
    url: urlPublica(client, ruta),
    is_main: principal,
    position: posicion,
  })
  if (error) throw error
}

export async function quitarFoto(client: SupabaseClient, foto: Foto) {
  const { error } = await client.from('media').delete().eq('id', foto.id)
  if (error) throw error
  // El archivo también se borra (la ruta va después de "/publico/").
  const ruta = foto.url.split('/publico/')[1]
  if (ruta) await client.storage.from('publico').remove([decodeURIComponent(ruta)])
}
