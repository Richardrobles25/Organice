// Bloque B1 · RF-056 y RF-062 · Escanear desde el teléfono con un código QR (migración 20261217000005 y
// función de servidor `escanear-documento`). El código vale 20 minutos y una sola vez.
import type { SupabaseClient } from '@supabase/supabase-js'
import { prepararFoto } from '@/shared/lib/archivos'
import type { TipoDocumento } from '../registro/documentos'

/** Un documento del negocio, o un permiso de un servicio. */
export type Que = { tipo: TipoDocumento } | { servicio: string; requisito: string }

export type CodigoEscaneo = { token: string; vence: string }

export async function iniciarEscaneo(client: SupabaseClient, que: Que): Promise<CodigoEscaneo> {
  const { data, error } = await client.rpc(
    'escaneo_iniciar',
    'tipo' in que ? { p_tipo: que.tipo } : { p_servicio: que.servicio, p_requisito: que.requisito },
  )
  if (error) throw error
  return data as CodigoEscaneo
}

export type EscaneoAbierto = {
  tipo: TipoDocumento | null
  permiso: string | null
  negocio: string
}

/** Lo que ve el teléfono al abrir el código, sin iniciar sesión. */
export async function abrirEscaneo(client: SupabaseClient, token: string): Promise<EscaneoAbierto> {
  const { data, error } = await client.rpc('escaneo_abrir', { p_token: token })
  if (error) throw error
  return data as EscaneoAbierto
}

export async function estadoEscaneo(client: SupabaseClient, token: string) {
  const { data, error } = await client.rpc('escaneo_estado', { p_token: token })
  if (error) throw error
  return data as { abierto: boolean; terminado: boolean; vencido: boolean } | null
}

const SIN_SUBIR = 'No pudimos subir tu documento. Revisa tu internet e inténtalo de nuevo'

async function servidor<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await client.functions.invoke<T>('escanear-documento', { body })
  if (!error && data) return data
  const respuesta = (error as { context?: unknown } | null)?.context
  const detalle =
    respuesta instanceof Response
      ? ((await respuesta.json().catch(() => null)) as { message?: string } | null)
      : null
  throw new Error(detalle?.message ?? SIN_SUBIR)
}

/** Sube el archivo con el código, desde el teléfono. */
export async function subirEscaneo(client: SupabaseClient, token: string, archivo: File) {
  const cuerpo = archivo.type.startsWith('image/') ? (await prepararFoto(archivo)).grande : archivo
  const formato = { 'application/pdf': 'pdf', 'image/webp': 'webp' }[cuerpo.type] ?? 'jpg'
  const { ruta, permiso } = await servidor<{ ruta: string; permiso: string }>(client, {
    accion: 'subir',
    codigo: token,
    formato,
  })
  const { error } = await client.storage
    .from('privado')
    .uploadToSignedUrl(ruta, permiso, cuerpo, { contentType: cuerpo.type })
  if (error) throw new Error(SIN_SUBIR)
  await servidor(client, { accion: 'terminar', codigo: token })
}
