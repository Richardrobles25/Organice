// RF-062 · Precio de cada fecha. El proveedor pone un precio normal y excepciones ("Navidad", "Fines de
// semana"); aquí se sabe cuál aplica cada día y por qué cambia, con las mismas reglas de la base
// (`precio_de_fecha`). La base siempre calcula lo que se cobra.
import { formatDate, formatDayMonth, formatMoney } from './formato'

export type Unidad = 'fijo' | 'persona' | 'hora' | 'dia'

export type Tarifa = {
  /** Nombre de la excepción ("Semana Santa", "Fines de semana"); vacío en el precio normal. */
  temporada: string | null
  /** Fechas `AAAA-MM-DD` en que aplica; vacías = cualquier fecha. */
  desde: string | null
  hasta: string | null
  /** Las fechas se repiten cada año (se compara mes y día). */
  cadaAnio: boolean
  /** 0 = domingo … 6 = sábado; vacío = todos los días. */
  dias: number[] | null
  unidad: Unidad
  monto: number
}

/** El precio normal: sin fechas ni días. Las demás tarifas son excepciones. */
export const esNormal = (t: Pick<Tarifa, 'desde' | 'dias'>) => !t.desde && !t.dias?.length

const mesDia = (fecha: string) => fecha.slice(5).replace('-', '')
const diasEntre = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000

/** ¿La tarifa aplica ese día? (igual que `private.tarifa_aplica` en la base) */
export function tarifaAplica(t: Tarifa, fecha: string): boolean {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay()
  if (t.dias?.length && !t.dias.includes(dia)) return false
  if (!t.desde || !t.hasta) return true
  if (!t.cadaAnio) return fecha >= t.desde && fecha <= t.hasta
  const [d, ini, fin] = [mesDia(fecha), mesDia(t.desde), mesDia(t.hasta)]
  return ini <= fin ? d >= ini && d <= fin : d >= ini || d <= fin
}

/**
 * Precio de una fecha (igual que `precio_de_fecha` en la base): gana la tarifa más específica. Una
 * con fechas le gana a una sin fechas, y entre dos con fechas gana el rango más corto; luego, una
 * con días de la semana le gana a una sin días; si aún empatan, la más cara.
 */
export function tarifaDeFecha(tarifas: Tarifa[], fecha: string): Tarifa | undefined {
  const largo = (t: Tarifa) => (t.desde && t.hasta ? diasEntre(t.desde, t.hasta) : Infinity)
  return tarifas
    .filter((t) => t.monto > 0 && tarifaAplica(t, fecha))
    .sort(
      (a, b) =>
        largo(a) - largo(b) ||
        Number(!a.dias?.length) - Number(!b.dias?.length) ||
        b.monto - a.monto,
    )[0]
}

/** Por cuánto se multiplica el precio: los invitados, las horas del turno o uno. */
export function vecesPrecio(
  unidad: Unidad,
  invitados: number,
  turno?: { inicio: string; fin: string },
): number | null {
  if (unidad === 'persona') return invitados
  if (unidad !== 'hora') return 1
  if (!turno) return null
  const minutos = (hora: string) => {
    const [h, m] = hora.split(':').map(Number)
    return h * 60 + m
  }
  const largo = minutos(turno.fin) - minutos(turno.inicio)
  return (largo > 0 ? largo : largo + 24 * 60) / 60
}

// ------------------------------------------------------------ Por qué cambia el precio

/** Uno o varios de los días elegidos con otro precio, por la misma razón. */
export type CambioPrecio = {
  /** "Navidad", "Fines de semana"; `null` si el proveedor no le puso nombre. */
  nombre: string | null
  dias: string[]
  tarifa: Tarifa
  /** El precio normal del servicio; `null` si solo tiene precios por fecha. */
  normal: number | null
}

