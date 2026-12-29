// RF-020 y RF-021 · Lo que se ve de un proveedor y su calendario. Los permisos de la base (RLS)
// ya limitan a negocios aprobados; nunca se pide teléfono, correo ni WhatsApp (anti-fuga).
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  aTarifa,
  COLUMNAS_TARIFA,
  type FilaTarifa,
  type OpcionExtra,
} from '@/features/bookings/api'
import type { Tarifa, Unidad } from '@/shared/lib/tarifas'

export type { Unidad }

export type Servicio = {
  id: string
  name: string
  description: string | null
  kind: 'principal' | 'extra'
  categoria: string
  capacityMax: number | null
  durationMin: number | null
  incluye: string[]
  /** RF-063 · Cargos extra con precio fijo que el cliente puede agregar. */
  extras: OpcionExtra[]
  /** El más bajo de sus precios; `null` si no tiene. */
  precio: { amount: number; unit: Unidad } | null
  /** RF-062 · El precio normal y los de ciertas fechas o días ("Navidad"). */
  tarifas: Tarifa[]
  anticipoPct: number
  pideAnticipo: boolean
  /** Regla P05 · Cuántos días antes del evento se paga el saldo. */
  saldoDias: number
  /** RF-126 · Cuántos días seguidos se puede rentar (1 = un solo día). */
  diasMax: number
  /** Descuento por rentar varios días; `null` si no hay. */
  descuento: { pct: number; desde: number } | null
  /** La del lugar, si el servicio tiene dirección propia. */
  colonia: string | null
}

export type Foto = {
  id: string
  url: string
  serviceId: string | null
  principal: boolean
  seccion: string | null
  /** En revisión: solo la ve el dueño del negocio. */
  pendiente: boolean
}

export type Ficha = {
  id: string
  /** Cuenta dueña del negocio: no puede apartar sus propios servicios. */
  dueno: string
  name: string
  description: string | null
  colonia: string | null
  timeZone: string
  rating: number | null
  premium: boolean
  politicaCancelacion: string | null
  servicios: Servicio[]
  fotos: Foto[]
}

type FilaServicio = {
  id: string
  name: string
  description: string | null
  kind: 'principal' | 'extra'
  capacity_max: number | null
  duration_min: number | null
  included_items: string[] | null
  deposit_pct: number | null
  requires_deposit: boolean | null
  address_colonia: string | null
  multi_day_max: number | null
  multi_day_discount_pct: number | null
  multi_day_discount_from: number | null
  categories: { slug: string } | null
  balance_due_days: number | null
  prices: FilaTarifa[]
  service_addons: { id: string; name: string; price: number | string; max_quantity: number }[]
}

/** `null` si el negocio no existe o no está publicado. */
export async function cargarFicha(
  client: SupabaseClient,
  slug: string,
  yo?: string,
): Promise<Ficha | null> {
  const negocio = await client
    .from('providers')
    .select(
      'id, owner_id, name, description, colonia, time_zone, rating_avg, premium_badge, deposit_pct, requires_deposit_to_book, cancellation_policy',
    )
    .eq('slug', slug)
    .eq('status', 'aprobado')
    .maybeSingle()
  if (negocio.error) throw negocio.error
  const p = negocio.data
  if (!p) return null

  const [servicios, fotos] = await Promise.all([
    client
      .from('services')
      .select(
        `id, name, description, kind, capacity_max, duration_min, included_items, deposit_pct, requires_deposit, balance_due_days, address_colonia, multi_day_max, multi_day_discount_pct, multi_day_discount_from, categories(slug), prices(${COLUMNAS_TARIFA}), service_addons(id, name, price, max_quantity)`,
      )
      .eq('provider_id', p.id)
      .eq('active', true)
      .order('created_at')
      .order('created_at', { referencedTable: 'service_addons' }),
    client
      .from('media')
      .select('id, url, service_id, is_main, section, moderation_status')
      .eq('provider_id', p.id)
      .eq('type', 'foto')
      // El dueño ve además las suyas en revisión; las reglas de la base no dan más a nadie.
      .in('moderation_status', p.owner_id === yo ? ['aprobado', 'pendiente'] : ['aprobado'])
      .order('is_main', { ascending: false })
      .order('position')
      .order('created_at'),
  ])
  if (servicios.error) throw servicios.error

  return {
    id: p.id,
    dueno: p.owner_id,
    name: p.name,
    description: p.description,
    colonia: p.colonia,
    timeZone: p.time_zone,
    rating: p.rating_avg === null ? null : Number(p.rating_avg),
    premium: p.premium_badge,
    politicaCancelacion: p.cancellation_policy,
    servicios: ((servicios.data ?? []) as unknown as FilaServicio[])
      .map((s): Servicio => {
        const precios = [...(s.prices ?? [])].sort((a, b) => Number(a.amount) - Number(b.amount))
        return {
          id: s.id,
          name: s.name,
          description: s.description,
          kind: s.kind,
          categoria: s.categories?.slug ?? '',
          capacityMax: s.capacity_max,
          durationMin: s.duration_min,
          incluye: s.included_items ?? [],
          extras: (s.service_addons ?? []).map((a) => ({
            id: a.id,
            nombre: a.name,
            precio: Number(a.price),
            maximo: a.max_quantity,
          })),
          precio: precios[0] ? { amount: Number(precios[0].amount), unit: precios[0].unit } : null,
          tarifas: precios.map(aTarifa),
          anticipoPct: s.deposit_pct ?? p.deposit_pct,
          pideAnticipo: s.requires_deposit ?? p.requires_deposit_to_book,
          saldoDias: s.balance_due_days ?? 3,
          diasMax: s.multi_day_max ?? 1,
          descuento:
            s.multi_day_discount_pct && s.multi_day_discount_from
              ? { pct: s.multi_day_discount_pct, desde: s.multi_day_discount_from }
              : null,
          colonia: s.address_colonia ?? null,
        }
      })
      .sort((a, b) => Number(a.kind === 'extra') - Number(b.kind === 'extra')),
    // Si las fotos fallan, la ficha se ve igual.
    fotos: (fotos.data ?? []).map((f) => ({
      id: f.id,
      url: f.url,
      serviceId: f.service_id,
      principal: f.is_main,
      // El logo y la portada del negocio también usan esta columna.
      seccion: f.service_id ? f.section : null,
      pendiente: f.moderation_status === 'pendiente',
    })),
  }
}

