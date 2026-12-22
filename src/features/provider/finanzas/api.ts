// Bloque B5 · Dinero del proveedor: llamadas a las funciones de la base
// (20261225000001_finanzas_proveedor.sql). Los montos salen de los cobros reales, nunca del estado
// de la reserva, y lo que se espera recibir lo calcula la base.
import type { SupabaseClient } from '@supabase/supabase-js'
import { aError } from '@/features/bookings/api'

async function rpc<T>(client: SupabaseClient, nombre: string, args?: Record<string, unknown>) {
  const { data, error } = await client.rpc(nombre, args)
  if (error) throw aError(error)
  return data as T
}

type Montos = {
  bruto: number
  comision: number
  /** Cuota de la pasarela que se le descuenta al proveedor. */
  pasarela: number
  neto: number
}

export type Cobro = Montos & {
  reserva: string
  tipo: 'anticipo' | 'saldo' | 'total'
  /** AAAA-MM-DD en la hora del negocio. */
  dia: string
}

export type EstadoPago = 'programado' | 'por_liberar' | 'liberado' | 'cancelada'

export type PagoReserva = Montos & {
  id: string
  folio: string
  evento: string | null
  cliente: string
  /** Día del evento, en la hora del lugar. */
  dia: string
  estado: EstadoPago
  /** Último día en que la pasarela debe liberarlo (48 horas después del evento). */
  limite: string
  reclamable: boolean
}

export type Multa = {
  reserva: string
  folio: string
  monto: number
  estado: 'pendiente' | 'aplicada' | 'condonada'
  creada: string
}

export type Finanzas = {
  zona: string
  hoy: string
  cobros: Cobro[]
  reservas: PagoReserva[]
  multas: Multa[]
}

export type Reclamacion = {
  id: string
  folio: string
  reserva: string
  reservaFolio: string
  evento: string | null
  cliente: string
  esperado: number
  recibido: number
  descripcion: string
  estado: 'abierta' | 'en_proceso' | 'resuelta'
  creada: string
  responder: string
  respuesta: string | null
  respondida: string | null
}

export const leerFinanzas = (client: SupabaseClient) => rpc<Finanzas>(client, 'finanzas_proveedor')

export const leerReclamaciones = (client: SupabaseClient) =>
  rpc<Reclamacion[]>(client, 'reclamaciones_proveedor')

/** Crea la reclamación y devuelve su folio. */
export const crearReclamacion = (
  client: SupabaseClient,
  reserva: string,
  recibido: number,
  descripcion: string,
) =>
  rpc<string>(client, 'crear_reclamacion', {
    p_booking: reserva,
    p_recibido: recibido,
    p_descripcion: descripcion,
  })
