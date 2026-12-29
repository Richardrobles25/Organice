// RF-064 · Funciones de la base del calendario (20261217000001_calendario_proveedor.sql).
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'
import { visitasDelNegocio, type Visita } from '@/features/visits/api'
import { addDays, todayIn } from '@/shared/lib/formato'
import type {
  Agenda,
  Bloqueo,
  EventoPropio,
  Externo,
  PorHoras,
  FechaAnual,
  Tarea,
  Ventana,
} from './agenda'

async function rpc<T>(client: SupabaseClient, nombre: string, args: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

export async function leerAgenda(
  client: SupabaseClient,
  negocio: string,
  desde: string,
  hasta: string,
  servicio: string | null,
): Promise<Agenda> {
  // Las visitas de estas fechas y las del próximo mes, para "Lo que sigue".
  const hoy = todayIn()
  const [a, ventana, anuales, eventos, tareas, visitas, externos, porHoras] = await Promise.all([
    rpc<Omit<Agenda, 'ventana' | 'anuales' | 'eventos' | 'tareas' | 'externos' | 'porHoras'>>(
      client,
      'calendario_proveedor',
      {
        p_provider: negocio,
        p_from: desde,
        p_to: hasta,
        p_service: servicio,
      },
    ),
    rpc<Ventana>(client, 'booking_window', { p_provider: negocio }),
    rpc<FechaAnual[]>(client, 'list_yearly_closures', { p_provider: negocio }),
    rpc<EventoPropio[]>(client, 'list_own_events', {
      p_provider: negocio,
      p_from: desde,
      p_to: hasta,
      p_service: servicio,
    }),
    rpc<Tarea[]>(client, 'list_agenda_items', { p_provider: negocio, p_from: desde, p_to: hasta }),
    visitasDelNegocio(
      client,
      negocio,
      desde < hoy ? desde : hoy,
      hasta > addDays(hoy, 31) ? hasta : addDays(hoy, 31),
    ).catch(() => [] as Visita[]),
    rpc<Externo[]>(client, 'ocupado_externo', {
      p_provider: negocio,
      p_from: desde,
      p_to: hasta,
      p_service: servicio,
    }).catch(() => [] as Externo[]),
    rpc<PorHoras | null>(client, 'agenda_por_horas', {
      p_provider: negocio,
      p_from: desde,
      p_to: hasta,
      p_service: servicio,
    }).catch(() => null),
  ])
  return {
    ...a,
    ventana,
    anuales,
    eventos,
    externos,
    porHoras: porHoras?.servicios ? porHoras : null,
    tareas: [...tareas, ...visitas.map(comoTarea)],
    reservas: a.reservas.map((r) => ({
      ...r,
      anticipo: Number(r.anticipo),
      pagado: Number(r.pagado),
    })),
  }
}

export type DatosBloqueo = {
  fechas: string[]
  turno: string | null
  servicio: string | null
  tipo: Bloqueo['tipo']
  motivo: string
}
export type ResultadoBloqueo = {
  blocked: { blockId: string; date: string }[]
  /** Ya tienen una reserva: no se tocaron. */
  conflicts: string[]
  /** Ya estaban bloqueadas. */
  already: string[]
}

export const bloquearFechas = (client: SupabaseClient, negocio: string, d: DatosBloqueo) =>
  rpc<ResultadoBloqueo>(client, 'block_dates', {
    p_provider: negocio,
    p_dates: d.fechas,
    p_shift: d.turno,
    p_service: d.servicio,
    p_kind: d.tipo,
    p_reason: d.motivo.trim() || null,
  })

export type DatosSemanal = {
  dias: number[]
  turno: string | null
  servicio: string | null
  hasta: string | null
  motivo: string
}
/** `groupId` null si ya existía. `conflicts`: reservas que ya había en esos días (se conservan). */
export const cerrarCadaSemana = (client: SupabaseClient, negocio: string, d: DatosSemanal) =>
  rpc<{ groupId: string | null; conflicts: string[] }>(client, 'block_weekly', {
    p_provider: negocio,
    p_weekdays: d.dias,
    p_shift: d.turno,
    p_service: d.servicio,
    p_from: null,
    p_to: d.hasta,
    p_reason: d.motivo.trim() || null,
  })

/** Con `todas`, quita también lo que se bloqueó junto. Devuelve cuántos quitó. */
export const quitarBloqueo = (client: SupabaseClient, id: string, todas: boolean) =>
  rpc<number>(client, 'unblock_dates', { p_block: id, p_group: todas })

// ------------------------------------------------------------ Hasta cuándo recibe reservas
export const cambiarAnticipacion = (client: SupabaseClient, negocio: string, meses: number) =>
  rpc<Ventana>(client, 'set_booking_window', { p_provider: negocio, p_months: meses })

/** Abre fechas más allá del límite o las vuelve a cerrar. */
export const abrirFechas = (
  client: SupabaseClient,
  negocio: string,
  fechas: string[],
  abrir: boolean,
) => rpc<Ventana>(client, 'open_dates', { p_provider: negocio, p_dates: fechas, p_open: abrir })

// ------------------------------------------------------------ Fechas de cada año
/** Guarda la lista completa: lo que no venga se quita. */
export const guardarAnuales = (client: SupabaseClient, negocio: string, fechas: FechaAnual[]) =>
  rpc<{ guardadas: number; conflicts: string[] }>(client, 'save_yearly_closures', {
    p_provider: negocio,
    p_items: fechas.map(({ id, clave, nombre, mes, dia, hasta }) => ({
      id,
      clave,
      nombre,
      mes,
      dia,
      hasta,
    })),
  })

// ------------------------------------------------------------ Eventos propios
export type DatosEvento = Pick<
  EventoPropio,
  'titulo' | 'cliente' | 'telefono' | 'dia' | 'lugar' | 'invitados' | 'precio' | 'notas'
> & {
  /** null = uno nuevo. */
  id: string | null
  servicio: string
  /** Un horario, o `inicio` y `fin`, o nada: el día completo. */
  turno: string | null
  inicio: string | null
  fin: string | null
}
export const guardarEvento = (
  client: SupabaseClient,
  negocio: string,
  { id, ...datos }: DatosEvento,
) =>
  rpc<EventoPropio>(client, 'save_own_event', { p_provider: negocio, p_event: id, p_data: datos })

export const eliminarEvento = (client: SupabaseClient, id: string) =>
  rpc<null>(client, 'delete_own_event', { p_event: id })

// ------------------------------------------------------------ Citas y pendientes
export type DatosTarea = Omit<Tarea, 'id' | 'hecho'> & {
  /** null = una nueva. */
  id: string | null
}
export const guardarTarea = (
  client: SupabaseClient,
  negocio: string,
  { id, ...datos }: DatosTarea,
) => rpc<Tarea>(client, 'save_agenda_item', { p_provider: negocio, p_item: id, p_data: datos })

export const marcarTarea = (client: SupabaseClient, id: string, hecho: boolean) =>
  rpc<null>(client, 'set_agenda_item_done', { p_item: id, p_done: hecho })

export const eliminarTarea = (client: SupabaseClient, id: string) =>
  rpc<null>(client, 'delete_agenda_item', { p_item: id })

/** RF-040 · Una visita sale junto a las citas, con su etiqueta. */
function comoTarea(v: Visita): Tarea {
  return {
    id: `visita-${v.id}`,
    tipo: 'cita',
    titulo: `Visita de ${v.cliente ?? 'un cliente'}`,
    dia: v.inicio.slice(0, 10),
    inicio: v.inicio.slice(11, 16),
    fin: v.fin.slice(11, 16),
    cliente: `${v.personas} ${v.personas === 1 ? 'persona' : 'personas'}`,
    telefono: null,
    lugar: v.servicio?.nombre ?? null,
    notas: v.nota,
    hecho: false,
    visita: v,
  }
}
