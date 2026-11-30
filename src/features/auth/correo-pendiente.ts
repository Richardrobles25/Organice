// Correo que espera verificación y el tipo de cuenta con que se registró. Se guardan al registrarse
// para poder reenviar el enlace aunque la persona recargue la página, y para que "Cambiar correo"
// regrese al mismo registro (de usuario o de negocio).

const CLAVE = 'organice:correo-pendiente'

export type TipoCuenta = 'usuario' | 'proveedor'

type Pendiente = { correo: string; tipo: TipoCuenta }

function leer(): Pendiente | null {
  try {
    const crudo = localStorage.getItem(CLAVE)
    if (!crudo) return null
    // Versión anterior: solo el correo como texto.
    if (!crudo.startsWith('{')) return { correo: crudo, tipo: 'usuario' }
    const dato = JSON.parse(crudo) as Partial<Pendiente>
    return dato.correo
      ? { correo: dato.correo, tipo: dato.tipo === 'proveedor' ? 'proveedor' : 'usuario' }
      : null
  } catch {
    return null
  }
}

export function guardarCorreoPendiente(correo: string, tipo: TipoCuenta = 'usuario') {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ correo, tipo }))
  } catch {
    // Almacenamiento bloqueado: solo se pierde el reenvío automático.
  }
}

export function leerCorreoPendiente(): string | null {
  return leer()?.correo ?? null
}

/** Registro al que vuelve "Cambiar correo": el de negocio si así se registró. */
export function rutaRegistroPendiente(): string {
  return leer()?.tipo === 'proveedor' ? '/registro?tipo=proveedor' : '/registro'
}

export function olvidarCorreoPendiente() {
  try {
    localStorage.removeItem(CLAVE)
  } catch {
    // Nada que hacer.
  }
}
