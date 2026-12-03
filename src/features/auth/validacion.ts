// Reglas de los formularios de acceso (RF-001, RF-006). Las mismas reglas las revisa Supabase Auth
// (supabase/config.jsonc), así que esto solo sirve para avisar antes de enviar.

import { PRIVACIDAD, TERMINOS } from './documentos-legales'

/** Versión de los términos y del aviso de privacidad que acepta quien se registra. */
export const VERSION_TERMINOS = TERMINOS.version
export const VERSION_PRIVACIDAD = PRIVACIDAD.version

export type ReglaContrasena = { id: string; texto: string; cumple: (valor: string) => boolean }

/**
 * Mínimo 8 caracteres que mezclen letras y números (decisión del 02/12/2026). Mayúsculas y
 * símbolos son opcionales. Supabase Auth revisa lo mismo: `password_requirements = letters_digits`.
 */
export const REGLAS_CONTRASENA: ReglaContrasena[] = [
  { id: 'largo', texto: 'Mínimo 8 caracteres', cumple: (v) => v.length >= 8 },
  { id: 'letra', texto: 'Una letra', cumple: (v) => /\p{L}/u.test(v) },
  { id: 'numero', texto: 'Un número', cumple: (v) => /\d/.test(v) },
]

export function contrasenaValida(valor: string): boolean {
  return REGLAS_CONTRASENA.every((regla) => regla.cumple(valor))
}

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function correoValido(valor: string): boolean {
  return CORREO.test(valor.trim())
}

export type DatosRegistro = {
  nombre: string
  correo: string
  contrasena: string
  confirmacion: string
  acepta: boolean
}

export type ErroresRegistro = Partial<Record<keyof DatosRegistro, string>>

export function validarRegistro(datos: DatosRegistro): ErroresRegistro {
  const errores: ErroresRegistro = {}
  if (datos.nombre.trim().length < 2) errores.nombre = 'Escribe tu nombre completo.'
  if (!correoValido(datos.correo)) errores.correo = 'Escribe un correo válido, como ana@gmail.com.'
  if (!contrasenaValida(datos.contrasena))
    errores.contrasena = 'Tu contraseña todavía no cumple todo lo de abajo.'
  if (!datos.confirmacion) errores.confirmacion = 'Repite tu contraseña.'
  else if (datos.confirmacion !== datos.contrasena)
    errores.confirmacion = 'Las contraseñas no coinciden.'
  if (!datos.acepta) errores.acepta = 'Debes aceptar los Términos y el Aviso de privacidad'
  return errores
}
