// RF-031, RF-033 y RF-037 · Los plazos de una reserva: cuándo se paga y hasta cuándo se devuelve todo.
// Un solo lugar para que la página del servicio, apartar, la reserva y la cancelación digan lo mismo
// que calcula la base (`plazo_saldo` y `cancel_booking`). Dos reglas mandan:
// - Se devuelve todo durante 7 días después de pagar, pero nunca después de que empieza el evento.
// - Ningún plazo para pagar pasa del inicio del evento.
import type { PaymentMethod } from '@/shared/contracts'
import { addDays, formatDate, formatDateTime, formatTime, todayIn } from '@/shared/lib/formato'
import { activa, type Reserva } from './api'

const HORA = 3_600_000
export const DIAS_DEVOLUCION = 7

/** Cuándo empieza lo que se aparta, en la hora del lugar. */
export type Cita = {
  /** AAAA-MM-DD */
  dia: string
  /** HH:MM; sin turno elegido se toma el inicio del día. */
  inicio?: string
  zona: string
}

const reloj = (dia: string, hora: string) => Date.parse(`${dia}T${hora.slice(0, 5)}:00Z`)

/** Horas que faltan para que empiece, según el reloj del lugar (negativas si ya empezó). */
export function horasPara({ dia, inicio = '00:00', zona }: Cita, ahora = new Date()) {
  const z = { timeZone: zona }
  return (reloj(dia, inicio) - reloj(todayIn(z, ahora), formatTime(ahora, z))) / HORA
}

/** Regla P05 · ¿Ya pasó el plazo del saldo? Entonces se paga el total al apartar. */
export const plazoVencido = (cita: Cita, saldoDias: number, ahora?: Date) =>
  horasPara(cita, ahora) <= saldoDias * 24

/** Hasta cuándo se paga el saldo; con la hora si es hoy o mañana, porque ahí sí importa. */
export function ultimoDiaSaldo(cita: Cita, saldoDias: number, ahora?: Date) {
  const dia = formatDate(addDays(cita.dia, -saldoDias))
  const pronto = horasPara(cita, ahora) - saldoDias * 24 <= 24
  return pronto && cita.inicio ? `${dia} a las ${cita.inicio.slice(0, 5)}` : dia
}

// ------------------------------------------------------------ Antes de apartar
/** La regla completa, cuando todavía no hay fecha. */
export const DEVOLUCION =
  'Si cancelas en los 7 días siguientes a pagar, y antes de que empiece tu evento, te devolvemos todo lo que pagaste.'
export const DEVOLUCION_DESPUES =
  'Después de ese plazo, la devolución depende de la política de cancelación del proveedor.'

/** ¿El evento empieza antes de que se cumplan los 7 días? */
export const empiezaAntesDeLos7 = (cita: Cita, ahora?: Date) =>
  horasPara(cita, ahora) <= DIAS_DEVOLUCION * 24

/** Hasta cuándo se devuelve todo si se aparta hoy ese día (o esos días sueltos). */
export function devolucionAlApartar(citas: Cita[], ahora?: Date) {
  const primera = citas[0]
  const pocos = citas.some((c) => empiezaAntesDeLos7(c, ahora))
  if (pocos && citas.length === 1)
    return `Te devolvemos todo si cancelas antes de que empiece tu evento, el ${formatDate(primera.dia)}${
      primera.inicio ? ` a las ${primera.inicio.slice(0, 5)}` : ''
    }.`
  // Puede pagar hasta 24 horas después: con el evento a 8 días, también se topa con su inicio.
  const cerca = pocos || horasPara(primera, ahora) <= (DIAS_DEVOLUCION + 1) * 24
  return `Te devolvemos todo si cancelas en los 7 días siguientes a pagar${
    cerca ? ' y antes de que empiece tu evento' : ''
  }.`
}

/** Cuánto tiempo hay para pagar después de apartar. */
export function tiempoParaPagar(cita: Cita | null, forma?: PaymentMethod, ahora?: Date) {
  if (forma === 'tarjeta') return 'tienes 15 minutos para pagar'
  return cita && horasPara(cita, ahora) < 24
    ? 'tienes hasta que empiece tu evento para pagar'
    : 'tienes 24 horas para pagar'
}

