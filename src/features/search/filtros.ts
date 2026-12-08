// RF-016 y RF-017 · Filtros y orden de los resultados. Viajan en la dirección de la página, junto a
// la búsqueda, y se aplican en el navegador sobre lo que ya devolvió `search_providers`.
import type { Resultado } from './api'

export const ORDENES = [
  { valor: 'relevancia', nombre: 'Relevancia' },
  { valor: 'precio_asc', nombre: 'Precio: menor a mayor' },
  { valor: 'precio_desc', nombre: 'Precio: mayor a menor' },
  { valor: 'calificacion', nombre: 'Mejor calificados' },
  { valor: 'reservados', nombre: 'Más reservados' },
  { valor: 'cercanos', nombre: 'Más cercanos' },
] as const

export type Orden = (typeof ORDENES)[number]['valor']

export const CALIFICACIONES = [4, 3] as const
export const CAPACIDADES = [50, 100, 150, 200, 300] as const

export type Filtros = {
  precioMin: number | null
  precioMax: number | null
  zonas: string[]
  /** Calificación mínima (4 = "4 estrellas o más"). */
  calificacion: number | null
  /** Capacidad mínima del lugar. */
  capacidad: number | null
  incluye: string[]
  orden: Orden
}

export type Posicion = { lat: number; lng: number }

export const SIN_FILTROS: Filtros = {
  precioMin: null,
  precioMax: null,
  zonas: [],
  calificacion: null,
  capacidad: null,
  incluye: [],
  orden: 'relevancia',
}

const CLAVES = [
  'precio_min',
  'precio_max',
  'zona',
  'calificacion',
  'capacidad',
  'incluye',
  'orden',
] as const

function entero(texto: string | null, minimo = 0): number | null {
  if (!texto) return null
  const n = Number(texto)
  return Number.isInteger(n) && n >= minimo && n <= 100_000_000 ? n : null
}

/** Lee los filtros de la dirección; lo que no sea válido se ignora. */
export function leerFiltros(parametros: URLSearchParams): Filtros {
  const calificacion = entero(parametros.get('calificacion'))
  const capacidad = entero(parametros.get('capacidad'), 1)
  const orden = parametros.get('orden')
  return {
    precioMin: entero(parametros.get('precio_min')),
    precioMax: entero(parametros.get('precio_max')),
    zonas: parametros.getAll('zona').filter(Boolean),
    calificacion: CALIFICACIONES.some((c) => c === calificacion) ? calificacion : null,
    capacidad,
    incluye: parametros.getAll('incluye').filter(Boolean),
    orden: ORDENES.find((o) => o.valor === orden)?.valor ?? 'relevancia',
  }
}

/** Devuelve los parámetros de la dirección con estos filtros, sin tocar los de la búsqueda. */
export function conFiltros(parametros: URLSearchParams, filtros: Filtros): URLSearchParams {
  const p = new URLSearchParams(parametros)
  for (const clave of CLAVES) p.delete(clave)
  if (filtros.precioMin !== null) p.set('precio_min', String(filtros.precioMin))
  if (filtros.precioMax !== null) p.set('precio_max', String(filtros.precioMax))
  for (const zona of filtros.zonas) p.append('zona', zona)
  if (filtros.calificacion !== null) p.set('calificacion', String(filtros.calificacion))
  if (filtros.capacidad !== null) p.set('capacidad', String(filtros.capacidad))
  for (const cosa of filtros.incluye) p.append('incluye', cosa)
  if (filtros.orden !== 'relevancia') p.set('orden', filtros.orden)
  return p
}

/** Cuántos filtros hay puestos (el orden no cuenta). */
export function cuantosFiltros(f: Filtros): number {
  return (
    Number(f.precioMin !== null || f.precioMax !== null) +
    Number(f.zonas.length > 0) +
    Number(f.calificacion !== null) +
    Number(f.capacidad !== null) +
    Number(f.incluye.length > 0)
  )
}

const numero = (valor: number | string | null) => (valor === null ? null : Number(valor))

/** Kilómetros en línea recta entre dos puntos. */
export function distanciaKm(a: Posicion, b: Posicion): number {
  const rad = (grados: number) => (grados * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLng = rad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

/** Compara dejando al final a quien no tiene el dato. */
function porDato<T>(dato: (p: T) => number | null, sentido: 1 | -1) {
  return (a: T, b: T) => {
    const x = dato(a)
    const y = dato(b)
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return (x - y) * sentido
  }
}

/**
 * Filtra y ordena. Todos los filtros se combinan; dentro de "zona" basta una, y en "incluye" deben
 * estar todas. "Relevancia" deja el orden en que llegaron (mejor calificados primero).
 */
export function aplicarFiltros(
  proveedores: Resultado[],
  f: Filtros,
  posicion?: Posicion | null,
): Resultado[] {
  const lista = proveedores.filter((p) => {
    const precio = numero(p.price_from)
    if (f.precioMin !== null && (precio === null || precio < f.precioMin)) return false
    if (f.precioMax !== null && (precio === null || precio > f.precioMax)) return false
    if (f.zonas.length && !(p.colonia && f.zonas.includes(p.colonia))) return false
    const estrellas = numero(p.rating_avg)
    if (f.calificacion !== null && (estrellas === null || estrellas < f.calificacion)) return false
    // Sin capacidad máxima anotada es que no tiene límite.
    if (f.capacidad !== null && p.capacity_max !== null && p.capacity_max < f.capacidad)
      return false
    const incluye = p.included_items ?? []
    return f.incluye.every((cosa) => incluye.includes(cosa))
  })

  switch (f.orden) {
    case 'precio_asc':
      return lista.sort(porDato((p) => numero(p.price_from), 1))
    case 'precio_desc':
      return lista.sort(porDato((p) => numero(p.price_from), -1))
    case 'calificacion':
      return lista.sort(porDato((p) => numero(p.rating_avg), -1))
    case 'reservados':
      return lista.sort(porDato((p) => p.bookings_count ?? 0, -1))
    case 'cercanos':
      if (!posicion) return lista
      return lista.sort(
        porDato(
          (p) =>
            p.lat == null || p.lng == null
              ? null
              : distanciaKm(posicion, { lat: p.lat, lng: p.lng }),
          1,
        ),
      )
    default:
      return lista
  }
}

/** Lo que se puede elegir en cada filtro, según lo que hay libre ese día. */
export function opcionesDe(proveedores: Resultado[]) {
  const precios = proveedores.flatMap((p) => (p.price_from === null ? [] : [Number(p.price_from)]))
  const ordenadas = (valores: string[]) =>
    [...new Set(valores)].sort((a, b) => a.localeCompare(b, 'es'))
  const menor = precios.length ? Math.min(...precios) : 0
  const mayor = precios.length ? Math.max(...precios) : 0
  // Pasos redondos: de $500 en precios por evento, de $10 en precios por persona.
  const paso = mayor >= 5000 ? 500 : mayor >= 500 ? 50 : 10
  return {
    precio: {
      minimo: Math.floor(menor / paso) * paso,
      maximo: Math.ceil(mayor / paso) * paso,
      paso,
    },
    zonas: ordenadas(proveedores.flatMap((p) => (p.colonia ? [p.colonia] : []))),
    incluye: ordenadas(proveedores.flatMap((p) => p.included_items ?? [])),
    hayCapacidad: proveedores.some((p) => p.capacity_max !== null),
  }
}
