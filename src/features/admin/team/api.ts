// Pieza 1.11 · RF-122 a RF-124 · Equipo interno: roles, permisos, invitaciones y bitácora. Todo lo
// revisa la base (`private.tiene_permiso`); aquí solo se piden los datos y se explican los errores.
import type { SupabaseClient } from '@supabase/supabase-js'

export type Rol = 'dueno' | 'soporte' | 'finanzas'

export type Permisos = {
  roles: Rol[]
  permisos: string[]
  estado: 'activo' | 'suspendido'
  soloLectura: boolean
}

export const NOMBRE_ROL: Record<Rol, string> = {
  dueno: 'Dueño',
  soporte: 'Soporte',
  finanzas: 'Finanzas',
}

export const nombreRoles = (roles: Rol[]) => roles.map((r) => NOMBRE_ROL[r] ?? r).join(' y ')

export const puede = (p: Permisos | null | undefined, permiso: string) =>
  !!p && p.estado === 'activo' && p.permisos.includes(permiso)

/** Error de la base o de la función `equipo` con su código (por ejemplo `ER2FA` o `42501`). */
export class ErrorEquipo extends Error {
  readonly code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

/** Le falta (o tiene que volver a) escribir su código de dos pasos. */
export const faltaCodigo = (e: unknown) => e instanceof ErrorEquipo && e.code === 'ER2FA'

function revisar(error: { message: string; code?: string } | null) {
  if (error) throw new ErrorEquipo(error.message, error.code)
}

// Los permisos de cada cuenta se piden una vez y se comparten entre pantallas.
const recordados = new Map<string, Permisos | null>()

export function olvidarPermisos() {
  recordados.clear()
}

export function permisosRecordados(cuenta: string): Permisos | null | undefined {
  return recordados.get(cuenta)
}

/** Roles y permisos de quien está dentro; `null` si no es del equipo. */
export async function leerMisPermisos(
  client: SupabaseClient,
  cuenta: string,
): Promise<Permisos | null> {
  const { data, error } = await client.rpc('mis_permisos')
  revisar(error)
  const p = data as {
    roles: Rol[]
    permisos: string[]
    estado: Permisos['estado']
    solo_lectura: boolean
  } | null
  const permisos =
    p && Array.isArray(p.roles) && Array.isArray(p.permisos)
      ? { roles: p.roles, permisos: p.permisos, estado: p.estado, soloLectura: p.solo_lectura }
      : null
  recordados.set(cuenta, permisos)
  return permisos
}

/** ¿La cuenta es del equipo? (para llevarla a su panel al iniciar sesión) */
export async function esDelEquipo(client: SupabaseClient): Promise<boolean> {
  try {
    const { data } = await client.auth.getUser()
    return !!data.user && (await leerMisPermisos(client, data.user.id)) !== null
  } catch {
    return false
  }
}

// ============================================================ Equipo (RF-123)
export type Miembro = {
  id: string
  nombre: string
  correo: string
  roles: Rol[]
  estado: 'activo' | 'suspendido'
  soloLectura: boolean
  ingreso: string
  ultimoAcceso: string | null
  dosPasos: boolean
  motivo: string | null
}

export type Invitacion = {
  id: string
  correo: string
  nombre: string | null
  roles: Rol[]
  soloLectura: boolean
  invitado: string
  vence: string
  invito: string
}

export async function leerEquipo(client: SupabaseClient): Promise<Miembro[]> {
  const { data, error } = await client.rpc('equipo_lista')
  revisar(error)
  return (
    (data ?? []) as {
      id: string
      nombre: string | null
      correo: string | null
      roles: Rol[] | null
      estado: Miembro['estado']
      solo_lectura: boolean
      ingreso: string
      ultimo_acceso: string | null
      dos_pasos: boolean
      motivo: string | null
    }[]
  ).map((m) => ({
    id: m.id,
    nombre: m.nombre?.trim() ?? '',
    correo: m.correo ?? '',
    roles: m.roles ?? [],
    estado: m.estado,
    soloLectura: m.solo_lectura,
    ingreso: m.ingreso,
    ultimoAcceso: m.ultimo_acceso,
    dosPasos: m.dos_pasos,
    motivo: m.motivo,
  }))
}

export async function leerInvitaciones(client: SupabaseClient): Promise<Invitacion[]> {
  const { data, error } = await client.rpc('equipo_invitaciones')
  revisar(error)
  return (
    (data ?? []) as {
      id: string
      correo: string
      nombre: string | null
      roles: Rol[]
      solo_lectura: boolean
      invitado: string
      vence: string
      invito: string | null
    }[]
  ).map((i) => ({
    id: i.id,
    correo: i.correo,
    nombre: i.nombre,
    roles: i.roles,
    soloLectura: i.solo_lectura,
    invitado: i.invitado,
    vence: i.vence,
    invito: i.invito?.trim() ?? '',
  }))
}

/** Llama a la función de servidor `equipo` (invitar y reiniciar los dos pasos). */
async function funcionEquipo(client: SupabaseClient, cuerpo: Record<string, unknown>) {
  const { error } = await client.functions.invoke('equipo', { body: cuerpo })
  if (!error) return
  const respuesta = (error as { context?: Response }).context
  const detalle = (await respuesta?.json?.().catch(() => null)) as {
    code?: string
    message?: string
  } | null
  throw new ErrorEquipo(detalle?.message ?? 'No pudimos completar la acción.', detalle?.code)
}

export async function invitar(
  client: SupabaseClient,
  datos: { correo: string; nombre: string; roles: Rol[]; soloLectura: boolean },
) {
  await funcionEquipo(client, {
    accion: 'invitar',
    correo: datos.correo,
    nombre: datos.nombre,
    roles: datos.roles,
    solo_lectura: datos.soloLectura,
  })
}

export async function reiniciarVerificacion(client: SupabaseClient, cuenta: string) {
  await funcionEquipo(client, { accion: 'reiniciar_verificacion', cuenta })
}

export async function revocarInvitacion(client: SupabaseClient, invitacion: string) {
  const { error } = await client.rpc('revocar_invitacion', { p_invitacion: invitacion })
  revisar(error)
}

export async function cambiarRoles(
  client: SupabaseClient,
  cuenta: string,
  roles: Rol[],
  soloLectura: boolean,
) {
  const { error } = await client.rpc('cambiar_roles', {
    p_cuenta: cuenta,
    p_roles: roles,
    p_solo_lectura: soloLectura,
  })
  revisar(error)
}

export async function suspender(client: SupabaseClient, cuenta: string, motivo: string) {
  const { error } = await client.rpc('suspender_del_equipo', { p_cuenta: cuenta, p_motivo: motivo })
  revisar(error)
}

export async function reactivar(client: SupabaseClient, cuenta: string) {
  const { error } = await client.rpc('reactivar_en_equipo', { p_cuenta: cuenta })
  revisar(error)
}

export async function aceptarInvitacion(client: SupabaseClient) {
  const { error } = await client.rpc('aceptar_invitacion')
  revisar(error)
  olvidarPermisos()
}

// ============================================================ Bitácora (RF-124)
export type Registro = {
  id: string
  cuando: string
  nombre: string
  correo: string
  roles: Rol[]
  accion: string
  entidad: string
  antes: Record<string, unknown> | null
  despues: Record<string, unknown> | null
}

export async function leerBitacora(
  client: SupabaseClient,
  filtros: { accion?: string; actor?: string } = {},
): Promise<Registro[]> {
  const { data, error } = await client.rpc('bitacora', {
    p_accion: filtros.accion ?? null,
    p_actor: filtros.actor ?? null,
  })
  revisar(error)
  return (
    (data ?? []) as {
      id: string
      cuando: string
      nombre: string | null
      correo: string | null
      roles: Rol[] | null
      accion: string
      entidad: string
      antes: Record<string, unknown> | null
      despues: Record<string, unknown> | null
    }[]
  ).map((r) => ({
    id: r.id,
    cuando: r.cuando,
    nombre: r.nombre?.trim() ?? '',
    correo: r.correo ?? '',
    roles: r.roles ?? [],
    accion: r.accion,
    entidad: r.entidad,
    antes: r.antes,
    despues: r.despues,
  }))
}

/** Cada acción de la bitácora en palabras. */
export const ACCIONES: Record<string, string> = {
  agregar_nota: 'Escribió una nota interna',
  cambiar_limite: 'Cambió un límite',
  privacidad_en_proceso: 'Tomó una solicitud de privacidad',
  mandar_aviso: 'Mandó un aviso masivo',
  cambiar_interruptor: 'Encendió o apagó una función',
  resolver_reporte: 'Revisó un reporte de usuario',
  crear_caso: 'Abrió un caso de soporte',
  revisar_intentos_contacto: 'Revisó intentos de contacto en el chat',
  privacidad_exportar: 'Descargó los datos de alguien (Acceso)',
  privacidad_corregir: 'Corrigió los datos de alguien',
  privacidad_sin_promociones: 'Apagó las promociones de alguien',
  privacidad_borrar: 'Borró los datos de alguien',
  privacidad_resolver: 'Resolvió una solicitud de privacidad',
  privacidad_rechazar: 'Rechazó una solicitud de privacidad',
  revisar_negocio: 'Revisó un negocio',
  revisar_permiso: 'Revisó un permiso',
  revisar_fotos: 'Revisó fotos de un negocio',
  fijar_comision: 'Cambió una comisión',
  responder_reclamacion: 'Respondió una reclamación de pago',
  leer_chat: 'Leyó un chat con disputa',
  invitar_al_equipo: 'Invitó al equipo',
  revocar_invitacion: 'Canceló una invitación',
  aceptar_invitacion: 'Entró al equipo',
  cambiar_roles: 'Cambió roles',
  suspender_del_equipo: 'Suspendió a alguien del equipo',
  reactivar_en_equipo: 'Reactivó a alguien del equipo',
  reiniciar_verificacion: 'Reinició la verificación en dos pasos',
  cambiar_comision_general: 'Cambió la comisión general',
  cambiar_tarifa_servicio: 'Encendió o apagó la tarifa de servicio',
}

// ============================================================ Configuración general (RF-095)
export type Limites = {
  reembolso_dueno: number
  multa_dueno: number
  cancelacion_proveedor: number
  respuesta_horas: number
  /** Multa al proveedor que cancela fuera de sus 24 horas, como fracción del precio (RF-121). */
  multa_proveedor: number
}

export type Configuracion = {
  comisionGeneral: number
  tarifa: { activa: boolean; porcentaje: number }
  limites: Limites
}

export async function leerConfiguracion(client: SupabaseClient): Promise<Configuracion> {
  const { data, error } = await client.rpc('configuracion_general')
  revisar(error)
  const d = data as {
    comision_general: number
    tarifa_servicio: { activa: boolean; porcentaje: number }
    limites?: Partial<Limites>
  }
  return {
    limites: {
      reembolso_dueno: Number(d.limites?.reembolso_dueno ?? 5000),
      multa_dueno: Number(d.limites?.multa_dueno ?? 3000),
      cancelacion_proveedor: Number(d.limites?.cancelacion_proveedor ?? 0.1),
      respuesta_horas: Number(d.limites?.respuesta_horas ?? 24),
      multa_proveedor: Number(d.limites?.multa_proveedor ?? 0.1),
    },
    comisionGeneral: Number(d.comision_general),
    tarifa: {
      activa: !!d.tarifa_servicio?.activa,
      porcentaje: Number(d.tarifa_servicio?.porcentaje ?? 0.03),
    },
  }
}

export async function cambiarLimite(
  client: SupabaseClient,
  clave: keyof Limites,
  valor: number,
  motivo: string,
) {
  const { error } = await client.rpc('cambiar_limite', {
    p_clave: clave,
    p_valor: valor,
    p_motivo: motivo,
  })
  revisar(error)
}

export async function cambiarComisionGeneral(client: SupabaseClient, tasa: number, motivo: string) {
  const { error } = await client.rpc('cambiar_comision_general', { p_tasa: tasa, p_motivo: motivo })
  revisar(error)
}

export async function cambiarTarifaServicio(
  client: SupabaseClient,
  activa: boolean,
  motivo: string,
) {
  const { error } = await client.rpc('cambiar_tarifa_servicio', {
    p_activa: activa,
    p_motivo: motivo,
  })
  revisar(error)
}
