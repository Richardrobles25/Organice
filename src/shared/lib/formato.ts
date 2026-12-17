// Cimiento 1.8 · Localización es-MX: fechas, horas, dinero y números como se leen en México.
// Toda la app formatea con estas funciones, nunca con toLocaleString suelto, para que se vea igual
// en cualquier navegador.
//
// Zona horaria: las horas de un evento se muestran en la zona del LUGAR donde ocurre
// (`providers.time_zone`), no en la de quien mira la app. Una boda a las 20:00 en Cancún se ve
// "20:00" desde Tepic, y una fiesta a las 18:00 en Tepic se ve "18:00" desde Cancún.
// Pasa siempre `{ timeZone: proveedor.timeZone }` al mostrar horas de un servicio o reserva.

/** Idioma de la interfaz. */
export const LOCALE = 'es-MX'
/** Zona de Tepic, Nayarit (UTC−7, sin horario de verano). Se usa si no se indica otra. */
export const DEFAULT_TIME_ZONE = 'America/Mazatlan'
/** Moneda de todos los precios. */
export const CURRENCY = 'MXN'

/** Zonas horarias de México que acepta `providers.time_zone` (las mismas que revisa la base). */
export const MEXICO_TIME_ZONES = [
  { id: 'America/Tijuana', label: 'Baja California' },
  { id: 'America/Hermosillo', label: 'Sonora' },
  { id: 'America/Mazatlan', label: 'Pacífico: Nayarit (Tepic), Sinaloa, Baja California Sur' },
  { id: 'America/Bahia_Banderas', label: 'Bahía de Banderas, Nayarit' },
  { id: 'America/Chihuahua', label: 'Chihuahua' },
  { id: 'America/Ciudad_Juarez', label: 'Ciudad Juárez' },
  { id: 'America/Ojinaga', label: 'Ojinaga' },
  { id: 'America/Mexico_City', label: 'Centro del país' },
  { id: 'America/Monterrey', label: 'Nuevo León, Coahuila y Tamaulipas' },
  { id: 'America/Matamoros', label: 'Matamoros' },
  { id: 'America/Merida', label: 'Yucatán y Campeche' },
  { id: 'America/Cancun', label: 'Quintana Roo' },
] as const

export type MexicoTimeZone = (typeof MEXICO_TIME_ZONES)[number]['id']

export function isMexicoTimeZone(valor: string): valor is MexicoTimeZone {
  return MEXICO_TIME_ZONES.some((zona) => zona.id === valor)
}

/** En qué zona mostrar las horas. Si no se indica, la de Tepic. */
export type OpcionesZona = { timeZone?: string }

/**
 * Una fecha puede llegar como:
 * - `Date` o texto con hora (`timestamptz` de la base, p. ej. `2027-02-14T01:00:00Z`): es un instante;
 *   se muestra en la zona indicada (la del proveedor).
 * - texto `AAAA-MM-DD` (columnas `date`, p. ej. `events.date`): es un día del calendario; se muestra
 *   tal cual, sin moverlo por ninguna zona horaria.
 */
export type FechaEntrada = Date | string

const DIA_CALENDARIO = /^(\d{4})-(\d{2})-(\d{2})$/

function aInstante(valor: FechaEntrada, zona: string): { date: Date; timeZone: string } {
  if (typeof valor === 'string') {
    const dia = DIA_CALENDARIO.exec(valor)
    if (dia) {
      // Mediodía UTC y formateo en UTC: el día no cambia en ninguna zona horaria.
      const [, y, m, d] = dia
      const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 12))
      if (date.getUTCDate() !== Number(d)) throw new RangeError(`Fecha inválida: ${valor}`)
      return { date, timeZone: 'UTC' }
    }
  }
  const date = valor instanceof Date ? valor : new Date(valor)
  if (Number.isNaN(date.getTime())) throw new RangeError(`Fecha inválida: ${String(valor)}`)
  return { date, timeZone: zona }
}

function formatear(
  valor: FechaEntrada,
  opciones: Intl.DateTimeFormatOptions,
  { timeZone = DEFAULT_TIME_ZONE }: OpcionesZona,
): string {
  const instante = aInstante(valor, timeZone)
  // Intl lanza RangeError si la zona no existe.
  return new Intl.DateTimeFormat(LOCALE, { ...opciones, timeZone: instante.timeZone }).format(
    instante.date,
  )
}

