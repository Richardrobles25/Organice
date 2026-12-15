// Bloque A4 · Armador de fiesta: lecturas y escrituras (migración 20261210000001_armador.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'
import type { CreatedBookings, PaymentMethod } from '@/shared/contracts'
import type { DatosEvento, Elegido, Momento, Pendiente } from './armador'

export type Borrador = {
  id: string
  tipo: string | null
  nombre: string | null
  fecha: string | null
  invitados: number | null
  presupuesto: number | null
  momento: Momento | null
  paso: number
  estado: 'borrador' | 'activo' | 'pasado' | 'cancelado'
}

type Fila = {
  id: string
  type: string | null
  name: string | null
  date: string | null
  guest_count: number | null
  budget: number | string | null
  day_part: Momento | null
  wizard_step: number
  status: Borrador['estado']
}

const COLUMNAS = 'id, type, name, date, guest_count, budget, day_part, wizard_step, status'

const aBorrador = (f: Fila): Borrador => ({
  id: f.id,
  tipo: f.type,
  nombre: f.name,
  fecha: f.date,
  invitados: f.guest_count,
  presupuesto: f.budget === null ? null : Number(f.budget),
  momento: f.day_part,
  paso: f.wizard_step,
  estado: f.status,
})

export async function leerEvento(client: SupabaseClient, id: string): Promise<Borrador | null> {
  const { data, error } = await client.from('events').select(COLUMNAS).eq('id', id).maybeSingle()
  if (error) throw aError(error)
  return data ? aBorrador(data as Fila) : null
}

/** RF-030 · Las fiestas a medio armar, la más reciente primero. */
export async function leerBorradores(client: SupabaseClient): Promise<Borrador[]> {
  const { data, error } = await client
    .from('events')
    .select(COLUMNAS)
    .eq('status', 'borrador')
    .order('updated_at', { ascending: false })
  if (error) throw aError(error)
  return ((data ?? []) as Fila[]).map(aBorrador)
}

/** Guarda el paso 1. Sin `id` crea el borrador. Devuelve el id del evento. */
export async function guardarEvento(
  client: SupabaseClient,
  usuario: string,
  datos: DatosEvento,
  id?: string,
): Promise<string> {
  const fila = {
    type: datos.tipo,
    name: datos.nombre,
    date: datos.fecha,
    guest_count: datos.invitados,
    budget: datos.presupuesto,
    day_part: datos.momento,
  }
  const { data, error } = id
    ? await client.from('events').update(fila).eq('id', id).select('id').single()
    : await client
        .from('events')
        .insert({ ...fila, user_id: usuario, status: 'borrador', wizard_step: 2 })
        .select('id')
        .single()
  if (error) throw aError(error)
  return (data as { id: string }).id
}

/** Recuerda en qué paso se quedó, para retomarlo ahí. */
export async function guardarPaso(client: SupabaseClient, id: string, paso: number) {
  await client.from('events').update({ wizard_step: paso }).eq('id', id)
}

export type Opcion = {
  service_id: string
  service_name: string
  provider_id: string
  provider_slug: string
  provider_name: string
  colonia: string | null
  rating_avg: number | null
  capacity_max: number | null
  shift_id: string
  shift_name: string
  start_time: string
  end_time: string
  unit: 'fijo' | 'persona' | 'hora' | 'dia' | null
  unit_amount: number | null
  total: number
  deposit: number
  photo: string | null
}

const numero = (x: unknown) => (x === null || x === undefined ? null : Number(x))

export async function leerOpciones(
  client: SupabaseClient,
  evento: string,
  categoria: string,
): Promise<Opcion[]> {
  const { data, error } = await client.rpc('armador_opciones', {
    p_event: evento,
    p_category: categoria,
  })
  if (error) throw aError(error)
  return ((data ?? []) as Opcion[]).map((o) => ({
    ...o,
    rating_avg: numero(o.rating_avg),
    unit_amount: numero(o.unit_amount),
    total: Number(o.total),
    deposit: Number(o.deposit),
  }))
}

export async function leerElegidos(client: SupabaseClient, evento: string): Promise<Elegido[]> {
  const { data, error } = await client.rpc('armador_resumen', { p_event: evento })
  if (error) throw aError(error)
  return ((data ?? []) as Elegido[]).map((e) => ({
    ...e,
    total: numero(e.total),
    deposit: numero(e.deposit),
    fee: numero(e.fee),
  }))
}

export async function agregar(client: SupabaseClient, evento: string, opcion: Opcion) {
  const { error } = await client.from('event_items').insert({
    event_id: evento,
    service_id: opcion.service_id,
    shift_id: opcion.shift_id,
    estimated_price: opcion.total,
  })
  // 23505: ya estaba elegido (doble toque); no es un error para la persona.
  if (error && error.code !== '23505') throw aError(error)
}

export async function quitar(client: SupabaseClient, item: string) {
  const { error } = await client.from('event_items').delete().eq('id', item).is('booking_id', null)
  if (error) throw aError(error)
}

/** Aparta todo lo elegido. Todo o nada: si algo ya no está libre no se aparta ninguno. */
export async function apartarTodo(client: SupabaseClient, evento: string, forma?: PaymentMethod) {
  const { data, error } = await client.rpc('armador_apartar', {
    p_event: evento,
    p_payment_method: forma ?? null,
  })
  if (error) throw aError(error)
  return data as CreatedBookings
}

// ------------------------------------------------------------ RF-028 · Pendientes
// (migración 20261216000001_armador_pendientes.sql)

type FilaPendiente = {
  id: string
  title: string
  essential: boolean
  category_slug: string | null
  done_at: string | null
}

/** Los pendientes de la fiesta; la primera vez se copian de la plantilla de su tipo de evento. */
export async function leerPendientes(client: SupabaseClient, evento: string): Promise<Pendiente[]> {
  const { data, error } = await client.rpc('armador_pendientes', { p_event: evento })
  if (error) throw aError(error)
  return ((data ?? []) as FilaPendiente[]).map((f) => ({
    id: f.id,
    titulo: f.title,
    esencial: f.essential,
    categoria: f.category_slug,
    hecho: f.done_at !== null,
  }))
}

export async function marcarPendiente(client: SupabaseClient, id: string, hecho: boolean) {
  const { error } = await client
    .from('event_tasks')
    .update({ done_at: hecho ? new Date().toISOString() : null })
    .eq('id', id)
  if (error) throw aError(error)
}