/** Calle, número, colonia… de un salón publicado; `null` en las demás categorías. */
export async function direccionSalon(client: SupabaseClient, servicio: string) {
  const { data, error } = await client.rpc('direccion_salon', { p_service: servicio })
  if (error) throw error
  return typeof data === 'string' ? data : null
}

export type TurnoDia = {
  day: string
  /** Vacío en un servicio por horas (RF-067): el día tiene una sola fila, "Por horas". */
  shift_id: string | null
  shift_name: string
  start_time: string
  end_time: string
  state: 'libre' | 'ocupado' | 'cerrado' | 'pasado' | 'sin_abrir'
  /** RF-067 · Por horas: la hora de inicio que eligió el cliente (HH:MM) y cuántas horas son. */
  inicio?: string
  horas?: number
}

/** Lo que identifica lo elegido: el turno, o la hora de inicio si es por horas. */
export const claveTurno = (t: TurnoDia | undefined) => (t ? (t.inicio ?? t.shift_id ?? '') : '')

/** RF-067 · Las horas de inicio de un día en un servicio por horas. */
export type HorasInicio = {
  horas: number
  desde: string
  hasta: string
  /** Minutos libres entre un evento y otro. */
  entre: number
  /** Cuántos eventos recibe al día; null = sin límite. */
  maximoAlDia: number | null
  inicios: { hora: string; fin: string; libre: boolean }[]
}

export async function horasInicio(
  client: SupabaseClient,
  servicio: string,
  dia: string,
): Promise<HorasInicio | null> {
  const { data, error } = await client.rpc('horas_inicio', { p_service: servicio, p_day: dia })
  if (error) throw error
  return (data as HorasInicio | null) ?? null
}

export async function calendario(
  client: SupabaseClient,
  servicio: string,
  desde: string,
  hasta: string,
) {
  const { data, error } = await client.rpc('service_calendar', {
    p_service: servicio,
    p_from: desde,
    p_to: hasta,
  })
  if (error) throw error
  return (data ?? []) as TurnoDia[]
}

// ------------------------------------------------------------ RF-064 · "Avísame cuando abra"
/** Fechas sin abrir de este servicio que espera quien tiene la sesión. */
export async function misEsperas(client: SupabaseClient, servicio: string): Promise<string[]> {
  const { data, error } = await client.from('date_waits').select('day').eq('service_id', servicio)
  if (error) throw error
  return (data ?? []).map((x) => x.day as string)
}

/** Pide o quita el aviso. Devuelve si quedó esperando. */
export async function esperarFecha(
  client: SupabaseClient,
  servicio: string,
  dia: string,
  esperar: boolean,
): Promise<boolean> {
  const { data, error } = await client.rpc('wait_date', {
    p_service: servicio,
    p_day: dia,
    p_wait: esperar,
  })
  // Los errores con código OR… ya vienen escritos para leerse.
  if (error)
    throw new Error(
      error.code?.startsWith('OR') ? error.message : 'Revisa tu internet e inténtalo de nuevo.',
    )
  return data as boolean
}
