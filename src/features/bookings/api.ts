// Bloque A2 · Motor de reservas: llamadas a las funciones reales de la base (docs/contratos.md).
// La base decide todo (disponibilidad, montos, estados y quién puede qué); aquí solo se piden los
// datos y se traducen los errores a `ContractError`.
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ContractError,
  type BookingStatus,
  type Cancellation,
  type ContractErrorCode,
  type CreatedBookings,
  type PaymentMethod,
  type RescheduleRequest,
} from '@/shared/contracts'
import { formatTime } from '@/shared/lib/formato'
import { vecesPrecio, type Tarifa } from '@/shared/lib/tarifas'

const CODIGOS: Record<string, ContractErrorCode> = {
  ORTKN: 'date_taken',
  ORNFD: 'not_found',
  ORFBD: 'forbidden',
  ORINV: 'invalid',
  ORNAL: 'not_allowed',
  '42501': 'forbidden',
}

export function aError(error: { message: string; code?: string }) {
  return new ContractError(CODIGOS[error.code ?? ''] ?? 'invalid', error.message)
}

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

// ------------------------------------------------------------ Reservas
export type Reserva = {
  id: string
  folio: string
  status: BookingStatus
  evento_id: string
  evento: string | null
  evento_fecha: string | null
  evento_invitados: number | null
  /** Zona del lugar del evento: todas las horas se muestran en ella. */
  zona: string
  proveedor_id: string
  proveedor: string
  proveedor_slug: string
  servicio_id: string
  servicio: string
  foto: string | null
  /** AAAA-MM-DD en la hora del negocio. */
  dia: string
  turno: string | null
  inicio: string
  fin: string
  /** RF-126 · Días seguidos de la renta; `dia` es el primero y `fin` es del último. */
  dias: number
  invitados: number | null
  notas: string | null
  total: number
  anticipo: number
  pagado: number
  anticipo_vence: string | null
  anticipo_pagado_el: string | null
  /** Regla P05 · Hasta cuándo se paga el saldo (fijado por el proveedor al apartar). */
  saldo_vence: string | null
  saldo_dias: number
  proveedor_cancela_hasta: string | null
  exige_anticipo: boolean
  creada: string
  cancelada_el: string | null
  cancelo: 'usuario' | 'proveedor' | 'admin' | 'sistema' | null
  motivo_cancelacion: string | null
  /** Cambio esperando respuesta: de fecha (lo pide el cliente) o de invitados (lo propone el proveedor, B3). */
  cambio_pendiente: {
    id: string
    fecha: string | null
    turno: string | null
    invitados?: number | null
    invitadosAntes?: number | null
    total?: number | null
    pedidoPor?: 'cliente' | 'proveedor'
  } | null
}

const num = (x: unknown) => Number(x ?? 0)

/**
 * RF-067 · Una reserva por horas no tiene turno: se nombra por su horario ("De 10:00 a 14:00"),
 * en la zona del lugar.
 */
export function conHorario<T extends { turno: string | null; inicio: string; fin: string }>(
  r: T,
  zona?: string,
): T {
  if (r.turno || !r.inicio || !r.fin) return r
  const z = { timeZone: zona }
  return { ...r, turno: `De ${formatTime(r.inicio, z)} a ${formatTime(r.fin, z)}` }
}

export async function leerReservas(client: SupabaseClient): Promise<Reserva[]> {
  const filas = await rpc<Reserva[]>(client, 'mis_reservas')
  return (filas ?? []).map((r) => ({
    ...conHorario(r, r.zona),
    total: num(r.total),
    anticipo: num(r.anticipo),
    pagado: num(r.pagado),
  }))
}

export const ACTIVAS: BookingStatus[] = [
  'esperando_pago',
  'confirmada',
  'anticipo_pagado',
  'pagada',
]
export const activa = (r: Reserva) => ACTIVAS.includes(r.status)
export const porPagar = (r: Reserva) => (activa(r) ? Math.max(0, r.total - r.pagado) : 0)
/** Regla P05 · El evento es tan pronto que el saldo vence junto con el anticipo: se paga el total. */
export const pagaTodo = (r: Pick<Reserva, 'anticipo' | 'total'>) =>
  r.total > 0 && r.anticipo >= r.total

