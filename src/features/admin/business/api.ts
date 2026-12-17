// Bloque B1 · RF-095 · Administración de negocios: la comisión propia de cada negocio (proveedores
// fundadores). Todo pasa por funciones de la base que revisan que la cuenta sea de administración.
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DatosDePermiso } from '@/features/provider/catalogo/api'
import { soloVoltear, type Movimiento } from '@/features/provider/rostro/guia'
import { ErrorEquipo } from '../team/api'

export type NegocioAdmin = {
  id: string
  nombre: string
  lugar: string
  status: string
  dueno: string
  correo: string
  fundador: boolean
  /** Comisión que paga (0 a 1): la propia o la general. `null` si el rol no ve dinero (Soporte). */
  comision: number | null
  comisionPropia: boolean
  creado: string
}

type Fila = {
  id: string
  nombre: string
  municipio: string | null
  estado: string | null
  status: string
  dueno: string | null
  correo: string | null
  fundador: boolean | null
  comision: number | string | null
  comision_propia: boolean | null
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
    fundador: !!f.fundador,
    comision: f.comision === null ? null : Number(f.comision),
    comisionPropia: !!f.comision_propia,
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
  if (error) throw new ErrorEquipo(error.message, error.code)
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
  if (error) throw new ErrorEquipo(error.message, error.code)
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
  if (error) throw new ErrorEquipo(error.message, error.code)
}

/** Datos de un permiso y contra qué compararlos (RF-085). */
export type ComprobacionPermiso = DatosDePermiso & {
  vencido: boolean
  negocio: string
  dueno: string
  /** Otros negocios que usaron el mismo folio en el mismo tipo de documento. */
  repetido: string[]
}

export async function comprobarPermiso(
  client: SupabaseClient,
  permiso: string,
): Promise<ComprobacionPermiso> {
  const { data, error } = await client.rpc('admin_comprobar_permiso', { p_permiso: permiso })
  if (error) throw new ErrorEquipo(error.message, error.code)
  return data as ComprobacionPermiso
}

/** El equipo completa o corrige los datos leyendo el documento; devuelve la comprobación. */
export async function guardarDatosPermiso(
  client: SupabaseClient,
  permiso: string,
  datos: DatosDePermiso,
): Promise<ComprobacionPermiso> {
  const { data, error } = await client.rpc('admin_datos_permiso', {
    p_permiso: permiso,
    p_folio: datos.folio,
    p_titular: datos.titular,
    p_vence: datos.vence,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
  return data as ComprobacionPermiso
}

export type RespuestaSat =
  { encontrada: false } | { encontrada: true; rfc: string; nombre: string; situacion: string }

/** Consulta la constancia en el SAT por el servidor (función `constancia-sat`). No se guarda nada. */
export async function consultarSat(
  client: SupabaseClient,
  negocio: string,
  qr: string,
): Promise<RespuestaSat> {
  const { data, error } = await client.functions.invoke<RespuestaSat>('constancia-sat', {
    body: { negocio, qr },
  })
  if (error || !data) throw error ?? new Error('sin respuesta')
  return data
}

/** Qué movimientos se pidieron en un video del rostro y si ya se borró. */
export async function leerVideoRostro(
  client: SupabaseClient,
  documento: string,
): Promise<{ movimientos: Movimiento[]; borrado: boolean }> {
  const { data, error } = await client.rpc('admin_video_rostro', { p_documento: documento })
  if (error) throw new ErrorEquipo(error.message, error.code)
  const video = data as { movimientos: string[]; borrado: boolean }
  return { ...video, movimientos: soloVoltear(video.movimientos) }
}
