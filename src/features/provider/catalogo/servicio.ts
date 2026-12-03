// Bloque B1 · RF-062 y RF-063: el servicio mientras se edita (asistente y página de edición). Se
// guarda completo cada vez, porque `guardar_servicio` reemplaza todos sus datos y tarifas.
import { CATEGORIAS } from '../registro/negocio'
import type { DatosServicio, Servicio } from './api'
import {
  DIAS,
  diasDe,
  TEMPORADAS,
  temporadaDe,
  type Tarifa,
  type TipoServicio,
  type Unidad,
} from './catalogo'

export type FilaTarifa = { clave: string; temporada: string; dias: string; monto: string }

export type ServicioEnEdicion = {
  categoria: string
  nombre: string
  tipo: TipoServicio
  capacidad: string
  duracion: string
  descripcion: string
  incluye: string[]
  unidad: Unidad
  filas: FilaTarifa[]
  /** Porcentaje del anticipo como texto (lo que se escribe en el campo). */
  pct: string
  exige: boolean
  lugar: string
  respuestas: Record<string, boolean>
}

let filas = 0
export const nuevaFila = (temporada = 'todo', dias = 'todos', monto = ''): FilaTarifa => ({
  clave: `fila-${++filas}`,
  temporada,
  dias,
  monto,
})

export const aTarifa = (f: FilaTarifa, unidad: Unidad): Tarifa => {
  const t = TEMPORADAS.find((x) => x.id === f.temporada) ?? TEMPORADAS[0]
  const d = DIAS.find((x) => x.id === f.dias) ?? DIAS[0]
  return { temporada: t.nombre, meses: t.meses, dias: d.dias, unidad, monto: Number(f.monto) || 0 }
}

export const tarifasDe = (s: ServicioEnEdicion) => s.filas.map((f) => aTarifa(f, s.unidad))

/** Un servicio nuevo de esa categoría, con el anticipo del negocio. */
export function servicioNuevo(
  categoria: string,
  anticipo: { pct: number; exige: boolean },
): ServicioEnEdicion {
  return {
    categoria,
    nombre: '',
    tipo: 'principal',
    capacidad: '',
    duracion: '',
    descripcion: '',
    incluye: [],
    unidad: 'fijo',
    filas: [nuevaFila()],
    pct: String(anticipo.pct),
    exige: anticipo.exige,
    lugar: '',
    respuestas: {},
  }
}

/** Lo que viene de la base, listo para editarse. */
export function desdeServicio(s: Servicio): ServicioEnEdicion {
  return {
    categoria: s.categoria,
    nombre: s.nombre,
    tipo: s.tipo,
    capacidad: s.capacidadMax ? String(s.capacidadMax) : '',
    duracion: s.duracionHoras ? String(s.duracionHoras) : '',
    descripcion: s.descripcion,
    incluye: s.incluye,
    unidad: s.tarifas[0]?.unidad ?? 'fijo',
    filas: s.tarifas.length
      ? s.tarifas.map((t) => nuevaFila(temporadaDe(t).id, diasDe(t).id, String(t.monto)))
      : [nuevaFila()],
    pct: String(s.anticipoPctEfectivo),
    exige: s.exigeAnticipoEfectivo,
    lugar: s.lugar,
    respuestas: s.respuestas,
  }
}

/**
 * Las horas van junto a "Cobras" (paso 5) y cambian de sentido según cómo cobra: por evento o por
 * persona son las que incluye; por hora, el mínimo que se renta; por día no se piden.
 * Se guardan en `services.duration_hours`.
 */
export const CAMPO_HORAS: Record<Unidad, string | null> = {
  fijo: 'Horas que incluye',
  persona: 'Horas que incluye',
  hora: 'Mínimo de horas',
  dia: null,
}

/** Cómo se lee la duración en la vista del cliente y en la revisión ("12 horas", "mínimo 4 horas"). */
export function textoHoras(s: Pick<ServicioEnEdicion, 'duracion' | 'unidad'>): string | null {
  if (!s.duracion || !CAMPO_HORAS[s.unidad]) return null
  const horas = `${s.duracion} ${s.duracion === '1' ? 'hora' : 'horas'}`
  return s.unidad === 'hora' ? `mínimo ${horas}` : horas
}

/** Para `guardar_servicio`: solo las tarifas con precio. */
export function aDatos(s: ServicioEnEdicion, publicar: boolean): DatosServicio {
  return {
    nombre: s.nombre.trim(),
    descripcion: s.descripcion,
    categoria: s.categoria,
    tipo: s.tipo,
    capacidadMax: s.capacidad ? Number(s.capacidad) : null,
    duracionHoras: s.duracion && s.unidad !== 'dia' ? Number(s.duracion) : null,
    incluye: s.incluye,
    anticipoPct: Math.round(Number(s.pct)),
    exigeAnticipo: s.exige,
    tarifas: tarifasDe(s).filter((t) => t.monto > 0),
    respuestas: s.respuestas,
    lugar: s.lugar,
    publicar,
  }
}

/** Sugerencias de "¿Qué incluye?" por categoría (se pueden quitar y agregar otras). */
export const INCLUYE_SUGERIDO: Record<string, string[]> = {
  salones: [
    'Mesas y sillas',
    'Mantelería',
    'Pista de baile',
    'Estacionamiento',
    'Aire acondicionado',
  ],
  catering: ['Meseros', 'Loza y cubiertos', 'Montaje', 'Refrescos'],
  espectaculos: ['Equipo de sonido', 'Luces', 'Microfonía'],
  mobiliario: ['Entrega e instalación', 'Recolección', 'Mantelería'],
  decoracion: ['Montaje', 'Desmontaje', 'Centros de mesa'],
  fotografia: ['Fotos editadas', 'Galería en línea', 'Video resumen'],
  pasteleria: ['Entrega', 'Base para pastel', 'Velas'],
}

export const nombreCategoria = (slug: string) =>
  CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug

export const MIN_FOTOS = 3
/** Plan gratis: hasta 5 fotos por servicio (RF-060). */
export const MAX_FOTOS = 5
