import type { DayStatus } from '@/shared/components'
import type { TurnoDia } from './api'

/** RF-021 · Color de cada día a partir de sus turnos. */
export function estadoPorDia(turnos: TurnoDia[]): Record<string, DayStatus> {
  const porDia = new Map<string, TurnoDia['state'][]>()
  for (const t of turnos) porDia.set(t.day, [...(porDia.get(t.day) ?? []), t.state])
  const dias: Record<string, DayStatus> = {}
  for (const [dia, estados] of porDia) {
    const libres = estados.filter((e) => e === 'libre').length
    dias[dia] =
      libres === estados.length
        ? 'available'
        : libres > 0
          ? 'partial'
          : estados.includes('ocupado')
            ? 'busy'
            : estados.includes('sin_abrir')
              ? 'unopened'
              : 'unavailable'
  }
  return dias
}

/** El día está más allá de lo que el proveedor abre. */
export const diaSinAbrir = (turnos: TurnoDia[], dia: string) =>
  turnos.some((t) => t.day === dia && t.state === 'sin_abrir')

/** Aviso cuando hay fechas que el proveedor todavía no abre; `undefined` si no hay ninguna. */
export function avisoSinAbrir(turnos: TurnoDia[]): string | undefined {
  const sinAbrir = turnos.filter((t) => t.state === 'sin_abrir')
  if (!sinAbrir.length) return undefined
  return sinAbrir.length === turnos.filter((t) => t.state !== 'pasado').length
    ? 'Este proveedor todavía no abre estas fechas.'
    : 'Este proveedor todavía no abre algunas de estas fechas.'
}