/** `14/02/2027` */
export function formatDate(valor: FechaEntrada, zona: OpcionesZona = {}): string {
  return formatear(valor, { day: '2-digit', month: '2-digit', year: 'numeric' }, zona)
}

/** El día que cae `n` días después (`AAAA-MM-DD`). */
export function addDays(dia: string, n: number): string {
  const [y, m, d] = dia.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10)
}

/** RF-126 · `14/02/2027`, o `14/02/2027 a 16/02/2027` si se rentan varios días seguidos. */
export function formatDays(dia: string, dias = 1): string {
  return dias > 1 ? `${formatDate(dia)} a ${formatDate(addDays(dia, dias - 1))}` : formatDate(dia)
}

/** `domingo 14 de febrero de 2027` (sin coma después del día de la semana). */
export function formatDateLong(valor: FechaEntrada, zona: OpcionesZona = {}): string {
  return formatear(
    valor,
    { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
    zona,
  ).replace(',', '')
}

/** `14 de febrero`, para tarjetas y listas donde el año se sobreentiende. */
export function formatDayMonth(valor: FechaEntrada, zona: OpcionesZona = {}): string {
  return formatear(valor, { day: 'numeric', month: 'long' }, zona)
}

/** `enero 2027`, para decir cuándo fue un evento sin dar el día exacto (testimonios). */
export function formatMonthYear(valor: FechaEntrada, zona: OpcionesZona = {}): string {
  return formatear(valor, { month: 'long', year: 'numeric' }, zona).replace(' de ', ' ')
}

/** `18:00`, en formato de 24 horas y en la zona indicada. */
export function formatTime(valor: Date | string, zona: OpcionesZona = {}): string {
  return formatear(valor, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, zona)
}

/** `14/02/2027 18:00` */
export function formatDateTime(valor: Date | string, zona: OpcionesZona = {}): string {
  return `${formatDate(valor, zona)} ${formatTime(valor, zona)}`
}

/**
 * El día de hoy (`AAAA-MM-DD`) en una zona. Sirve para saber qué fechas ya pasaron en el lugar del
 * evento: a las 23:30 en Tepic, en Cancún ya es el día siguiente.
 */
export function todayIn(zona: OpcionesZona = {}, ahora: Date = new Date()): string {
  // en-CA escribe las fechas como AAAA-MM-DD, el mismo formato de la base.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: zona.timeZone ?? DEFAULT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(ahora)
}

/**
 * Convierte lo que escribe la persona (`14/02/2027`, también `1/2/2027`) al formato de la base
 * (`2027-02-14`). Devuelve `null` si no es una fecha real, por ejemplo `31/02/2027`.
 */
export function parseDate(texto: string): string | null {
  const partes = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(texto)
  if (!partes) return null
  const [, d, m, y] = partes.map(Number)
  const fecha = new Date(Date.UTC(y, m - 1, d))
  if (fecha.getUTCFullYear() !== y || fecha.getUTCMonth() !== m - 1 || fecha.getUTCDate() !== d) {
    return null
  }
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** Las columnas `numeric` de la base pueden llegar como número o como texto. */
export type MontoEntrada = number | string

function aNumero(valor: MontoEntrada): number {
  const n = typeof valor === 'number' ? valor : Number(valor)
  if (!Number.isFinite(n)) throw new RangeError(`Monto inválido: ${String(valor)}`)
  return n
}

/**
 * Pesos mexicanos: `$12,500.00`. Con `{ cents: false }`, `$12,500` (redondeado), como en las
 * tarjetas de proveedor ("Desde $18,000").
 */
export function formatMoney(
  valor: MontoEntrada,
  { cents = true }: { cents?: boolean } = {},
): string {
  return new Intl.NumberFormat(LOCALE, {
    style: 'currency',
    currency: CURRENCY,
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(aNumero(valor))
}

/** `1,250` invitados, `4.8` estrellas: números con separador de miles de México. */
export function formatNumber(valor: MontoEntrada, decimales = 0): string {
  return new Intl.NumberFormat(LOCALE, {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(aNumero(valor))
}
