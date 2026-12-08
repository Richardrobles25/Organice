// Solo para pruebas: una cuenta del equipo con rol de dueño que ya entró con sus dos pasos.

export const PERMISOS_DUENO = {
  roles: ['dueno'],
  permisos: [
    'gestionar_equipo',
    'configurar',
    'bloquear',
    'ver_bitacora',
    'ver_bitacora_dinero',
    'aprobar_negocios',
    'atender_clientes',
    'leer_disputas',
    'moderar',
    'editar_contenido',
    'suspender',
    'solicitar_reembolsos',
    'ver_dinero',
    'reembolsar',
    'multar',
    'cupones',
    'atender_privacidad',
    'mandar_avisos',
    'atender_casos',
  ],
  estado: 'activo',
  solo_lectura: false,
}

export const PERMISOS_SOPORTE = {
  roles: ['soporte'],
  permisos: [
    'aprobar_negocios',
    'atender_clientes',
    'leer_disputas',
    'moderar',
    'editar_contenido',
    'suspender',
    'solicitar_reembolsos',
    'atender_privacidad',
    'mandar_avisos',
    'atender_casos',
  ],
  estado: 'activo',
  solo_lectura: false,
}

/** `client.auth.mfa` de mentira: la sesión ya está (o no) en `aal2`. */
export const mfaCon = (nivel: 'aal1' | 'aal2') => ({
  getAuthenticatorAssuranceLevel: () => Promise.resolve({ data: { currentLevel: nivel } }),
  listFactors: () => Promise.resolve({ data: { all: [] }, error: null }),
})
