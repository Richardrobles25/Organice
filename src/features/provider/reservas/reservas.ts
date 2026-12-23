// Bloque B3 · Reglas de presentación de las reservas del proveedor (sin llamadas a la base).
import type { BookingStatus } from '@/shared/contracts'
import { formatMoney, formatMonthYear, formatNumber } from '@/shared/lib/formato'
import type { ClienteDeReserva, ReservaProveedor } from './api'

export type Grupo = 'por_atender' | 'proximas' | 'pasadas' | 'canceladas'
export type Tono = 'pendiente' | 'parado' | undefined

const HORA = 3_600_000

/** Horas que faltan (redondeadas hacia arriba); 0 si ya pasó o no hay fecha. */
export function horasHasta(fecha: string | null, ahora = Date.now()): number {
  if (!fecha) return 0
  const ms = new Date(fecha).getTime() - ahora
  return ms > 0 ? Math.ceil(ms / HORA) : 0
}

/** "22 h" o "3 días" para plazos. */
export function plazo(horas: number): string {
  if (horas <= 48) return `${horas} h`
  const dias = Math.round(horas / 24)
  return `${dias} ${dias === 1 ? 'día' : 'días'}`
}

export function vigente(status: BookingStatus) {
  return status === 'confirmada' || status === 'anticipo_pagado' || status === 'pagada'
}

/** Puede cancelar sin multa: dentro de sus 24 h desde que se confirmó, o si aún no se paga. */
export function sinMulta(
  r: Pick<ReservaProveedor, 'status' | 'sin_multa_hasta'>,
  ahora = Date.now(),
) {
  if (!vigente(r.status)) return false
  if (!r.sin_multa_hasta) return true
  return new Date(r.sin_multa_hasta).getTime() > ahora
}

/** Lo que necesita atención del proveedor va primero (Figma · B3 celular "Por atender"). */
export function grupoDe(r: ReservaProveedor, ahora = Date.now()): Grupo {
  if (r.status === 'cancelada' || r.status === 'expirada') return 'canceladas'
  if (r.por_calificar) return 'por_atender'
  if (r.status === 'completada' || new Date(r.fin).getTime() < ahora) return 'pasadas'
  if (r.cambio_pendiente) return 'por_atender'
  if (r.status === 'esperando_pago' || (r.status === 'confirmada' && r.pagado === 0))
    return 'por_atender'
  if (r.sin_multa_hasta && horasHasta(r.sin_multa_hasta, ahora) > 0) return 'por_atender'
  return 'proximas'
}

/** El estado en una palabra (beige si espera algo; rojo si se detuvo). */
export function estadoProveedor(r: Pick<ReservaProveedor, 'status' | 'pagado' | 'cancelo'>): {
  texto: string
  tono: Tono
} {
  switch (r.status) {
    case 'esperando_pago':
      return { texto: 'Sin pago', tono: 'pendiente' }
    case 'confirmada':
      return r.pagado > 0
        ? { texto: 'Confirmada', tono: undefined }
        : { texto: 'Sin pago', tono: 'pendiente' }
    case 'anticipo_pagado':
      return { texto: 'Anticipo pagado', tono: undefined }
    case 'pagada':
      return { texto: 'Pagada', tono: undefined }
    case 'completada':
      return { texto: 'Completada', tono: undefined }
    case 'expirada':
      return { texto: 'Expirada', tono: 'parado' }
    case 'cancelada':
      return { texto: r.cancelo === 'proveedor' ? 'La cancelaste' : 'Cancelada', tono: 'parado' }
  }
}

/** Una sola línea con lo que importa ahora (lo que se ve debajo del nombre). */
export function lineaAccion(r: ReservaProveedor, ahora = Date.now()): string {
  if (r.status === 'cancelada')
    return r.cancelo === 'proveedor' ? 'La cancelaste' : 'La canceló el cliente'
  if (r.status === 'expirada') return 'No llegó el pago'
  if (r.por_calificar) return 'Califica al cliente'
  if (r.status === 'completada') return 'Evento terminado'
  if (r.cambio_pendiente) return 'Cambio esperando respuesta'
  if (r.status === 'esperando_pago' || (r.status === 'confirmada' && r.pagado === 0)) {
    const h = horasHasta(r.anticipo_vence, ahora)
    const que = r.anticipo >= r.total ? 'Pago' : 'Anticipo'
    return h > 0 ? `${que}: vence en ${plazo(h)}` : `Esperando el ${que.toLowerCase()}`
  }
  const h = horasHasta(r.sin_multa_hasta, ahora)
  if (h > 0) return `Sin multa por ${plazo(h)} más`
  const inv = `${r.dias > 1 ? `${r.dias} días · ` : ''}${r.invitados} ${r.invitados === 1 ? 'invitado' : 'invitados'}`
  return r.turno ? `${r.turno} · ${inv}` : inv
}

export const TITULOS: Record<Grupo, string> = {
  por_atender: 'Por atender',
  proximas: 'Próximas',
  pasadas: 'Pasadas',
  canceladas: 'Canceladas',
}

/** Motivos de cancelación del proveedor (Figma · B3 celular "Cancelar reserva"). */
export const MOTIVOS = [
  'No tengo disponible la fecha',
  'Problema con el lugar o el equipo',
  'El cliente me pidió cancelar',
  'Otro motivo',
] as const

export const ETIQUETA_ESTRELLAS = ['', 'Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'] as const

export const dinero = (n: number) => formatMoney(n, { cents: false })

const TIPOS: Record<string, string> = {
  boda: 'Boda',
  xv_anos: 'XV años',
  cumpleanos: 'Cumpleaños',
  bautizo: 'Bautizo',
  primera_comunion: 'Primera comunión',
  graduacion: 'Graduación',
  baby_shower: 'Baby shower',
  aniversario: 'Aniversario',
}

/** El tipo de evento para mostrar: los códigos ("xv_anos") se traducen; lo demás se respeta. */
export function tipoEvento(t: string | null | undefined): string {
  if (!t) return 'Evento'
  const limpio = t.trim()
  return TIPOS[limpio.toLowerCase()] ?? limpio.charAt(0).toUpperCase() + limpio.slice(1)
}

/** Una línea: cuántos eventos lleva y desde cuándo está. */
export function resumenCliente(c: ClienteDeReserva): string {
  const eventos =
    c.eventos === undefined
      ? `${c.reservas} ${c.reservas === 1 ? 'reserva' : 'reservas'} en ORGANICE`
      : c.eventos === 0
        ? 'Cliente nuevo'
        : `${c.eventos} ${c.eventos === 1 ? 'evento completado' : 'eventos completados'}`
  return [
    c.promedio != null && `${formatNumber(c.promedio, 1)} de 5`,
    eventos,
    c.desde && `en ORGANICE desde ${formatMonthYear(c.desde)}`,
  ]
    .filter(Boolean)
    .join(' · ')
}
