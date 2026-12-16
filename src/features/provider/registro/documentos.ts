// Bloque B1 · RF-056 y RF-057: documentos del negocio en el paso 2 del registro (migraciones
// 20261203000002 y 20261203000004). Identidad y datos fiscales; la empresa además acta y poder.
// Las licencias van con cada servicio. Los archivos viven en el cubo privado.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { IconName } from '@/shared/components'
import { limpiarRostros } from '../rostro/api'

export type TipoDocumento =
  | 'identificacion'
  | 'video_rostro'
  | 'comprobante_domicilio'
  | 'constancia_fiscal'
  | 'acta_constitutiva'
  | 'poder_representante'

export const DOCUMENTOS: Record<TipoDocumento, { titulo: string; ayuda: string; icono: IconName }> =
  {
    identificacion: {
      titulo: 'INE o pasaporte',
      ayuda: 'Frente y vuelta del representante.',
      icono: 'user',
    },
    video_rostro: {
      titulo: 'Video del rostro',
      ayuda: 'Para compararlo con la identificación.',
      icono: 'user',
    },
    comprobante_domicilio: {
      titulo: 'Comprobante de domicilio',
      ayuda: 'Del negocio, con menos de 3 meses.',
      icono: 'home',
    },
    constancia_fiscal: {
      titulo: 'Constancia de situación fiscal (RFC)',
      ayuda: 'Del negocio o del representante.',
      icono: 'agenda',
    },
    acta_constitutiva: {
      titulo: 'Acta constitutiva',
      ayuda: 'Con sus modificaciones, si las hay.',
      icono: 'agenda',
    },
    poder_representante: {
      titulo: 'Poder del representante',
      ayuda: 'Notarial, de quien firma por la empresa.',
      icono: 'shield',
    },
  }

export type Documento = {
  tipo: TipoDocumento
  ruta: string | null
  nombre: string | null
  tamano: number | null
  status: 'pendiente' | 'aprobado' | 'rechazado' | null
}

export const carpetaDocumentos = (negocio: string) => `proveedores/${negocio}/documentos`

/** Los documentos que le tocan al negocio, subidos o no, en orden. */
export async function leerDocumentos(client: SupabaseClient): Promise<Documento[]> {
  const { data, error } = await client.rpc('mis_documentos')
  if (error) throw error
  return (data ?? []) as Documento[]
}

/** Registra un archivo ya subido; si reemplaza a otro, borra el anterior del cubo. */
export async function guardarDocumento(
  client: SupabaseClient,
  tipo: TipoDocumento,
  ruta: string,
  archivo: File,
) {
  const { data, error } = await client.rpc('guardar_documento', {
    p_tipo: tipo,
    p_ruta: ruta,
    p_nombre: archivo.name,
    p_tamano: archivo.size,
  })
  if (error) throw error
  if (data) await client.storage.from('privado').remove([data as string])
}

export async function quitarDocumento(client: SupabaseClient, tipo: TipoDocumento) {
  const { data, error } = await client.rpc('quitar_documento', { p_tipo: tipo })
  if (error) throw error
  if (data) await client.storage.from('privado').remove([data as string])
}

/** Envía la solicitud. Devuelve la hora de envío. */
export async function enviarSolicitud(client: SupabaseClient): Promise<string> {
  const { data, error } = await client.rpc('enviar_solicitud')
  if (error) throw error
  return data as string
}

/** "1.2 MB" o "320 KB". */
export function tamanoLegible(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/**
 * Cancela la solicitud: primero borra sus archivos del cubo privado (mientras la carpeta todavía es
 * de su negocio; después el permiso ya no lo deja) y luego el negocio, que también quita el rol de
 * proveedor. La cuenta sigue siendo la misma para organizar fiestas.
 */
export async function cancelarSolicitud(client: SupabaseClient, negocio: string) {
  const carpeta = carpetaDocumentos(negocio)
  const { data: archivos } = await client.storage.from('privado').list(carpeta, { limit: 100 })
  const rutas = (archivos ?? []).map((a) => `${carpeta}/${a.name}`)
  if (rutas.length) await client.storage.from('privado').remove(rutas)
  const { error } = await client.rpc('cancelar_solicitud')
  if (error) throw error
  void limpiarRostros(client)
}

/** Una nota por documento, en un solo texto: "INE o pasaporte: se ve borrosa", un renglón cada una. */
export const juntarNotas = (notas: { titulo: string; nota: string }[]) =>
  notas.map((x) => `${x.titulo}: ${x.nota.replace(/\s+/g, ' ').trim()}`).join('\n')

/** Lo que el equipo pidió corregir de un documento, si lo escribió aparte. */
export function notaDe(nota: string | null | undefined, titulo: string): string | undefined {
  const inicio = `${titulo}: `
  return nota
    ?.split('\n')
    .find((r) => r.startsWith(inicio))
    ?.slice(inicio.length)
}
