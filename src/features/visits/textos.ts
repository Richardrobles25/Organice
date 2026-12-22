import { formatDateLong } from '@/shared/lib/formato'

/** `sábado 13 de febrero de 2027` */
export const diaDe = (inicio: string) => formatDateLong(inicio.slice(0, 10))
/** `10:00` */
export const horaDe = (inicio: string) => inicio.slice(11, 16)
/** `sábado 13 de febrero de 2027 a las 10:00` */
export const cuando = (inicio: string) => `${diaDe(inicio)} a las ${horaDe(inicio)}`
/** `sáb 13` para los botones de día. */
export function diaCorto(dia: string) {
  const [y, m, d] = dia.split('-').map(Number)
  const fecha = new Date(Date.UTC(y!, m! - 1, d!))
  const semana = fecha.toLocaleDateString('es-MX', { weekday: 'short', timeZone: 'UTC' })
  const mes = fecha.toLocaleDateString('es-MX', { month: 'short', timeZone: 'UTC' })
  return { semana: semana.replace('.', ''), numero: d!, mes: mes.replace('.', '') }
}
export const duracion = (minutos: number) =>
  minutos === 60 ? '1 hora' : minutos === 90 ? '1 hora y media' : `${minutos} minutos`
