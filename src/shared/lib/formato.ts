// Cimiento 1.8 · Localización es-MX: fechas, horas, dinero y números como se leen en México.
// Toda la app formatea con estas funciones, nunca con toLocaleString suelto, para que se vea igual
// en cualquier navegador y zona horaria.

/** Idioma de la interfaz. */
export const LOCALE = 'es-MX'
/** Zona horaria de Tepic, Nayarit (UTC−7, sin horario de verano). Las horas de eventos se muestran aquí. */
export const TIME_ZONE = 'America/Mazatlan'
/** Moneda de todos los precios. */
export const CURRENCY = 'MXN'

/**
 * Una fecha puede llegar como:
 * - `Date` o texto con hora (`timestamptz` de la base, p. ej. `2027-02-14T01:00:00Z`): es un instante;
 *   se muestra en la hora de Tepic.
 * - texto `AAAA-MM-DD` (columnas `date`, p. ej. `events.date`): es un día del calendario; se muestra
 *   tal cual, sin moverlo por la zona horaria.
 */
export type FechaEntrada = Date | string

const DIA_CALENDARIO = /^(\d{4})-(\d{2})-(\d{2})$/

function aInstante(valor: FechaEntrada): { date: Date; timeZone: string } {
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
  return { date, timeZone: TIME_ZONE }
}

function formatear(valor: FechaEntrada, opciones: Intl.DateTimeFormatOptions): string {
  const { date, timeZone } = aInstante(valor)
  return new Intl.DateTimeFormat(LOCALE, { timeZone, ...opciones }).format(date)
}

/** `14/02/2027` */
export function formatDate(valor: FechaEntrada): string {
  return formatear(valor, { day: '2-digit', month: '2-digit', year: 'numeric' })
}

/** `domingo 14 de febrero de 2027` (sin coma después del día de la semana). */
export function formatDateLong(valor: FechaEntrada): string {
  return formatear(valor, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).replace(',', '')
}

/** `14 de febrero`, para tarjetas y listas donde el año se sobreentiende. */
export function formatDayMonth(valor: FechaEntrada): string {
  return formatear(valor, { day: 'numeric', month: 'long' })
}

/** `18:00`, en formato de 24 horas y hora de Tepic. */
export function formatTime(valor: Date | string): string {
  return formatear(valor, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}

/** `14/02/2027 18:00` */
export function formatDateTime(valor: Date | string): string {
  return `${formatDate(valor)} ${formatTime(valor)}`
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
