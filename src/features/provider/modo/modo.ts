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

// Al aprobarse, "Hazte proveedor" aparece una última vez hasta que la persona ve "¡Tu negocio fue
// aprobado!"; el recorrido del Inicio del proveedor sale una sola vez. Son preferencias de este
// navegador, no permisos.
const claveVisto = (que: string, cuenta: string) => `organice:${que}:${cuenta}`

function leer(que: string, cuenta: string): boolean {
  try {
    return localStorage.getItem(claveVisto(que, cuenta)) === '1'
  } catch {
    return false
  }
}

function marcar(que: string, cuenta: string) {
  try {
    localStorage.setItem(claveVisto(que, cuenta), '1')
  } catch {
    // Sin almacenamiento: se vuelve a mostrar la próxima vez.
  }
}

export const aprobadoVisto = (cuenta: string) => leer('aprobado-visto', cuenta)
export const marcarAprobadoVisto = (cuenta: string) => marcar('aprobado-visto', cuenta)
export const recorridoVisto = (cuenta: string) => leer('recorrido-visto', cuenta)
export const marcarRecorridoVisto = (cuenta: string) => marcar('recorrido-visto', cuenta)
