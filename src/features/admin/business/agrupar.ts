import type { PermisoAdmin } from './api'

/** Permisos por revisar de un negocio, separados por los servicios a los que aplican. */
export type GrupoNegocio = {
  negocio: string
  nombre: string
  permisos: number
  /** Cuándo subió el permiso que lleva más tiempo esperando. */
  desde: string
  servicios: { nombre: string; lugar: string | null; permisos: PermisoAdmin[] }[]
}

/** Negocios que se ven a la vez en la cola de Solicitudes y en la de Permisos. */
export const POR_PAGINA = 15

const SIN_SERVICIO = 'Sin servicio todavía'

/**
 * Primero el negocio que lleva más tiempo esperando (la lista llega del permiso más antiguo al más
 * nuevo) y, dentro, sus servicios de la A a la Z. Un permiso que comparten varios servicios (el mismo
 * salón en dos turnos) sale una sola vez, con los nombres de todos.
 */
export function agruparPermisos(lista: PermisoAdmin[]): GrupoNegocio[] {
  const negocios = new Map<
    string,
    { nombre: string; desde: string; servicios: Map<string, PermisoAdmin[]> }
  >()
  for (const p of lista) {
    const id = p.negocio ?? ''
    const grupo = negocios.get(id) ?? {
      nombre: p.nombreNegocio ?? 'Negocio',
      desde: p.subido,
      servicios: new Map(),
    }
    negocios.set(id, grupo)
    const servicio = p.servicios || SIN_SERVICIO
    grupo.servicios.set(servicio, [...(grupo.servicios.get(servicio) ?? []), p])
  }
  return [...negocios].map(([negocio, g]) => ({
    negocio,
    nombre: g.nombre,
    desde: g.desde,
    permisos: [...g.servicios.values()].reduce((n, x) => n + x.length, 0),
    servicios: [...g.servicios]
      .map(([nombre, permisos]) => ({
        nombre,
        lugar: permisos.find((p) => p.lugar)?.lugar ?? null,
        permisos,
      }))
      .sort(
        (a, b) =>
          Number(a.nombre === SIN_SERVICIO) - Number(b.nombre === SIN_SERVICIO) ||
          a.nombre.localeCompare(b.nombre, 'es', { numeric: true }),
      ),
  }))
}
