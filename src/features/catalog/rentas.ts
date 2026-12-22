import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { opcionesRenta, type OpcionRenta } from '@/features/bookings/api'
import type { Servicio } from './api'

// RF-126 · Rentar varios días seguidos: lo que cuesta cada opción desde el primer día elegido.

/** "Se puede rentar hasta 5 días seguidos, con 10 % menos desde 3 días." */
export const textoVariosDias = ({ diasMax, descuento }: Servicio) =>
  `Se puede rentar hasta ${diasMax} días seguidos${
    descuento ? `, con ${descuento.pct} % menos desde ${descuento.desde} días` : ''
  }.`

/** Días que hay de una fecha a otra (AAAA-MM-DD); negativo si va antes. */
export const diasEntre = (desde: string, hasta: string) =>
  Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000)

/** Cuántos días seguidos quedan libres desde esa fecha y lo que cuesta cada opción. */
export function useOpcionesRenta(
  servicio: Servicio | undefined,
  fecha: string,
  turno: string | undefined,
  invitados: number,
): { opciones: OpcionRenta[]; fallo: boolean } {
  const { client } = useAuth()
  const [carga, setCarga] = useState<{ base: string; opciones?: OpcionRenta[] }>()
  const id = servicio && servicio.diasMax > 1 && fecha && turno ? servicio.id : undefined
  const base = `${id}|${fecha}|${turno}`

  useEffect(() => {
    if (!id || !turno) return
    let vigente = true
    opcionesRenta(client, id, fecha, turno, invitados).then(
      (opciones) => vigente && setCarga({ base, opciones }),
      () => vigente && setCarga({ base }),
    )
    return () => {
      vigente = false
    }
  }, [client, id, fecha, turno, invitados, base])

  // Al cambiar los invitados se deja lo anterior a la vista mientras llega lo nuevo.
  const actual = id && carga?.base === base ? carga : undefined
  return {
    opciones: actual?.opciones?.filter((o) => o.libre) ?? [],
    fallo: Boolean(actual && !actual.opciones),
  }
}