/** Falta el anticipo (con o sin anticipo exigido). */
export const faltaAnticipo = (r: Reserva) =>
  r.status === 'esperando_pago' || (r.status === 'confirmada' && !r.anticipo_pagado_el)

/** Cómo se llama cada estado para la persona. */
export function estadoReserva(r: Reserva): { texto: string; tono?: 'pendiente' | 'parado' } {
  switch (r.status) {
    case 'esperando_pago':
      return { texto: 'Esperando pago', tono: 'pendiente' }
    case 'confirmada':
      return faltaAnticipo(r)
        ? { texto: pagaTodo(r) ? 'Falta el pago' : 'Falta el anticipo', tono: 'pendiente' }
        : { texto: 'Confirmada' }
    case 'anticipo_pagado':
      return { texto: 'Anticipo pagado' }
    case 'pagada':
      return { texto: 'Pagada' }
    case 'completada':
      return { texto: 'Completada' }
    case 'expirada':
      return { texto: 'Expirada', tono: 'parado' }
    case 'cancelada':
      return { texto: 'Cancelada', tono: 'parado' }
  }
}

export async function cancelarReserva(client: SupabaseClient, id: string, motivo?: string) {
  return rpc<Cancellation>(client, 'cancel_booking', { p_booking: id, p_reason: motivo ?? null })
}

/** El cliente acepta o rechaza el cambio de invitados que le propone el proveedor (RF-072). */
export async function responderCambio(client: SupabaseClient, cambio: string, acepta: boolean) {
  return rpc<{ id: string; status: string }>(client, 'responder_cambio', {
    p_change: cambio,
    p_accept: acepta,
  })
}

export async function pedirCambio(
  client: SupabaseClient,
  id: string,
  dia: string,
  /** El turno, o `hora:HH:MM` si la reserva es por horas (RF-067). */
  turno: string,
  motivo?: string,
) {
  const hora = turno.startsWith('hora:') ? turno.slice(5) : null
  return rpc<RescheduleRequest>(client, 'reschedule_booking', {
    p_booking: id,
    p_date: dia,
    p_shift: hora ? null : turno,
    p_reason: motivo ?? null,
    ...(hora ? { p_start: hora } : {}),
  })
}

export async function apartar(
  client: SupabaseClient,
  datos: {
    servicio: string
    dias: string[]
    /** RF-126 · Días seguidos a partir de la fecha: una sola reserva. */
    seguidos?: number
    turno: string
    /** RF-067 · Por horas: la hora de inicio (HH:MM) en lugar del turno. */
    hora?: string
    invitados: number
    notas?: string
    evento?: string
    nombreEvento?: string
    formaDePago?: PaymentMethod
    /** RF-063 · Otros servicios del mismo negocio que se apartan juntos, con descuento. */
    paquete?: string[]
    /** RF-063 · Cargos extra que agregó, con el precio que vio. */
    extras?: ExtraElegido[]
  },
) {
  return rpc<CreatedBookings>(client, 'create_booking', {
    p_service: datos.servicio,
    p_dates: datos.dias,
    p_shift: datos.hora ? null : datos.turno,
    p_guests: datos.invitados,
    p_notes: datos.notas ?? null,
    p_event: datos.evento ?? null,
    p_event_time_zone: null,
    p_payment_method: datos.formaDePago ?? null,
    p_event_name: datos.nombreEvento ?? null,
    p_days: datos.seguidos ?? 1,
    ...(datos.hora ? { p_start: datos.hora } : {}),
    // Solo si lo hay: así la app sigue apartando aunque la base todavía no conozca los paquetes.
    ...(datos.paquete?.length ? { p_package: datos.paquete } : {}),
    ...(datos.extras?.length
      ? {
          p_addons: datos.extras.map((x) => ({
            id: x.id,
            cantidad: x.cantidad,
            precio: x.precio,
          })),
        }
      : {}),
  })
}

// ------------------------------------------------------------ RF-063 · Paquetes
/** Un servicio del mismo negocio que se puede apartar junto con el elegido. */
export type OpcionPaquete = {
  servicio: string
  nombre: string
  categoria: string
  foto: string | null
  /** Porcentaje que se descuenta de los dos al apartarlos juntos. */
  descuento: number
  /** Lo que cuesta esos días, antes del descuento. */
  precio: number
  libre: boolean
  /** Por qué no se puede sumar; `null` si se puede. */
  motivo: string | null
}

