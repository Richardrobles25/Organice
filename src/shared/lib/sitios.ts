// RF-122 · Cada dirección de ORGANICE enseña una parte de la misma app:
//
//   - `admin.` (admin.organice.mx): solo el panel del equipo.
//   - `pruebas.` (pruebas.organice.mx): la app de clientes y proveedores; el panel se abre en `admin.`.
//   - Cualquier otra (la de workers.dev, las vistas previas y la computadora de cada quien): todo junto.
//
// La página pública (organice.mx) se publica aparte. Esto solo ordena las pantallas: los permisos
// del equipo los revisa siempre la base.

export type Sitio = 'equipo' | 'app' | 'todo'

type Lugar = Pick<Location, 'hostname' | 'host' | 'protocol'>

export function sitioDe({ hostname }: Pick<Location, 'hostname'>): Sitio {
  if (hostname.startsWith('admin.')) return 'equipo'
  if (hostname.startsWith('pruebas.')) return 'app'
  return 'todo'
}

export const sitioActual = () => sitioDe(window.location)

const empieza = (ruta: string, inicios: string[]) =>
  inicios.some((i) => ruta === i || ruta.startsWith(`${i}/`))

const DEL_PANEL = ['/admin', '/equipo']
/** Lo que se puede abrir en `admin.`: el panel, entrar, recuperar la contraseña y lo legal. */
const EN_ADMIN = [...DEL_PANEL, '/iniciar-sesion', '/recuperar', '/privacidad', '/terminos']

/** La dirección del panel vista desde `pruebas.`. */
export const direccionPanel = (ruta: string, lugar: Lugar = window.location) =>
  `${lugar.protocol}//${lugar.host.replace(/^pruebas\./, 'admin.')}${ruta}`

/**
 * A dónde mandar una pantalla que no va en esta dirección: `ruta` dentro de la misma, `fuera` en la
 * otra. `null` si la pantalla sí va aquí. `resto` es lo que sigue a la ruta ("?…" y "#…"): las
 * invitaciones al equipo traen ahí su código.
 */
export function cambioDeSitio(
  ruta: string,
  resto = '',
  lugar: Lugar = window.location,
): { ruta: string } | { fuera: string } | null {
  const sitio = sitioDe(lugar)
  if (sitio === 'equipo' && !empieza(ruta, EN_ADMIN)) return { ruta: '/admin' }
  if (sitio === 'app' && empieza(ruta, DEL_PANEL))
    return { fuera: direccionPanel(ruta + resto, lugar) }
  return null
}

/** Abre otra dirección (aparte para poder probarlo). */
export const irA = (direccion: string) => window.location.replace(direccion)
