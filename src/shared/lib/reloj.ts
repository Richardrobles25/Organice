// Horas y duraciones en minutos, para el selector de ruedas (`Reloj`).

/** 615 → "10:15" */
export const aHora = (minutos: number) =>
  `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`

/** "10:15" → 615 */
export const aMinutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5))

/** 90 → "1 hora y 30 minutos" */
export function textoMinutos(minutos: number): string {
  const h = Math.floor(minutos / 60)
  const m = minutos % 60
  const horas = h ? `${h} ${h === 1 ? 'hora' : 'horas'}` : ''
  const resto = m ? `${m} ${m === 1 ? 'minuto' : 'minutos'}` : ''
  return [horas, resto].filter(Boolean).join(' y ') || '0 minutos'
}
