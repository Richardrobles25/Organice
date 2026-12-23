// Lo que se explica antes de apartar, igual en la computadora y en el teléfono.
import { DEVOLUCION, DEVOLUCION_DESPUES } from '@/features/bookings/plazos'
import { formatMoney } from '@/shared/lib/formato'
import type { Servicio } from './api'

export { DEVOLUCION, DEVOLUCION_DESPUES }
export const ANTICIPO_MINIMO = 500
export const SI_CANCELA_PROVEEDOR =
  'Si cancela el proveedor, siempre te devolvemos todo lo que pagaste.'

/** Cómo se aparta y cuándo se paga lo demás (RF-031, RF-032 y regla P05). */
export function textoReserva(s: Servicio) {
  const dias = `${s.saldoDias} ${s.saldoDias === 1 ? 'día' : 'días'}`
  const minimo = formatMoney(ANTICIPO_MINIMO, { cents: false })
  return (
    (s.pideAnticipo
      ? `Apartas con un anticipo del ${s.anticipoPct} % (mínimo ${minimo}).`
      : `Puedes apartar sin pagar y cubrir el anticipo del ${s.anticipoPct} % (mínimo ${minimo}) en las siguientes 24 horas.`) +
    ` El saldo se paga a más tardar ${dias} antes del evento. Si tu fecha está más cerca, pagas el total al apartar.`
  )
}
