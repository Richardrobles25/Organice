// Bloque B1 · RF-062 y RF-063: el servicio mientras se edita (asistente y página de edición). Se
// guarda completo cada vez, porque `guardar_servicio` reemplaza todos sus datos y tarifas.
import { aHora, aMinutos } from '@/shared/lib/reloj'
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
  /** Regla P05 · Días antes del evento en que vence el saldo (1 a 30), como texto del campo. */
  saldoDias: string
  /** RF-126 · Se renta varios días seguidos; lo demás, como texto de los campos. */
  variosDias: boolean
  diasMax: string
  /** Vacío = sin descuento. */
  descuentoDias: string
  descuentoDesde: string
  horaDesde: string
  horaHasta: string
  /** Minutos libres después de cada evento, como texto ('0', '30', '60', '120', '180'). */
  entreEventos: string
  /** Cada cuántos minutos se ofrece una hora de inicio. */
  cadaCuanto: string
  /** Cuántos eventos acepta al día; 0 = sin límite. */
  maximoAlDia: number
  lugar: string
  direccion: Direccion
  paquetes: Paquete[]
  /** RF-063 · Cargos extra; `null` si no se pudieron leer (no se muestran ni se guardan). */
  extras: ExtraEnEdicion[] | null
  respuestas: Record<string, boolean>
}

/** Dirección del lugar (México): el interior es opcional; el CP lleva 5 números. */
export type Direccion = {
  calle: string
  numero: string
  interior: string
  colonia: string
  cp: string
  municipio: string
  estado: string
}

export const DIRECCION_VACIA: Direccion = {
  calle: '',
  numero: '',
  interior: '',
  colonia: '',
  cp: '',
  municipio: '',
  estado: '',
}

/** Qué le falta a la dirección; null si está completa. */
export function faltaEnDireccion(d: Direccion): string | null {
  const vacios = (
    [
      ['calle', 'la calle'],
      ['numero', 'el número'],
      ['colonia', 'la colonia'],
      ['cp', 'el código postal'],
      ['municipio', 'el municipio'],
      ['estado', 'el estado'],
    ] as const
  ).filter(([k]) => !d[k].trim())
  if (vacios.length) return `Falta ${vacios.map(([, t]) => t).join(', ')}.`
  if (!/^\d{5}$/.test(d.cp)) return 'El código postal lleva 5 números.'
  return null
}

/** Igual que `private.texto_direccion` en la base: es la llave de los permisos por lugar. */
export const textoDireccion = (d: Direccion) =>
  `${d.calle.trim()} ${d.numero.trim()}${d.interior.trim() ? `, int. ${d.interior.trim()}` : ''}, Col. ${d.colonia.trim()}, C.P. ${d.cp}, ${d.municipio.trim()}, ${d.estado.trim()}`

/** Un paquete con otro servicio del negocio: descuento como texto del campo. */
export type Paquete = { servicio: string; descuento: string }

/** Un cargo extra mientras se escribe: precio y máximo, como texto de los campos. */
export type ExtraEnEdicion = {
  clave: string
  id?: string
  nombre: string
  precio: string
  maximo: string
}

export const nuevoExtra = (parcial: Partial<ExtraEnEdicion> = {}): ExtraEnEdicion => ({
  clave: crypto.randomUUID(),
  nombre: '',
  precio: '',
  maximo: '1',
  ...parcial,
})

export const EXTRAS_MAX = 20

/** Qué le falta a un cargo extra para guardarse; null si está completo. */
export function faltaEnExtra(x: ExtraEnEdicion, todos: ExtraEnEdicion[] = []): string | null {
  const nombre = x.nombre.trim().toLowerCase()
  if (nombre.length < 2) return 'Ponle un nombre (por ejemplo, "Hora extra").'
  if (todos.some((y) => y.clave !== x.clave && y.nombre.trim().toLowerCase() === nombre))
    return 'Ya hay otro con ese nombre.'
  if (!(Number(x.precio) > 0 && Number(x.precio) <= 1_000_000)) return 'Escribe su precio.'
  if (!entre(x.maximo, 1, 50)) return 'El máximo va de 1 a 50.'
  return null
}

