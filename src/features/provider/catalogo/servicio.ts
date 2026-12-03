// Bloque B1 · RF-062 y RF-063: el servicio mientras se edita (asistente y página de edición). Se
// guarda completo cada vez, porque `guardar_servicio` reemplaza todos sus datos y tarifas.
import { CATEGORIAS } from '../registro/negocio'
import type { DatosServicio, Servicio } from './api'
import { DIAS, diasDe, esNormal, type Tarifa, type TipoServicio, type Unidad } from './catalogo'

/** Una excepción al precio normal: fechas (que pueden repetirse cada año) y/o días de la semana. */
export type Excepcion = {
  clave: string
  nombre: string
  /** `AAAA-MM-DD`; vacías = cualquier fecha (solo cuentan los días). */
  desde: string
  hasta: string
  cadaAnio: boolean
  /** id de DIAS ("todos", "vie-dom"…). */
  dias: string
  monto: string
}

export type ServicioEnEdicion = {
  categoria: string
  nombre: string
  tipo: TipoServicio
  capacidad: string
  duracion: string
  descripcion: string
  incluye: string[]
  unidad: Unidad
  /** Precio normal, para cualquier día (texto del campo). */
  normal: string
  excepciones: Excepcion[]
  /** Porcentaje del anticipo como texto (lo que se escribe en el campo). */
  pct: string
  exige: boolean
  lugar: string
  respuestas: Record<string, boolean>
}

let claves = 0
export const nuevaExcepcion = (parcial: Partial<Omit<Excepcion, 'clave'>> = {}): Excepcion => ({
  clave: `excepcion-${++claves}`,
  nombre: '',
  desde: '',
  hasta: '',
  cadaAnio: false,
  dias: 'todos',
  monto: '',
  ...parcial,
})

export const aTarifa = (x: Excepcion, unidad: Unidad): Tarifa => ({
  temporada: x.nombre.trim() || null,
  desde: x.desde || null,
  hasta: x.hasta || x.desde || null,
  cadaAnio: !!x.desde && x.cadaAnio,
  dias: (DIAS.find((d) => d.id === x.dias) ?? DIAS[0]).dias,
  unidad,
  monto: Number(x.monto) || 0,
})

/** El precio normal primero y luego las excepciones (con monto 0 si aún no tienen precio). */
export const tarifasDe = (s: ServicioEnEdicion): Tarifa[] => [
  {
    temporada: null,
    desde: null,
    hasta: null,
    cadaAnio: false,
    dias: null,
    unidad: s.unidad,
    monto: Number(s.normal) || 0,
  },
  ...s.excepciones.map((x) => aTarifa(x, s.unidad)),
]

/**
 * Qué falta en las tarifas; null si se pueden guardar. El precio normal se pide para seguir o
 * publicar; las excepciones, siempre (una a medias se guardaría como un segundo precio normal).
 */
export function faltaEnTarifas(s: ServicioEnEdicion, conNormal = true): string | null {
  if (conNormal && !(Number(s.normal) > 0)) return 'Escribe el precio normal.'
  for (const [i, x] of s.excepciones.entries()) {
    const falta = faltaEnExcepcion(x)
    if (falta) return `${x.nombre.trim() || `Excepción ${i + 1}`}: ${falta}`
  }
  return null
}

/** Qué le falta a una excepción para guardarse; null si está completa. */
export function faltaEnExcepcion(x: Excepcion): string | null {
  if (!(Number(x.monto) > 0)) return 'Escribe su precio.'
  if (!x.desde && x.dias === 'todos') return 'Elige sus fechas o sus días.'
  if (x.hasta && !x.desde) return 'Pon la fecha de inicio.'
  if (x.desde && x.hasta && x.hasta < x.desde) return 'La fecha final va después de la inicial.'
  if (x.cadaAnio && x.desde && x.hasta && Date.parse(x.hasta) - Date.parse(x.desde) > 365 * 864e5)
    return 'Una fecha que se repite cada año dura menos de un año.'
  return null
}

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
    normal: '',
    excepciones: [],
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
    normal: String(s.tarifas.find((t) => esNormal(t))?.monto ?? ''),
    excepciones: s.tarifas
      .filter((t) => !esNormal(t))
      .map((t) =>
        nuevaExcepcion({
          nombre: t.temporada ?? '',
          desde: t.desde ?? '',
          hasta: t.hasta ?? '',
          cadaAnio: t.cadaAnio,
          dias: diasDe(t).id,
          monto: String(t.monto),
        }),
      ),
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