export async function opcionesPaquete(
  client: SupabaseClient,
  servicio: string,
  dia: string,
  turno: string,
  invitados: number,
  dias: number,
): Promise<OpcionPaquete[]> {
  const filas = await rpc<OpcionPaquete[]>(client, 'opciones_paquete', {
    p_service: servicio,
    p_from: dia,
    p_shift: turno,
    p_guests: invitados,
    p_days: dias,
  })
  return (filas ?? []).map((f) => ({ ...f, precio: num(f.precio) }))
}

const menos = (monto: number, pct: number) => Math.round(monto * (100 - pct)) / 100

/** Mismo cálculo que la base: cada servicio con su descuento y el principal con el mayor. */
export function totalPaquete(principal: number, juntos: OpcionPaquete[]) {
  const mayor = Math.max(0, ...juntos.map((o) => o.descuento))
  return juntos.reduce((t, o) => t + menos(o.precio, o.descuento), menos(principal, mayor))
}

// ------------------------------------------------------------ RF-063 · Cargos extra
/** Algo con precio fijo que el proveedor ofrece aparte ("Hora extra"), hasta `maximo` por reserva. */
export type OpcionExtra = { id: string; nombre: string; precio: number; maximo: number }
export type ExtraElegido = OpcionExtra & { cantidad: number }

export async function opcionesExtras(
  client: SupabaseClient,
  servicio: string,
): Promise<OpcionExtra[]> {
  const { data, error } = await client
    .from('service_addons')
    .select('id, name, price, max_quantity')
    .eq('service_id', servicio)
    .order('created_at')
  if (error) throw error
  return (data ?? []).map((x) => ({
    id: x.id,
    nombre: x.name,
    precio: num(x.price),
    maximo: x.max_quantity,
  }))
}

/** Los extras con la cantidad que eligió, sin pasar del máximo que permite el proveedor. */
export const extrasElegidos = (
  opciones: OpcionExtra[],
  cantidades: Record<string, number>,
): ExtraElegido[] =>
  opciones.flatMap((x) => {
    const cantidad = Math.min(cantidades[x.id] ?? 0, x.maximo)
    return cantidad > 0 ? [{ ...x, cantidad }] : []
  })

type ConCantidad = { precio: number; cantidad: number }
export const totalExtras = (extras: ConCantidad[]) =>
  extras.reduce((t, x) => t + x.precio * x.cantidad, 0)

/** Para la dirección: "id" o "id:3", separados por comas. */
export const extrasATexto = (extras: { id: string; cantidad: number }[]) =>
  extras.map((x) => (x.cantidad > 1 ? `${x.id}:${x.cantidad}` : x.id)).join(',')
export function extrasDeTexto(texto: string | null): Record<string, number> {
  const pares = (texto ?? '').split(',').flatMap((parte) => {
    const [id, n = '1'] = parte.split(':')
    const cantidad = Math.floor(Number(n))
    return id && cantidad > 0 ? [[id, Math.min(cantidad, 50)] as const] : []
  })
  return Object.fromEntries(pares)
}

/** "Mesero (3)", o solo el nombre si es uno. */
export const nombreExtra = (x: { nombre: string; cantidad: number }) =>
  x.cantidad > 1 ? `${x.nombre} (${x.cantidad})` : x.nombre

export type ExtraReservado = { nombre: string; precio: number; cantidad: number }

/** Lo que se agregó a una reserva, con el precio de ese día. */
export async function extrasDeReserva(
  client: SupabaseClient,
  reserva: string,
): Promise<ExtraReservado[]> {
  const { data, error } = await client
    .from('booking_addons')
    .select('name, quantity, price')
    .eq('booking_id', reserva)
    .order('name')
  if (error) throw error
  return (data ?? []).map((x) => ({ nombre: x.name, cantidad: x.quantity, precio: num(x.price) }))
}

