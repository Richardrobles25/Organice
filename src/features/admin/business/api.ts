// Bloque B1 · RF-095 · Administración de negocios: la comisión propia de cada negocio (proveedores
// fundadores). Todo pasa por funciones de la base que revisan que la cuenta sea de administración.
import type { SupabaseClient } from '@supabase/supabase-js'

export type NegocioAdmin = {
  id: string
  nombre: string
  lugar: string
  status: string
  dueno: string
  correo: string
  fundador: boolean
  /** Comisión que paga (0 a 1): la propia o la general. */
  comision: number
  comisionPropia: boolean
  creado: string
}

export async function soyAdmin(client: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await client.rpc('soy_admin')
    return !error && data === true
  } catch {
    return false
  }
}

type Fila = {
  id: string
  nombre: string
  municipio: string | null
  estado: string | null
  status: string
  dueno: string | null
  correo: string | null
  fundador: boolean
  comision: number | string
  comision_propia: boolean
  creado: string
}

export async function leerNegocios(client: SupabaseClient): Promise<NegocioAdmin[]> {
  const { data, error } = await client.rpc('admin_negocios')
  if (error) throw error
  return ((data ?? []) as Fila[]).map((f) => ({
    id: f.id,
    nombre: f.nombre,
    lugar: [f.municipio, f.estado].filter(Boolean).join(', '),
    status: f.status,
    dueno: f.dueno?.trim() ?? '',
    correo: f.correo ?? '',
    fundador: f.fundador,
    comision: Number(f.comision),
    comisionPropia: f.comision_propia,
    creado: f.creado,
  }))
}

/** Pone la comisión propia (0 a 1) o la quita (`null`) para volver a la general. */
export async function fijarComision(
  client: SupabaseClient,
  negocio: string,
  tasa: number | null,
  motivo: string,
) {
  const { error } = await client.rpc('fijar_comision', {
    p_negocio: negocio,
    p_tasa: tasa,
    p_motivo: motivo,
  })
  if (error) throw new Error(error.message)
}

/** Estado del negocio en palabras. */
export const ESTADOS: Record<string, string> = {
  pendiente: 'En registro o revisión',
  aprobado: 'Aprobado',
  falta_info: 'Falta información',
  rechazado: 'Rechazado',
  suspendido: 'Suspendido',
}

// ============================================================ revisión (RF-085)

export type Solicitud = {
  id: string
  nombre: string
  tipoPersona: 'fisica' | 'moral'
  lugar: string
  status: string
  enviado: string
  dueno: string
  correo: string
  documentos: number
  categorias: string[]
}

export async function leerSolicitudes(client: SupabaseClient): Promise<Solicitud[]> {
  const { data, error } = await client.rpc('admin_solicitudes')
  if (error) throw error
  return (
    (data ?? []) as {
      id: string
      nombre: string
      tipo_persona: 'fisica' | 'moral' | null
      municipio: string | null
      estado: string | null
      status: string
      enviado: string
      dueno: string | null
      correo: string | null
      documentos: number
      categorias: string[] | null
    }[]
  ).map((f) => ({
    id: f.id,
    nombre: f.nombre,
    tipoPersona: f.tipo_persona ?? 'fisica',
    lugar: [f.municipio, f.estado].filter(Boolean).join(', '),
    status: f.status,
    enviado: f.enviado,
    dueno: f.dueno?.trim() ?? '',
    correo: f.correo ?? '',
    documentos: f.documentos,
    categorias: f.categorias ?? [],
  }))
}

export type DocumentoAdmin = {
  id: string
  tipo: string
  ruta: string
  nombre: string | null
  status: 'pendiente' | 'aprobado' | 'rechazado'
  subido: string
}

export type PermisoAdmin = {
  id: string
  requisito: string
  emisor: string | null
  obligatorio: boolean
  lugar: string | null
  ruta: string
  archivo: string | null
  status: 'en_revision' | 'aprobado' | 'correcciones'
  nota: string | null
  subido: string
  /** Solo en la lista general de permisos. */
  negocio?: string
  nombreNegocio?: string
  categoria?: string
  servicios?: string | null
}

