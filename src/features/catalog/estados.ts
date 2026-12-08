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
            : 'unavailable'
  }
  return dias
}