// ------------------------------------------------------------ Calendario de un servicio
export type TurnoDia = {
  day: string
  /** Vacío en un servicio por horas (RF-067). */
  shift_id: string | null
  shift_name: string
  start_time: string
  end_time: string
  state: 'libre' | 'ocupado' | 'cerrado' | 'pasado' | 'sin_abrir'
  /** RF-067 · Por horas: la hora de inicio (HH:MM). */
  inicio?: string
}

/** Lo que identifica otro horario libre: `hora:HH:MM` si es por horas, si no el turno. */
export const claveHorario = (t: TurnoDia) => (t.inicio ? `hora:${t.inicio}` : (t.shift_id ?? ''))

/** RF-067 · Las horas de inicio libres de un día, con la forma de un turno para ofrecerlas. */
export async function horasLibres(
  client: SupabaseClient,
  servicio: string,
  dia: string,
): Promise<TurnoDia[]> {
  const datos = await rpc<{ inicios: { hora: string; fin: string; libre: boolean }[] } | null>(
    client,
    'horas_inicio',
    { p_service: servicio, p_day: dia },
  )
  return (datos?.inicios ?? [])
    .filter((i) => i.libre)
    .map((i) => ({
      day: dia,
      shift_id: null,
      shift_name: `De ${i.hora} a ${i.fin}`,
      start_time: i.hora,
      end_time: i.fin,
      state: 'libre' as const,
      inicio: i.hora,
    }))
}

export async function calendarioServicio(
  client: SupabaseClient,
  servicio: string,
  desde: string,
  hasta: string,
) {
  return (
    (await rpc<TurnoDia[]>(client, 'service_calendar', {
      p_service: servicio,
      p_from: desde,
      p_to: hasta,
    })) ?? []
  )
}

// ------------------------------------------------------------ RF-126 · Varios días seguidos
export type OpcionRenta = {
  dias: number
  /** Último día (AAAA-MM-DD). */
  hasta: string
  libre: boolean
  /** Suma de los días, sin descuento. */
  subtotal: number
  descuentoPct: number
  total: number
  /** Lo que se paga al apartar (el total, si ya pasó el plazo del saldo). */
  anticipo: number
}

/** Cuántos días seguidos se pueden rentar desde `dia` y cuánto cuesta cada opción. */
export async function opcionesRenta(
  client: SupabaseClient,
  servicio: string,
  dia: string,
  turno: string,
  invitados: number,
): Promise<OpcionRenta[]> {
  type Fila = Record<'subtotal' | 'total' | 'anticipo', number | string> & {
    dias: number
    hasta: string
    libre: boolean
    descuento_pct: number
  }
  const filas = await rpc<Fila[]>(client, 'opciones_renta', {
    p_service: servicio,
    p_from: dia,
    p_shift: turno,
    p_guests: invitados,
  })
  return (filas ?? []).map((f) => ({
    dias: f.dias,
    hasta: f.hasta,
    libre: f.libre,
    subtotal: num(f.subtotal),
    descuentoPct: f.descuento_pct,
    total: num(f.total),
    anticipo: num(f.anticipo),
  }))
}

// ------------------------------------------------------------ Lo que se aparta (resumen)
export type Apartado = {
  servicio: { id: string; nombre: string; capacidad: number | null; categoria: string | null }
  proveedor: { id: string; nombre: string; slug: string; zona: string; dueno: string }
  turno: { id: string; nombre: string; inicio: string; fin: string }
  /** RF-067 · Se aparta por horas (el turno es "De 10:00 a 14:00"). */
  porHoras: boolean
  foto: string | null
  /** Total por día; `null` si no tiene precio esa fecha. */
  totalPorDia: number | null
  /** RF-062 · Su precio normal y las excepciones, para decir por qué cambia el de esa fecha. */
  tarifas: Tarifa[]
  /** Por cuánto se multiplica el precio (invitados u horas del turno). */
  veces: number
  /** RF-126 · Lo que cuestan los días seguidos que eligió; `null` si es un día o ya no se puede. */
  renta: OpcionRenta | null
  anticipoPct: number
  exigeAnticipo: boolean
  /** Días antes del evento en que vence el saldo (regla P05). */
  saldoDias: number
}

