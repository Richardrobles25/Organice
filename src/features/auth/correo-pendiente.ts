// Correo que espera verificación. Se guarda al registrarse para poder reenviar el enlace aunque la
// persona recargue la página o abra el enlace vencido.

const CLAVE = 'organice:correo-pendiente'

export function guardarCorreoPendiente(correo: string) {
  try {
    localStorage.setItem(CLAVE, correo)
  } catch {
    // Almacenamiento bloqueado: solo se pierde el reenvío automático.
  }
}

export function leerCorreoPendiente(): string | null {
  try {
    return localStorage.getItem(CLAVE)
  } catch {
    return null
  }
}

export function olvidarCorreoPendiente() {
  try {
    localStorage.removeItem(CLAVE)
  } catch {
    // Nada que hacer.
  }
}