/** Los días que no cuestan el precio normal, juntos por razón y en orden. */
export function cambiosDePrecio(tarifas: Tarifa[], dias: string[]): CambioPrecio[] {
  const normal = tarifas.find((t) => esNormal(t) && t.monto > 0)?.monto ?? null
  const cambios: CambioPrecio[] = []
  for (const dia of dias) {
    const tarifa = tarifaDeFecha(tarifas, dia)
    if (!tarifa || esNormal(tarifa) || tarifa.monto === normal) continue
    const igual = cambios.find((c) => c.tarifa === tarifa)
    if (igual) igual.dias.push(dia)
    else cambios.push({ nombre: tarifa.temporada?.trim() || null, dias: [dia], tarifa, normal })
  }
  return cambios
}

const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']

/** "de viernes a domingo", "los sábados y domingos", "los lunes". */
function textoDias(dias: number[]) {
  // La semana empieza en lunes: el domingo va al final.
  const orden = [...dias].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
  const plural = (d: number) => (SEMANA[d].endsWith('s') ? SEMANA[d] : `${SEMANA[d]}s`)
  const seguidos = orden.every((d, i) => i === 0 || (d + 6) % 7 === ((orden[i - 1] + 6) % 7) + 1)
  if (orden.length > 2 && seguidos)
    return `de ${SEMANA[orden[0]]} a ${SEMANA[orden[orden.length - 1]]}`
  const nombres = orden.map(plural)
  return `los ${nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres[0]}`
}

/** Cuándo aplica: "el 25 de diciembre", "del 20 al 28…", "de viernes a domingo". */
export function cuandoAplica(t: Tarifa): string {
  const partes: string[] = []
  if (t.dias?.length) partes.push(textoDias(t.dias))
  if (t.desde && t.hasta) {
    const f = t.cadaAnio ? formatDayMonth : formatDate
    // En el mismo mes no se repite: "del 24 al 26 de diciembre".
    const mismoMes = t.cadaAnio && t.desde.slice(0, 7) === t.hasta.slice(0, 7)
    partes.push(
      t.desde === t.hasta
        ? `el ${f(t.desde)}`
        : `del ${mismoMes ? Number(t.desde.slice(8)) : f(t.desde)} al ${f(t.hasta)}`,
    )
  }
  return partes.join(', ')
}

const POR: Record<Unidad, string> = {
  fijo: '',
  persona: ' por persona',
  hora: ' por hora',
  dia: ' por día',
}
/** "$5,000", "$218.50 por persona": con centavos solo si los tiene, para que la cuenta cuadre. */
export const pesosPor = (n: number, unidad: Unidad) =>
  formatMoney(n, { cents: !Number.isInteger(n) }) + POR[unidad]

/** Lo que se le dice al cliente: por qué ese día cuesta distinto y cuánto es lo normal. */
export function explicarCambio(c: CambioPrecio, elegidos: number) {
  const { tarifa, normal, nombre, dias } = c
  const cuales =
    elegidos === 1
      ? 'esta fecha'
      : dias.length === 1
        ? `el ${formatDate(dias[0])}`
        : `${dias.length} de tus días`
  const verbo = dias.length > 1 ? 'tienen' : 'tiene'
  const titulo = nombre
    ? `${cuales[0].toUpperCase()}${cuales.slice(1)} ${verbo} otro precio: ${nombre}`
    : `${cuales[0].toUpperCase()}${cuales.slice(1)} ${verbo} otro precio`
  const texto =
    `El proveedor cobra ${pesosPor(tarifa.monto, tarifa.unidad)} ${cuandoAplica(tarifa)}.` +
    (normal === null ? '' : ` Su precio normal es ${pesosPor(normal, tarifa.unidad)}.`)
  return { titulo, texto }
}

/** "Navidad" o, sin nombre, "Precio de esa fecha": para el renglón de la cuenta. */
export const nombreCambio = (c: CambioPrecio) => c.nombre ?? 'Precio de esa fecha'
