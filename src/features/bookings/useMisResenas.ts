import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerMisResenas, type MiResena } from '@/features/reviews'

/** Lo que el cliente ha calificado, por reserva. Si falla, las reservas se ven sin ello. */
export function useMisResenas() {
  const { client, session } = useAuth()
  const cuenta = session?.user.id
  const [mias, setMias] = useState<Map<string, MiResena>>(new Map())
  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    leerMisResenas(client).then(
      (l) => vigente && setMias(new Map(l.map((x) => [x.reserva, x]))),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, cuenta])
  return mias
}

export const faltaCalificar = (m?: MiResena) => Boolean(m?.puede && !m.resena)
