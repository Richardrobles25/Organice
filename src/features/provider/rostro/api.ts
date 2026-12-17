// Bloque B1 · RF-057 · Video del rostro del representante (migración 20261216000002 y función de
// servidor `video-rostro`). El código vale 20 minutos y una sola vez.
import type { SupabaseClient } from '@supabase/supabase-js'
import { soloVoltear, type Movimiento } from './guia'

/** Versión del permiso que se acepta antes de grabar; súbela si cambia el texto. */
export const VERSION_PERMISO = '1.0'

export type CodigoRostro = { token: string; movimientos: Movimiento[]; vence: string }

export async function iniciarRostro(client: SupabaseClient): Promise<CodigoRostro> {
  const { data, error } = await client.rpc('rostro_iniciar', { p_version: VERSION_PERMISO })
  if (error) throw error
  const codigo = data as CodigoRostro
  return { ...codigo, movimientos: soloVoltear(codigo.movimientos) }
}

/** Lo que ve el teléfono al abrir el código, sin iniciar sesión. */
export async function abrirRostro(
  client: SupabaseClient,
  token: string,
): Promise<{ movimientos: Movimiento[]; negocio: string }> {
  const { data, error } = await client.rpc('rostro_abrir', { p_token: token })
  if (error) throw error
  const abierto = data as { movimientos: string[]; negocio: string }
  return { ...abierto, movimientos: soloVoltear(abierto.movimientos) }
}

export type EstadoRostro = { abierto: boolean; terminado: boolean; vencido: boolean }

export async function estadoRostro(client: SupabaseClient): Promise<EstadoRostro | null> {
  const { data, error } = await client.rpc('rostro_estado')
  if (error) throw error
  return data as EstadoRostro | null
}

async function servidor<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.functions.invoke<T>('video-rostro', { body })
  if (!error && data) return data
  const respuesta = (error as { context?: unknown } | null)?.context
  const detalle =
    respuesta instanceof Response
      ? ((await respuesta.json().catch(() => null)) as { message?: string } | null)
      : null
  throw new Error(detalle?.message ?? 'No pudimos subir tu video. Revisa tu internet')
}

export async function subirRostro(client: SupabaseClient, token: string, video: Blob) {
  const tipo = video.type.split(';')[0]
  const codigo = { codigo: token, formato: tipo === 'video/mp4' ? 'mp4' : 'webm' }
  const { ruta, permiso } = await servidor<{ ruta: string; permiso: string }>(client, {
    accion: 'subir',
    ...codigo,
  })
  const { error } = await client.storage
    .from('identidad')
    .uploadToSignedUrl(ruta, permiso, new Blob([video], { type: tipo }), {
      contentType: tipo,
      // Sin copia en el navegador del equipo: al borrarse, deja de verse.
      cacheControl: '0',
    })
  if (error) throw new Error('No pudimos subir tu video. Revisa tu internet')
  await servidor(client, { accion: 'terminar', ...codigo })
  void limpiarRostros(client)
}

/** Borra los videos que ya no deben estar. La base decide cuáles; si falla, se borran la próxima vez. */
export async function limpiarRostros(client: SupabaseClient) {
  try {
    await client.functions.invoke('video-rostro', { body: { accion: 'limpiar' } })
  } catch {
    // Sin internet o sin la función: no detiene lo que la persona estaba haciendo.
  }
}
