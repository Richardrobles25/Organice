// Bloque A4 · RF-028 · Cuentas del checklist que no dependen de la pantalla.
import { diasHasta } from '@/features/bookings/api'
import type { Tarea } from './api'

/** "7, 3 y 1 día antes", según cuánto falta para la fecha límite. */
export function avisosDe(limite: string, hoy: string): string | null {
  const quedan = [7, 3, 1].filter((d) => diasHasta(limite, hoy) >= d)
  if (quedan.length === 0) return null
  if (quedan.length === 1) return `${quedan[0]} ${quedan[0] === 1 ? 'día' : 'días'} antes`
  return `${quedan.slice(0, -1).join(', ')} y ${quedan.at(-1)} ${quedan.at(-1) === 1 ? 'día' : 'días'} antes`
}

/** El siguiente aviso que llegará: el de la tarea pendiente más próxima. */
export function siguienteAviso(tareas: Tarea[], hoy: string) {
  let mejor: { tarea: Tarea; dia: string } | null = null
  for (const t of tareas) {
    if (t.done_at || !t.due_date) continue
    for (const d of [7, 3, 1]) {
      const [a, m, dd] = t.due_date.split('-').map(Number)
      const dia = new Date(Date.UTC(a, m - 1, dd - d)).toISOString().slice(0, 10)
      if (dia >= hoy && (!mejor || dia < mejor.dia)) mejor = { tarea: t, dia }
    }
  }
  return mejor
}

/** Hora (en la zona del evento) a la que sale el aviso diario: 16:00 UTC = 9 a. m. en Tepic. */
export const HORA_AVISOS = 9

/**
 * El primer día en que todavía puede llegar un aviso: hoy si aún no son las 9 de la mañana en la
 * zona del evento; si ya pasaron, mañana.
 */
export function primerDiaDeAviso(zona: string, ahora = new Date()): string {
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zona,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: 'numeric',
      hourCycle: 'h23',
    })
      .formatToParts(ahora)
      .map((p) => [p.type, p.value]),
  )
  const hoy = `${partes.year}-${partes.month}-${partes.day}`
  if (Number(partes.hour) < HORA_AVISOS) return hoy
  const [a, m, d] = hoy.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
}
