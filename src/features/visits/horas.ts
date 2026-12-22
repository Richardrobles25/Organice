import { duracion } from './textos'

const reloj = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** De 7:00 a 23:00, cada media hora. */
export const HORAS = Array.from({ length: 33 }, (_, i) => {
  const h = reloj(7 * 60 + i * 30)
  return { value: h, label: h }
})

export const MINUTOS = [30, 45, 60, 90].map((m) => ({ value: m, label: duracion(m) }))

/** `hora` más unos minutos, sin pasar de las 23:00. */
export function sumar(hora: string, minutos: number) {
  const [h, m] = hora.split(':').map(Number)
  return reloj(Math.min(h! * 60 + m! + minutos, 23 * 60))
}

/** Un horario nuevo: después del último que haya, de dos horas. */
export function siguienteRango(antes: { fin: string } | undefined) {
  const inicio = antes ? antes.fin : '10:00'
  const fin = HORAS.find((x) => x.value > inicio && x.value >= sumar(inicio, 120))?.value ?? '23:00'
  return { inicio, fin }
}

/** `10:00 a 12:00 y 16:00 a 18:00` */
export const textoRangos = (rangos: { inicio: string; fin: string }[]) =>
  rangos
    .map((r) => `${r.inicio} a ${r.fin}`)
    .join(', ')
    .replace(/, ([^,]*)$/, ' y $1')