export type NegocioRevision = {
  id: string
  nombre: string
  descripcion: string | null
  tipoPersona: 'fisica' | 'moral'
  municipio: string | null
  estado: string | null
  status: string
  enviado: string | null
  nota: string | null
  dueno: string
  correo: string
  whatsapp: string | null
  categorias: string[]
  documentos: DocumentoAdmin[]
  servicios: {
    id: string
    nombre: string
    categoria: string
    lugar: string | null
    estado: string
  }[]
  permisos: PermisoAdmin[]
}

export async function leerNegocioRevision(
  client: SupabaseClient,
  negocio: string,
): Promise<NegocioRevision> {
  const { data, error } = await client.rpc('admin_negocio', { p_negocio: negocio })
  if (error) throw error
  const d = data as Record<string, unknown> & {
    documentos: DocumentoAdmin[]
    permisos: PermisoAdmin[]
    servicios: NegocioRevision['servicios']
  }
  return {
    id: String(d.id),
    nombre: String(d.nombre),
    descripcion: (d.descripcion as string | null) ?? null,
    tipoPersona: ((d.tipo_persona as string | null) ?? 'fisica') as 'fisica' | 'moral',
    municipio: (d.municipio as string | null) ?? null,
    estado: (d.estado as string | null) ?? null,
    status: String(d.status),
    enviado: (d.enviado as string | null) ?? null,
    nota: (d.nota as string | null) ?? null,
    dueno: String(d.dueno ?? '').trim(),
    correo: String(d.correo ?? ''),
    whatsapp: (d.whatsapp as string | null) ?? null,
    categorias: (d.categorias as string[]) ?? [],
    documentos: d.documentos ?? [],
    servicios: d.servicios ?? [],
    permisos: d.permisos ?? [],
  }
}

export type Decision = 'aprobado' | 'falta_info' | 'rechazado'

export async function revisarNegocio(
  client: SupabaseClient,
  negocio: string,
  decision: Decision,
  nota: string,
  documentos: Record<string, 'aprobado' | 'rechazado'> = {},
) {
  const { error } = await client.rpc('admin_revisar_negocio', {
    p_negocio: negocio,
    p_decision: decision,
    p_nota: nota,
    p_documentos: documentos,
  })
  if (error) throw new Error(error.message)
}

export async function leerPermisosPorRevisar(client: SupabaseClient): Promise<PermisoAdmin[]> {
  const { data, error } = await client.rpc('admin_permisos', { p_estado: 'en_revision' })
  if (error) throw error
  return ((data ?? []) as (Omit<PermisoAdmin, 'nombreNegocio'> & { nombre_negocio: string })[]).map(
    ({ nombre_negocio, ...p }) => ({ ...p, nombreNegocio: nombre_negocio }),
  )
}

export async function revisarPermiso(
  client: SupabaseClient,
  permiso: string,
  decision: 'aprobado' | 'correcciones',
  nota: string,
) {
  const { error } = await client.rpc('admin_revisar_permiso', {
    p_permiso: permiso,
    p_decision: decision,
    p_nota: nota,
  })
  if (error) throw new Error(error.message)
}

/** Enlace de 5 minutos para abrir un documento del cubo privado (solo administración lo lee). */
export async function enlaceDocumento(client: SupabaseClient, ruta: string): Promise<string> {
  const { data, error } = await client.storage.from('privado').createSignedUrl(ruta, 300)
  if (error || !data) throw new Error('No pudimos abrir el documento.')
  return data.signedUrl
}

/** Abre un documento del cubo privado en otra pestaña (la pestaña se abre antes, para que el
 *  navegador no la bloquee). */
export async function abrirDocumento(
  client: SupabaseClient,
  ruta: string,
  alError: (texto: string) => void,
) {
  const ventana = window.open('', '_blank')
  try {
    const url = await enlaceDocumento(client, ruta)
    if (ventana) ventana.location.href = url
    else window.open(url, '_blank')
  } catch (e) {
    ventana?.close()
    alError((e as Error).message)
  }
}
