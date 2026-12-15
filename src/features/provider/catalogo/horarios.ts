// Bloque B2 · RF-067: los horarios (turnos) que renta o trabaja el negocio, tabla `shifts`. Son de
// todo el negocio. Las reservas guardan sus propias horas: cambiar un horario no las mueve.
import type { SupabaseClient } from '@supabase/supabase-js'

export type Horario = {
  id: string
  nombre: string
  /** `HH:MM`. Si `fin` no va después de `inicio`, termina al día siguiente. */
  inicio: string
  fin: string
}
export type DatosHorario = Omit<Horario, 'id'>

export const MAX_HORARIOS = 6

/** Nombres fijos; con "Otro", el proveedor escribe el suyo. */
export const NOMBRES_HORARIO = ['Mañana', 'Tarde', 'Noche', 'Día completo']

const minutos = (hora: string) => {
  const [h, m] = hora.split(':').map(Number)
  return h * 60 + m
}

export const terminaOtroDia = (h: Pick<Horario, 'inicio' | 'fin'>) =>
  minutos(h.fin) <= minutos(h.inicio)

/** "11 horas, termina al día siguiente" (misma cuenta que `private.rango_turno`). */
export function textoDuracion(h: Pick<Horario, 'inicio' | 'fin'>): string {
  const otroDia = terminaOtroDia(h)
  const total = minutos(h.fin) - minutos(h.inicio) + (otroDia ? 24 * 60 : 0)
  const horas = Math.floor(total / 60)
  const resto = total % 60
  const partes = [
    horas > 0 && `${horas} ${horas === 1 ? 'hora' : 'horas'}`,
    resto > 0 && `${resto} ${resto === 1 ? 'minuto' : 'minutos'}`,
  ].filter(Boolean)
  return `${partes.join(' y ')}${otroDia ? ', termina al día siguiente' : ''}`
}

/** Qué le falta a un horario para guardarse; null si está completo. */
export function faltaEnHorario(h: DatosHorario, otros: Horario[]): string | null {
  const nombre = h.nombre.trim().toLowerCase()
  if (nombre.length < 2) return 'Elige cuál es o, en "Otro", escribe su nombre.'
  if (!h.inicio || !h.fin) return 'Elige a qué hora empieza y a qué hora termina.'
  if (otros.some((o) => o.nombre.trim().toLowerCase() === nombre))
    return 'Ya tienes un horario con ese nombre.'
  if (otros.some((o) => o.inicio === h.inicio && o.fin === h.fin))
    return 'Ya tienes un horario con esas horas.'
  return null
}

const porInicio = (a: Horario, b: Horario) =>
  a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin)
export const ordenar = (lista: Horario[]) => [...lista].sort(porInicio)

export async function leerHorarios(client: SupabaseClient, negocio: string): Promise<Horario[]> {
  const { data, error } = await client
    .from('shifts')
    .select('id, name, start_time, end_time')
    .eq('provider_id', negocio)
  if (error) throw error
  return ordenar(
    (data ?? []).map((f) => ({
      id: f.id as string,
      nombre: f.name as string,
      inicio: (f.start_time as string).slice(0, 5),
      fin: (f.end_time as string).slice(0, 5),
    })),
  )
}

/** Crea (`id` vacío) o cambia un horario. Devuelve su id. */
export async function guardarHorario(
  client: SupabaseClient,
  negocio: string,
  id: string | null,
  h: DatosHorario,
): Promise<string> {
  const fila = { name: h.nombre.trim(), start_time: h.inicio, end_time: h.fin }
  const tabla = client.from('shifts')
  const { data, error } = await (
    id ? tabla.update(fila).eq('id', id) : tabla.insert({ ...fila, provider_id: negocio })
  )
    .select('id')
    .single()
  if (error) throw error
  return data.id as string
}

export async function quitarHorario(client: SupabaseClient, id: string) {
  const { error } = await client.from('shifts').delete().eq('id', id)
  if (!error) return
  // Una reserva, un evento o un bloqueo lo usa: la base no deja borrarlo.
  if (error.code === '23503')
    throw new Error('Este horario ya se usó en una reserva o un evento. Puedes cambiar sus horas.')
  throw new Error('No pudimos quitar el horario. Inténtalo de nuevo.')
}
