import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { addDays, todayIn } from '@/shared/lib/formato'
import { horasLibres, type HorasLibres } from './api'

/** Las horas libres para visitar el lugar, de hoy a 31 días. `null` si no recibe visitas. */
export function useHorasLibres(servicio: string | undefined, visita?: string) {
  const { client } = useAuth()
  const [carga, setCarga] = useState<{
    servicio: string
    libres?: HorasLibres | null
    error?: true
  }>()
  useEffect(() => {
    if (!servicio) return
    let activo = true
    const hoy = todayIn()
    horasLibres(client, servicio, hoy, addDays(hoy, 31), visita).then(
      (libres) => activo && setCarga({ servicio, libres }),
      () => activo && setCarga({ servicio, error: true }),
    )
    return () => {
      activo = false
    }
  }, [client, servicio, visita])
  const actual = carga?.servicio === servicio ? carga : undefined
  return { libres: actual?.libres, error: !!actual?.error }
}