export const nuevaExcepcion = (parcial: Partial<Omit<Excepcion, 'clave'>> = {}): Excepcion => ({
  clave: crypto.randomUUID(),
  nombre: '',
  desde: '',
  hasta: '',
  cadaAnio: false,
  dias: 'todos',
  monto: '',
  ...parcial,
})

/**
 * Las opciones de "Días" que tienen sentido para las fechas elegidas: sin fechas o con 7 días o
 * más, todas; si el rango es más corto, solo las que caen completas dentro de él (del lunes 14 al
 * miércoles 16 no llega al jueves ni al fin de semana). "Cualquier día" siempre está.
 */
export function diasDisponibles(desde: string, hasta: string) {
  if (!desde) return DIAS
  const fin = hasta || desde
  const largo = Math.round((Date.parse(fin) - Date.parse(desde)) / 864e5) + 1
  if (largo >= 7) return DIAS
  const hay = new Set(
    Array.from(
      { length: Math.max(1, largo) },
      (_, i) => (new Date(`${desde}T12:00:00Z`).getUTCDay() + i) % 7,
    ),
  )
  return DIAS.filter((d) => !d.dias || d.dias.every((n) => hay.has(n)))
}

/** Si las nuevas fechas ya no dejan los días elegidos, vuelve a "Cualquier día". */
export const ajustarDias = (x: Excepcion): Excepcion =>
  diasDisponibles(x.desde, x.hasta).some((d) => d.id === x.dias) ? x : { ...x, dias: 'todos' }

