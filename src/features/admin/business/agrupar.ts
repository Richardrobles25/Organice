import { agruparFotos, type FotoPorRevisar, type LugarFotos } from '../fotos/api'
import type { PermisoAdmin } from './api'

/** Permisos por revisar de un negocio, separados por los servicios a los que aplican. */
export type GrupoNegocio = {
  negocio: string
  nombre: string
  permisos: number
  /** Cuándo subió el permiso que lleva más tiempo esperando. */
  desde: string
  servicios: {
    nombre: string
    lugar: string | null
    permisos: PermisoAdmin[]
    /** Las del servicio que todavía no se publica. */
    fotos: LugarFotos[]
  }[]
}

/** Negocios que se ven a la vez en la cola de Solicitudes y en la de Permisos. */
export const POR_PAGINA = 15

const SIN_SERVICIO = 'Sin servicio todavía'

/**
 * Primero el negocio que lleva más tiempo esperando (la lista llega del permiso más antiguo al más
 * nuevo) y, dentro, sus servicios de la A a la Z. Un permiso que comparten varios servicios (el mismo
 * salón en dos turnos) sale una sola vez, con los nombres de todos. Las fotos van con su servicio,
 * aunque ya no le quede ningún permiso pendiente.
 */
export function agruparPermisos(
  lista: PermisoAdmin[],
  fotos: FotoPorRevisar[] = [],
): GrupoNegocio[] {
  const negocios = new Map<
    string,
    {
      nombre: string
      desde: string
      servicios: Map<string, { permisos: PermisoAdmin[]; fotos: LugarFotos[] }>
    }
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
    const x = grupo.servicios.get(servicio) ?? { permisos: [], fotos: [] }
    grupo.servicios.set(servicio, x)
    x.permisos.push(p)
  }
  for (const g of agruparFotos(fotos)) {
    const grupo = negocios.get(g.negocio) ?? {
      nombre: g.nombre,
      desde: g.desde,
      servicios: new Map(),
    }
    negocios.set(g.negocio, grupo)
    if (g.desde < grupo.desde) grupo.desde = g.desde
    for (const lugar of g.lugares) {
      // El permiso puede ser de varios servicios del mismo lugar: "Salón de día, Salón de noche".
      const nombre =
        [...grupo.servicios.keys()].find(
          (n) => n === lugar.nombre || n.split(', ').includes(lugar.nombre),
        ) ?? lugar.nombre
      const x = grupo.servicios.get(nombre) ?? { permisos: [], fotos: [] }
      grupo.servicios.set(nombre, x)
      x.fotos.push(lugar)
    }
  }
  return [...negocios]
    .sort(([, a], [, b]) => (a.desde < b.desde ? -1 : a.desde > b.desde ? 1 : 0))
    .map(([negocio, g]) => ({
      negocio,
      nombre: g.nombre,
      desde: g.desde,
      permisos: [...g.servicios.values()].reduce((n, x) => n + x.permisos.length, 0),
      servicios: [...g.servicios]
        .map(([nombre, x]) => ({
          nombre,
          lugar: x.permisos.find((p) => p.lugar)?.lugar ?? null,
          ...x,
        }))
        .sort(
          (a, b) =>
            Number(a.nombre === SIN_SERVICIO) - Number(b.nombre === SIN_SERVICIO) ||
            a.nombre.localeCompare(b.nombre, 'es', { numeric: true }),
        ),
    }))
}