/** Con mayúscula, para empezar una oración. */
export const enOracion = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

/** Cómo se llama lo que se paga al apartar, sin decir un porcentaje que no es. */
export function nombreAnticipo(total: number, anticipo: number, pct: number) {
  if (anticipo >= total) return 'Se paga al apartar'
  if (Math.abs(anticipo - (total * pct) / 100) < 0.01) return `Anticipo (${pct} %)`
  return anticipo === 500 ? 'Anticipo (mínimo $500)' : 'Se paga al apartar'
}

// ------------------------------------------------------------ Ya apartado
/** Hasta cuándo se devuelve todo; `null` si todavía no paga nada. */
export function devolucionDe(r: Pick<Reserva, 'anticipo_pagado_el' | 'inicio'>) {
  if (!r.anticipo_pagado_el) return null
  const siete = new Date(r.anticipo_pagado_el).getTime() + DIAS_DEVOLUCION * 24 * HORA
  const inicio = new Date(r.inicio).getTime()
  return { hasta: new Date(Math.min(siete, inicio)), porEvento: inicio <= siete }
}

/** Se devuelve completo si cancela en ese momento (sin pagos no hay nada que devolver). */
export function devuelveTodo(r: Pick<Reserva, 'anticipo_pagado_el' | 'inicio'>, ahora: number) {
  const d = devolucionDe(r)
  return d === null || d.hasta.getTime() > ahora
}

/** "Si cancelas antes de…, te devolvemos todo"; `null` si no aplica o ya pasó. */
export function textoDevolucion(
  r: Pick<Reserva, 'anticipo_pagado_el' | 'inicio' | 'zona'>,
  ahora: number,
) {
  const d = devolucionDe(r)
  if (!d || d.hasta.getTime() <= ahora) return null
  const cuando = formatDateTime(d.hasta, { timeZone: r.zona })
  return `Si cancelas antes ${
    d.porEvento ? `de que empiece tu evento (${cuando})` : `del ${cuando}`
  }, te devolvemos todo lo que pagaste.`
}

/** Regla P05 · Se cobra el total porque al apartar ya había pasado el plazo del saldo. */
export const seCobroTodo = (r: Pick<Reserva, 'creada' | 'inicio' | 'saldo_dias'>) =>
  new Date(r.inicio).getTime() - new Date(r.creada).getTime() <= r.saldo_dias * 24 * HORA

/** La base no deja cancelar ni cambiar la fecha cuando el evento ya empezó. */
export const yaEmpezo = (r: Pick<Reserva, 'inicio'>, ahora: number) =>
  new Date(r.inicio).getTime() <= ahora
export const puedeCancelar = (r: Reserva, ahora: number) => activa(r) && !yaEmpezo(r, ahora)

/** Hasta cuándo puede cancelar el proveedor sin costo, sin pasar del inicio del evento. */
export function proveedorCancelaHasta(
  r: Pick<Reserva, 'proveedor_cancela_hasta' | 'inicio'>,
): Date | null {
  if (!r.proveedor_cancela_hasta) return null
  return new Date(
    Math.min(new Date(r.proveedor_cancela_hasta).getTime(), new Date(r.inicio).getTime()),
  )
}

/** Quién la canceló, dicho a quien organiza la fiesta. */
export const quienCancelo = (r: Pick<Reserva, 'cancelo'>) =>
  r.cancelo === 'usuario'
    ? 'Cancelaste tu reserva'
    : r.cancelo === 'proveedor'
      ? 'El proveedor canceló tu reserva'
      : 'Tu reserva se canceló'

/** Qué pasa con su dinero en una reserva cancelada (igual que `cancel_booking`). */
export function textoCancelada(
  r: Pick<Reserva, 'anticipo_pagado_el' | 'inicio' | 'cancelo' | 'cancelada_el'>,
) {
  if (!r.anticipo_pagado_el) return 'No habías pagado nada, así que no hay nada que devolver.'
  if (r.cancelo === 'proveedor' || devuelveTodo(r, new Date(r.cancelada_el ?? 0).getTime()))
    return 'Te devolvemos todo lo que pagaste, en 5 a 10 días hábiles, a tu forma de pago.'
  return 'La devolución depende de la política de cancelación del proveedor.'
}