export const aTarifa = (x: Excepcion, unidad: Unidad): Tarifa => ({
  temporada: x.nombre.trim() || null,
  desde: x.desde || null,
  hasta: x.hasta || x.desde || null,
  cadaAnio: !!x.desde && x.cadaAnio,
  // Solo días que caen dentro de las fechas (si no, la excepción podría no aplicar nunca).
  dias: (diasDisponibles(x.desde, x.hasta).find((d) => d.id === x.dias) ?? DIAS[0]).dias,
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

/** Por cuánto se multiplica el precio para saber lo de un evento: las horas, si cobra por hora. */
export const vecesPorEvento = (s: Pick<ServicioEnEdicion, 'unidad' | 'duracion'>) =>
  s.unidad === 'hora' && Number(s.duracion) > 0 ? Number(s.duracion) : 1

/**
 * Qué falta en las tarifas; null si se pueden guardar. El precio normal se pide para seguir o
 * publicar; las excepciones, siempre (una a medias se guardaría como un segundo precio normal).
 */
export function faltaEnTarifas(s: ServicioEnEdicion, conNormal = true): string | null {
  if (conNormal && !(Number(s.normal) > 0)) return 'Escribe el precio normal.'
  // Antes se guardaba como 3 días sin avisar.
  if (!saldoValido(s.saldoDias)) return 'El saldo se paga de 1 a 30 días antes del evento.'
  const horas = faltaPorHoras(s)
  if (horas) return horas
  const dias = s.unidad === 'hora' ? {} : erroresVariosDias(s)
  if (dias.max) return 'Rentar varios días: escribe hasta cuántos días, de 2 a 30.'
  if (dias.descuento) return 'Rentar varios días: el descuento va de 1 % a 50 %.'
  if (dias.desde)
    return `Rentar varios días: escribe desde cuántos días das el descuento, de 2 a ${s.diasMax}.`
  for (const p of s.unidad === 'hora' ? [] : s.paquetes) {
    const n = Number(p.descuento)
    if (!(n >= 1 && n <= 30)) return 'El descuento de cada paquete va de 1 % a 30 %.'
  }
  for (const [i, x] of (s.extras ?? []).entries()) {
    const falta = faltaEnExtra(x, s.extras ?? [])
    if (falta) return `${x.nombre.trim() || `Cargo extra ${i + 1}`}: ${falta}`
  }
  for (const [i, x] of s.excepciones.entries()) {
    const falta = faltaEnExcepcion(x)
    if (falta) return `${x.nombre.trim() || `Excepción ${i + 1}`}: ${falta}`
  }
  return null
}

/** Qué le falta a una excepción para guardarse; null si está completa. */
export function faltaEnExcepcion(x: Excepcion): string | null {
  if (!x.nombre.trim()) return 'Ponle un nombre (por ejemplo, "Semana Santa").'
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
    saldoDias: '3',
    ...UN_SOLO_DIA,
    ...HORAS_INICIALES,
    lugar: '',
    direccion: DIRECCION_VACIA,
    paquetes: [],
    extras: [],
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
    saldoDias: String(s.saldoDias ?? 3),
    ...(s.variosDias.max > 1
      ? {
          variosDias: true,
          diasMax: String(s.variosDias.max),
          descuentoDias: String(s.variosDias.descuento ?? ''),
          descuentoDesde: String(s.variosDias.desde ?? ''),
        }
      : UN_SOLO_DIA),
    ...(s.porHoras
      ? {
          horaDesde: s.porHoras.desde,
          horaHasta: s.porHoras.hasta,
          entreEventos: String(s.porHoras.entre),
          maximoAlDia: s.porHoras.maximoAlDia ?? 0,
          cadaCuanto: String(s.porHoras.cada),
        }
      : HORAS_INICIALES),
    lugar: s.lugar,
    direccion: s.direccion ?? DIRECCION_VACIA,
    paquetes: s.paquetes.map((p) => ({ servicio: p.servicio, descuento: String(p.descuento) })),
    extras:
      s.extras?.map((x) =>
        nuevoExtra({
          clave: x.id,
          id: x.id,
          nombre: x.nombre,
          precio: String(x.precio),
          maximo: String(x.maximo),
        }),
      ) ?? null,
    respuestas: s.respuestas,
  }
}

/**
 * Las horas van junto a "Cobras" (paso 5) y cambian de sentido según cómo cobra: por evento o por
 * persona son las que incluye; por hora, el mínimo que se renta; por día no se piden.
 * Se guardan en `services.duration_hours`.
 */
const CAMPO_HORAS: Record<Unidad, string | null> = {
  fijo: 'Horas que incluye',
  persona: 'Horas que incluye',
  hora: 'Horas que rentas',
  dia: null,
}

/** Un salón por evento no pide horas aparte: las dan sus horarios (RF-067). */
export const campoHoras = (s: Pick<ServicioEnEdicion, 'categoria' | 'tipo' | 'unidad'>) =>
  s.categoria === 'salones' && s.tipo === 'principal' && s.unidad === 'fijo'
    ? null
    : CAMPO_HORAS[s.unidad]

/** Cómo se lee la duración en la vista del cliente y en la revisión ("12 horas"). */
export function textoHoras(
  s: Pick<ServicioEnEdicion, 'duracion' | 'unidad' | 'categoria' | 'tipo'>,
): string | null {
  if (!s.duracion || !campoHoras(s)) return null
  return `${s.duracion} ${s.duracion === '1' ? 'hora' : 'horas'}`
}

/** RF-126 · Como empieza todo servicio: se renta un solo día. */
export const UN_SOLO_DIA = {
  variosDias: false,
  diasMax: '',
  descuentoDias: '',
  descuentoDesde: '',
}

/** RF-067 · Con qué horas empieza un servicio que cobra por hora, hasta que el proveedor las cambie. */
export const HORAS_INICIALES = {
  horaDesde: '10:00',
  horaHasta: '18:00',
  entreEventos: '60',
  cadaCuanto: '30',
  maximoAlDia: 0,
}

/** Cada cuántos minutos se ofrece una hora: los que quiera el proveedor, de 5 a 720 (12 horas). */
export const cadaValido = (minutos: string) =>
  /^\d+$/.test(minutos) && Number(minutos) >= 5 && Number(minutos) <= 720

/** Las horas de inicio que verá el cliente, para enseñárselas al proveedor mientras las elige. */
export function horasQueVe(
  s: Pick<ServicioEnEdicion, 'horaDesde' | 'horaHasta' | 'cadaCuanto'>,
): string[] {
  const cada = Number(s.cadaCuanto)
  const lista: string[] = []
  if (!cadaValido(s.cadaCuanto)) return lista
  for (let m = aMinutos(s.horaDesde); m <= aMinutos(s.horaHasta); m += cada) lista.push(aHora(m))
  return lista
}

/** Qué falta para apartar por horas; null si está bien (o no aplica). */
export function faltaPorHoras(
  s: Pick<ServicioEnEdicion, 'unidad' | 'duracion' | 'horaDesde' | 'horaHasta' | 'cadaCuanto'>,
): string | null {
  if (s.unidad !== 'hora') return null
  if (!(Number(s.duracion) > 0)) return 'Por horas: escribe cuántas horas rentas.'
  if (s.horaHasta < s.horaDesde)
    return 'Por horas: la última hora de inicio va después de la primera.'
  if (!cadaValido(s.cadaCuanto))
    return 'Por horas: elige cada cuánto ofreces una hora de inicio, de 5 minutos a 12 horas.'
  return null
}

const entre = (texto: string, min: number, max: number) =>
  /^\d+$/.test(texto) && Number(texto) >= min && Number(texto) <= max

/** Qué falta para rentar varios días (por campo); vacío si está bien. */
export function erroresVariosDias(
  s: Pick<ServicioEnEdicion, 'variosDias' | 'diasMax' | 'descuentoDias' | 'descuentoDesde'>,
): { max?: string; descuento?: string; desde?: string } {
  if (!s.variosDias) return {}
  if (!entre(s.diasMax, 2, 30)) return { max: 'De 2 a 30 días' }
  if (!s.descuentoDias && !s.descuentoDesde) return {}
  if (!entre(s.descuentoDias, 1, 50)) return { descuento: 'De 1 a 50 %' }
  if (!entre(s.descuentoDesde, 2, Number(s.diasMax))) return { desde: `De 2 a ${s.diasMax} días` }
  return {}
}

/** El saldo vence entre 1 y 30 días antes del evento (regla P05). */
export const saldoValido = (dias: string) =>
  /^\d+$/.test(dias) && Number(dias) >= 1 && Number(dias) <= 30

/** Para `guardar_servicio`: solo las tarifas con precio. */
export function aDatos(s: ServicioEnEdicion, publicar: boolean): DatosServicio {
  return {
    nombre: s.nombre.trim(),
    descripcion: s.descripcion,
    categoria: s.categoria,
    tipo: s.tipo,
    capacidadMax: s.capacidad ? Number(s.capacidad) : null,
    duracionHoras: s.duracion && campoHoras(s) ? Number(s.duracion) : null,
    incluye: s.incluye,
    anticipoPct: Math.round(Number(s.pct)),
    exigeAnticipo: s.exige,
    saldoDias: saldoValido(s.saldoDias) ? Number(s.saldoDias) : 3,
    porHoras:
      s.unidad === 'hora' && !faltaPorHoras(s)
        ? {
            desde: s.horaDesde,
            hasta: s.horaHasta,
            entre: Number(s.entreEventos),
            maximoAlDia: s.maximoAlDia || null,
            cada: Number(s.cadaCuanto),
          }
        : null,
    // Por horas se aparta un solo día.
    variosDias:
      s.variosDias && s.unidad !== 'hora' && !Object.keys(erroresVariosDias(s)).length
        ? {
            max: Number(s.diasMax),
            descuento: s.descuentoDias ? Number(s.descuentoDias) : null,
            desde: s.descuentoDias ? Number(s.descuentoDesde) : null,
          }
        : { max: 1, descuento: null, desde: null },
    tarifas: tarifasDe(s).filter((t) => t.monto > 0),
    respuestas: s.respuestas,
    // Con la dirección completa, el lugar sale de ella; si no, se conserva el que había.
    ...(faltaEnDireccion(s.direccion) ? { lugar: s.lugar } : { direccion: s.direccion }),
    // Un paquete se aparta en un horario fijo: por hora no hay paquetes.
    paquetes:
      s.unidad === 'hora'
        ? []
        : s.paquetes.map((p) => ({ servicio: p.servicio, descuento: Number(p.descuento) })),
    ...(s.extras
      ? {
          extras: s.extras.map((x) => ({
            ...(x.id ? { id: x.id } : {}),
            nombre: x.nombre.trim(),
            precio: Number(x.precio),
            maximo: Number(x.maximo),
          })),
        }
      : {}),
    publicar,
  }
}

/** Sugerencias de "¿Qué incluye?" por categoría (se pueden quitar y agregar otras). */
/**
 * Sugerencias de "¿Qué incluye?" por categoría. Se muestran de 5 en 5 y, al agregar una, entra la
 * siguiente; si se acaban, siguen las generales. Nunca queda vacío.
 */
export const INCLUYE_SUGERIDO: Record<string, string[]> = {
  salones: [
    'Mesas y sillas',
    'Mantelería',
    'Pista de baile',
    'Estacionamiento',
    'Aire acondicionado',
    'Sonido ambiental',
    'Iluminación',
    'Baños',
    'Área de niños',
    'Cocina de servicio',
    'Planta de luz',
    'Coordinador del evento',
    'Seguridad',
    'Limpieza',
    'Jardín',
    'Acceso para personas con discapacidad',
  ],
  catering: [
    'Meseros',
    'Loza y cubiertos',
    'Montaje',
    'Refrescos',
    'Agua fresca',
    'Café',
    'Pan y tortillas',
    'Postre',
    'Menú infantil',
    'Opción vegetariana',
    'Cristalería',
    'Hielo',
    'Capitán de meseros',
    'Degustación previa',
  ],
  espectaculos: [
    'Equipo de sonido',
    'Luces',
    'Microfonía',
    'Pista iluminada',
    'Pantalla',
    'Máquina de humo',
    'Animador',
    'Playlist a tu gusto',
    'Horas extra',
    'Traslado',
    'Ensayo previo',
  ],
  mobiliario: [
    'Entrega e instalación',
    'Recolección',
    'Mantelería',
    'Cubremanteles',
    'Fundas para sillas',
    'Mesas redondas',
    'Mesas tablón',
    'Sillas Tiffany',
    'Carpa',
    'Lounge',
    'Calentadores',
    'Periqueras',
  ],
  decoracion: [
    'Montaje',
    'Desmontaje',
    'Centros de mesa',
    'Arco de globos',
    'Flores naturales',
    'Telas',
    'Backdrop',
    'Letras gigantes',
    'Iluminación decorativa',
    'Mesa de dulces',
    'Señalética',
  ],
  fotografia: [
    'Fotos editadas',
    'Galería en línea',
    'Video resumen',
    'Sesión previa',
    'Álbum impreso',
    'Dron',
    'Segundo fotógrafo',
    'Cabina de fotos',
    'Fotos impresas al momento',
    'Entrega en USB',
  ],
  pasteleria: [
    'Entrega',
    'Base para pastel',
    'Velas',
    'Degustación',
    'Diseño personalizado',
    'Figura de azúcar',
    'Cupcakes',
    'Mesa de postres',
    'Opción sin azúcar',
    'Montaje del pastel',
  ],
}

const INCLUYE_GENERAL = [
  'Montaje',
  'Desmontaje',
  'Traslado',
  'Coordinador',
  'Limpieza',
  'Horas extra',
  'Factura',
  'Atención por WhatsApp',
]

/** Las 5 sugerencias que tocan: las de su categoría que no estén ya, y luego las generales. */
export function sugerenciasIncluye(categoria: string, incluye: string[], cuantas = 5): string[] {
  const ya = new Set(incluye.map((x) => x.toLowerCase()))
  return [...new Set([...(INCLUYE_SUGERIDO[categoria] ?? []), ...INCLUYE_GENERAL])]
    .filter((x) => !ya.has(x.toLowerCase()))
    .slice(0, cuantas)
}

export const nombreCategoria = (slug: string) =>
  CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug

export const MIN_FOTOS = 3
/** Hasta 20 fotos por servicio (RF-060); la base también lo revisa. */
export const MAX_FOTOS = 20