/** Regla P05 · Por qué a veces se paga todo junto. */
export const porQueElTotal = (saldoDias: number) =>
  `Falta poco para esa fecha y el proveedor pide el saldo ${saldoDias} ${
    saldoDias === 1 ? 'día' : 'días'
  } antes, por eso se paga el total al apartar.`

export const COLUMNAS_TARIFA =
  'amount, unit, season_name, season_start, season_end, season_yearly, weekdays'
export type FilaTarifa = {
  amount: number | string
  unit: Tarifa['unidad']
  season_name?: string | null
  season_start?: string | null
  season_end?: string | null
  season_yearly?: boolean | null
  weekdays?: number[] | null
}
export const aTarifa = (f: FilaTarifa): Tarifa => ({
  temporada: f.season_name ?? null,
  desde: f.season_start ?? null,
  hasta: f.season_end ?? null,
  cadaAnio: Boolean(f.season_yearly),
  dias: f.weekdays?.length ? f.weekdays : null,
  unidad: f.unit,
  monto: num(f.amount),
})

async function leerTarifas(client: SupabaseClient, servicio: string): Promise<Tarifa[]> {
  const { data, error } = await client
    .from('prices')
    .select(COLUMNAS_TARIFA)
    .eq('service_id', servicio)
  if (error) throw error
  return ((data ?? []) as unknown as FilaTarifa[]).map(aTarifa)
}

export async function leerApartado(
  client: SupabaseClient,
  servicio: string,
  turno: string,
  dia: string,
  invitados: number,
  dias = 1,
  /** RF-067 · Por horas: la hora de inicio (HH:MM); entonces no hay turno. */
  hora?: string,
): Promise<Apartado | null> {
  type Horas = { horas: number; inicios: { hora: string; fin: string }[] } | null
  const [s, t, precio, foto, rentas, tarifas, porHoras] = await Promise.all([
    client
      .from('services')
      .select(
        'id, name, capacity_max, deposit_pct, requires_deposit, balance_due_days, categories(name), providers(id, owner_id, name, slug, time_zone, deposit_pct, requires_deposit_to_book)',
      )
      .eq('id', servicio)
      .maybeSingle(),
    hora
      ? Promise.resolve({ data: null, error: null })
      : client
          .from('shifts')
          .select('id, name, start_time, end_time')
          .eq('id', turno)
          .maybeSingle(),
    client.rpc('precio_de_fecha', { p_servicio: servicio, p_fecha: dia }),
    client
      .from('media')
      .select('url')
      .eq('service_id', servicio)
      .order('is_main', { ascending: false })
      .limit(1),
    dias > 1 && !hora ? opcionesRenta(client, servicio, dia, turno, invitados) : [],
    // Solo explican el precio: si fallan, se aparta igual.
    leerTarifas(client, servicio).catch(() => []),
    hora ? rpc<Horas>(client, 'horas_inicio', { p_service: servicio, p_day: dia }) : null,
  ])
  if (s.error || t.error) throw aError((s.error ?? t.error)!)
  // Por horas, el "turno" es de la hora elegida a la que se calcula sola.
  const elegida = porHoras?.inicios.find((i) => i.hora === hora)
  const horario = hora
    ? elegida && {
        id: '',
        name: `De ${hora} a ${elegida.fin}`,
        start_time: hora,
        end_time: elegida.fin,
      }
    : t.data
  if (!s.data || !horario) return null
  type Fila = {
    id: string
    name: string
    capacity_max: number | null
    deposit_pct: number | null
    requires_deposit: boolean | null
    balance_due_days: number | null
    categories: { name: string } | null
    providers: {
      id: string
      owner_id: string
      name: string
      slug: string
      time_zone: string
      deposit_pct: number
      requires_deposit_to_book: boolean
    } | null
  }
  const fila = s.data as unknown as Fila
  if (!fila.providers) return null
  const p = ((precio.data ?? []) as { monto: number; unidad: Tarifa['unidad'] }[])[0]
  const turnoElegido = {
    inicio: horario.start_time.slice(0, 5),
    fin: horario.end_time.slice(0, 5),
  }
  const veces = p
    ? p.unidad === 'hora' && porHoras
      ? porHoras.horas
      : (vecesPrecio(p.unidad, invitados, turnoElegido) ?? 1)
    : 1
  return {
    servicio: {
      id: fila.id,
      nombre: fila.name,
      capacidad: fila.capacity_max,
      categoria: fila.categories?.name ?? null,
    },
    proveedor: {
      id: fila.providers.id,
      nombre: fila.providers.name,
      slug: fila.providers.slug,
      zona: fila.providers.time_zone,
      dueno: fila.providers.owner_id,
    },
    turno: {
      id: horario.id,
      nombre: horario.name,
      ...turnoElegido,
    },
    porHoras: Boolean(hora),
    foto: (foto.data ?? [])[0]?.url ?? null,
    totalPorDia: p ? Number(p.monto) * veces : null,
    tarifas,
    veces,
    renta: rentas.find((o) => o.dias === dias && o.libre) ?? null,
    anticipoPct: fila.deposit_pct ?? fila.providers.deposit_pct,
    exigeAnticipo: fila.requires_deposit ?? fila.providers.requires_deposit_to_book,
    saldoDias: fila.balance_due_days ?? 3,
  }
}

