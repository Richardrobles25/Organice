// Bloque B3 · Reservas del proveedor: llamadas a las funciones de la base
// (20261210000002_reservas_proveedor.sql). La base decide quién ve qué: la calificación del
// cliente llega cuando ya pagó el anticipo; su teléfono y su correo, nunca (anti-fuga).
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError, conHorario } from '@/features/bookings/api'
import type { TemaCliente } from '@/features/reviews'
import type { BookingStatus, Cancellation } from '@/shared/contracts'

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

/** Una fila de la lista de reservas del negocio. */
export type ReservaProveedor = {
  id: string
  folio: string
  status: BookingStatus
  servicio_id: string
  servicio: string
  tipo_evento: string | null
  /** "Ana G.": nombre y la inicial del apellido. */
  cliente: string
  /** AAAA-MM-DD en la hora del negocio. */
  dia: string
  turno: string | null
  inicio: string
  fin: string
  /** RF-126 · Días seguidos; `dia` es el primero. */
  dias: number
  invitados: number
  total: number
  anticipo: number
  pagado: number
  anticipo_vence: string | null
  saldo_vence: string | null
  sin_multa_hasta: string | null
  creada: string
  cancelo: 'usuario' | 'proveedor' | null
  cambio_pendiente: boolean
  por_calificar: boolean
}

export type ClienteDeReserva = {
  nombre: string
  nombreCompleto: string | null
  reservas: number
  promedio: number | null
  calificaciones: number | null
  /** Desde cuándo tiene cuenta y cuántos eventos lleva; se ven desde que aparta. */
  desde?: string | null
  eventos?: number
  /** Con el anticipo pagado: promedio por tema y lo que escribieron otros proveedores (sin decir quién). */
  temas?: Record<TemaCliente, number | null> | null
  comentarios?: { estrellas: number; texto: string; cuando: string }[] | null
}

export type DetalleReservaProveedor = {
  id: string
  folio: string
  status: BookingStatus
  servicio: string
  servicioId: string
  tipoEvento: string | null
  evento: string | null
  dia: string
  turno: string | null
  inicio: string
  fin: string
  zona: string
  /** RF-126 · Días seguidos; `dia` es el primero. */
  dias: number
  invitados: number
  capacidadMin: number | null
  capacidadMax: number | null
  notas: string | null
  /** Cargos extra que agregó el cliente, ya sumados en el total. */
  extras: { nombre: string; cantidad: number; precio: number }[]
  total: number
  anticipo: number
  pagado: number
  comisionTasa: number
  comision: number
  recibes: number
  anticipoVence: string | null
  anticipoPagadoEl: string | null
  saldoVence: string | null
  sinMultaHasta: string | null
  creada: string
  confirmada: string | null
  canceladaEl: string | null
  cancelo: 'usuario' | 'proveedor' | null
  motivoCancelacion: string | null
  /** Multa por cancelar fuera de las 24 horas, como fracción del precio (Configuración · Límites). */
  multaPct: number
  multa: { monto: number; estado: string } | null
  cliente: ClienteDeReserva
  cambioPendiente: {
    id: string
    antes: Record<string, unknown>
    despues: Record<string, unknown>
    pedidoPor: 'cliente' | 'proveedor'
    creado: string
  } | null
  historial: { fecha: string; texto: string }[]
  miCalificacion: {
    rating: number
    pagos: number
    trato: number
    acuerdos: number
    comentario: string | null
    publicada: string | null
  } | null
  puedeCalificar: boolean
  resena: {
    id: string
    rating: number
    comentario: string
    fotos?: string[]
    respuesta: string | null
    respondida: string | null
    publicada: string
  } | null
}

/** Con el evento encima, las 24 horas para cancelar se acaban cuando empieza. */
const antesDelEvento = (hasta: string | null, inicio: string) =>
  hasta && new Date(hasta).getTime() > new Date(inicio).getTime() ? inicio : hasta

