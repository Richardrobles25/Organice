// Una cuenta, dos modos (organizador y proveedor). Bloque B1.
import type { MiNegocio } from '../registro/api'

/** Dónde va el negocio de la cuenta. */
export type EstadoNegocio =
  | 'ninguno' // nunca ha registrado un negocio
  | 'borrador' // guardó el paso 1, no ha enviado la solicitud
  | 'revision' // envió la solicitud; administración la revisa (24 a 48 h)
  | 'correcciones' // administración pidió más información o la rechazó
  | 'aprobado'
  | 'suspendido'

export function estadoDe(mio: MiNegocio | null): EstadoNegocio {
  if (!mio) return 'ninguno'
  switch (mio.status) {
    case 'aprobado':
      return 'aprobado'
    case 'suspendido':
      return 'suspendido'
    case 'falta_info':
    case 'rechazado':
      return 'correcciones'
    default:
      return mio.enviado ? 'revision' : 'borrador'
  }
}

/** Lo que dice el menú de cuenta debajo de "Mi negocio" según el estado. */
export const DETALLE_ESTADO: Record<EstadoNegocio, string> = {
  ninguno: 'Publica tu negocio y recibe reservas',
  borrador: 'Termina tu registro',
  revision: 'Tu solicitud está en revisión',
  correcciones: 'Revisa lo que te pedimos corregir',
  aprobado: 'Administra tu negocio',
  suspendido: 'Tu negocio está suspendido',
}

// El modo elegido se recuerda por cuenta en este navegador (es una preferencia, no un permiso: lo
// que cada quien puede ver lo deciden la base y sus permisos).
const clave = (cuenta: string) => `organice:modo-proveedor:${cuenta}`

export function leerModoProveedor(cuenta: string): boolean {
  try {
    return localStorage.getItem(clave(cuenta)) === '1'
  } catch {
    return false
  }
}

export function guardarModoProveedor(cuenta: string, activo: boolean) {
  try {
    if (activo) localStorage.setItem(clave(cuenta), '1')
    else localStorage.removeItem(clave(cuenta))
  } catch {
    // Sin almacenamiento: el modo dura solo mientras la página está abierta.
  }
}