/** Mismo cálculo que la base: entre 20 y 50 %, mínimo $500 y nunca más que el total. */
export function anticipoDe(total: number, pct: number) {
  return Math.min(total, Math.max(500, Math.round(total * pct) / 100))
}

// ------------------------------------------------------------ Eventos
export type Evento = {
  id: string
  nombre: string | null
  tipo: string | null
  fecha: string | null
  invitados: number | null
  presupuesto: number | null
  estado: 'borrador' | 'activo' | 'pasado' | 'cancelado'
  zona: string
  reservas: number
  reservado: number
  por_pagar: number
  tareas: number
  tareas_listas: number
  categorias: string[]
}

export async function leerEventos(client: SupabaseClient): Promise<Evento[]> {
  const filas = await rpc<Evento[]>(client, 'mis_eventos')
  return (filas ?? []).map((e) => ({
    ...e,
    presupuesto: e.presupuesto === null ? null : num(e.presupuesto),
    reservado: num(e.reservado),
    por_pagar: num(e.por_pagar),
  }))
}

/** ¿El cliente deja que los proveedores de su fiesta se vean entre ellos? (RF-125) */
export async function leerCoordinacion(client: SupabaseClient, evento: string): Promise<boolean> {
  const { data, error } = await client
    .from('events')
    .select('providers_coordinate')
    .eq('id', evento)
    .single()
  if (error) throw aError(error)
  return data.providers_coordinate as boolean
}

export async function cambiarCoordinacion(client: SupabaseClient, evento: string, deja: boolean) {
  const { error } = await client
    .from('events')
    .update({ providers_coordinate: deja })
    .eq('id', evento)
    .select('id')
    .single()
  if (error) throw aError(error)
}

export type Tarea = { id: string; title: string; essential: boolean; done_at: string | null }

export async function leerTareas(client: SupabaseClient, evento: string): Promise<Tarea[]> {
  const { data, error } = await client
    .from('event_tasks')
    .select('id, title, essential, done_at')
    .eq('event_id', evento)
    .order('essential', { ascending: false })
    .order('created_at')
  if (error) throw aError(error)
  return (data ?? []) as Tarea[]
}

export async function marcarTarea(client: SupabaseClient, id: string, lista: boolean) {
  const { error } = await client
    .from('event_tasks')
    .update({ done_at: lista ? new Date().toISOString() : null })
    .eq('id', id)
  if (error) throw aError(error)
}

export async function agregarTarea(client: SupabaseClient, evento: string, titulo: string) {
  const { error } = await client.from('event_tasks').insert({ event_id: evento, title: titulo })
  if (error) throw aError(error)
}

/** Días que faltan para una fecha AAAA-MM-DD (contando desde hoy en la zona dada). */
export function diasHasta(dia: string, hoy: string) {
  const [a, m, d] = dia.split('-').map(Number)
  const [ha, hm, hd] = hoy.split('-').map(Number)
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(ha, hm - 1, hd)) / 86_400_000)
}

export const faltan = (n: number) =>
  n > 1 ? `Faltan ${n} días` : n === 1 ? 'Es mañana' : n === 0 ? 'Es hoy' : 'Ya pasó'