export async function leerReservasProveedor(client: SupabaseClient) {
  const filas = await rpc<ReservaProveedor[]>(client, 'reservas_proveedor')
  return (filas ?? []).map((f) => ({
    ...conHorario(f),
    total: Number(f.total),
    anticipo: Number(f.anticipo),
    pagado: Number(f.pagado),
    sin_multa_hasta: antesDelEvento(f.sin_multa_hasta, f.inicio),
  }))
}

export async function leerReservaProveedor(client: SupabaseClient, id: string) {
  const d = await rpc<DetalleReservaProveedor>(client, 'reserva_proveedor', { p_booking: id })
  return {
    ...conHorario(d, d.zona),
    extras: (d.extras ?? []).map((x) => ({ ...x, precio: Number(x.precio) })),
    total: Number(d.total),
    anticipo: Number(d.anticipo),
    pagado: Number(d.pagado),
    comision: Number(d.comision),
    comisionTasa: Number(d.comisionTasa),
    recibes: Number(d.recibes),
    multaPct: Number(d.multaPct ?? 0.1),
    sinMultaHasta: antesDelEvento(d.sinMultaHasta, d.inicio),
  }
}

/** Los demás proveedores de la fiesta (RF-125). Nunca trae precios ni contacto. */
export type EquipoEvento = {
  zona: string
  invitados: number | null
  /** Mi día (AAAA-MM-DD) en la hora del lugar del evento. */
  miDia: string
  lugar: { nombre: string; colonia: string | null; esMio: boolean; dia: string } | null
  proveedores: {
    id: string
    negocio: string
    categoria: string
    servicio: string
    /** AAAA-MM-DD en la hora del lugar del evento. */
    dia: string
    turno: string | null
    inicio: string
    fin: string
  }[]
}

/** `null` si no hay otros proveedores o si el cliente no deja que se coordinen. */
export async function leerEquipoEvento(client: SupabaseClient, id: string) {
  const e = await rpc<EquipoEvento | null>(client, 'equipo_evento', { p_booking: id })
  return e?.proveedores?.length ? e : null
}

/** Notas al momento; los invitados se le proponen al cliente (RF-072). */
export async function modificarReserva(
  client: SupabaseClient,
  id: string,
  cambios: { invitados?: number; notas?: string },
) {
  return rpc<DetalleReservaProveedor>(client, 'modificar_reserva', {
    p_booking: id,
    p_invitados: cambios.invitados ?? null,
    p_notas: cambios.notas ?? null,
  })
}

/** Cancelar como proveedor: el motivo es obligatorio y el cliente recibe todo (RF-070, RF-121). */
export async function cancelarComoProveedor(client: SupabaseClient, id: string, motivo: string) {
  return rpc<Cancellation>(client, 'cancel_booking', { p_booking: id, p_reason: motivo })
}

export type Calificacion = {
  rating: number
  pagos: number
  trato: number
  acuerdos: number
  comentario?: string
}

export async function calificarCliente(client: SupabaseClient, id: string, c: Calificacion) {
  return rpc<{ bookingId: string; publicada: string | null }>(client, 'calificar_cliente', {
    p_booking: id,
    p_rating: c.rating,
    p_pagos: c.pagos,
    p_trato: c.trato,
    p_acuerdos: c.acuerdos,
    p_comentario: c.comentario ?? null,
  })
}

export async function responderResena(client: SupabaseClient, resena: string, texto: string) {
  return rpc<{ id: string; respuesta: string; respondida: string }>(client, 'responder_resena', {
    p_review: resena,
    p_texto: texto,
  })
}

/** Responder la nueva fecha que pidió el cliente (RF-038, función answer_reschedule del A2). */
export async function responderReprogramacion(
  client: SupabaseClient,
  cambio: string,
  acepta: boolean,
) {
  return rpc<{ id: string; status: string }>(client, 'answer_reschedule', {
    p_request: cambio,
    p_accept: acepta,
  })
}
