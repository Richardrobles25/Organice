// Bloque B1 · RF-060 · Secciones de las fotos de un servicio. Las usan el proveedor, al acomodarlas,
// y la ficha que ve el cliente.

/** Secciones sugeridas por categoría, en el orden en que se muestran. */
export const SECCIONES: Record<string, string[]> = {
  salones: [
    'Salón',
    'Pista de baile',
    'Jardín',
    'Fachada',
    'Cocina',
    'Baños',
    'Estacionamiento',
    'Área de niños',
  ],
  catering: ['Platillos', 'Montaje', 'Bebidas', 'Postres', 'Equipo'],
  espectaculos: ['En el escenario', 'Equipo e iluminación', 'Eventos anteriores'],
  mobiliario: ['Mesas', 'Sillas', 'Mantelería', 'Carpas', 'Montaje'],
  decoracion: ['Bodas', 'XV años', 'Bautizos', 'Cumpleaños', 'Detalles'],
  fotografia: ['Bodas', 'XV años', 'Bautizos', 'Cumpleaños', 'Equipo'],
  pasteleria: ['Pasteles', 'Mesa de postres', 'Cupcakes', 'Detalles'],
}

/** Nombre del grupo de las fotos sin sección. */
export const MAS_FOTOS = 'Más fotos'

export type Grupo<T> = { seccion: string | null; fotos: T[] }

/**
 * Agrupa las fotos: primero las secciones sugeridas, luego las que escribió el proveedor y al final
 * las que no tienen. Dentro de cada una se respeta el orden en que llegan.
 */
export function porSeccion<T extends { seccion?: string | null }>(
  fotos: T[],
  categoria: string,
): Grupo<T>[] {
  const sugeridas = SECCIONES[categoria] ?? []
  const nombres = [...new Set(fotos.map((f) => f.seccion || null))]
  const lugar = (n: string | null) =>
    n === null ? 1000 : sugeridas.includes(n) ? sugeridas.indexOf(n) : 100 + nombres.indexOf(n)
  return nombres
    .sort((a, b) => lugar(a) - lugar(b))
    .map((seccion) => ({ seccion, fotos: fotos.filter((f) => (f.seccion || null) === seccion) }))
}
