// Bloque B1 · RF-085 · Una cuenta de administración también puede organizar fiestas o tener su
// negocio. El modo en que está se recuerda por cuenta en este navegador: si eligió el modo cliente,
// el Inicio ya no la manda a su panel. Es una preferencia, no un permiso (lo decide la base).
const clave = (cuenta: string) => `organice:modo-admin:${cuenta}`

/** Encendido mientras no elija otro modo. */
export function leerModoAdmin(cuenta: string): boolean {
  try {
    return localStorage.getItem(clave(cuenta)) !== '0'
  } catch {
    return true
  }
}

export function guardarModoAdmin(cuenta: string, activo: boolean) {
  try {
    if (activo) localStorage.removeItem(clave(cuenta))
    else localStorage.setItem(clave(cuenta), '0')
  } catch {
    // Sin almacenamiento: el modo dura solo mientras la página está abierta.
  }
}
