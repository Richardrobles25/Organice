// RF-013 y RF-014 · El inicio siempre enseña lo libre de mañana: lo de hoy se va acabando conforme
// empiezan los turnos y, de noche, ya no quedaría nada que enseñar.
import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { todayIn } from '@/shared/lib/formato'
import { resumenCategorias, type ResumenCategoria } from './api'
import { sumarDias } from './busqueda'

/** Mañana, según la fecha de Tepic. */
export const diaDeInicio = (ahora: Date = new Date()) => sumarDias(todayIn({}, ahora), 1)

type Dia = { fecha: string; resumen?: ResumenCategoria[]; error: boolean }

/** El día que se enseña (`fija`, la fecha que se venía buscando, o mañana) y sus libres por categoría. */
export function useDiaDeInicio(fija = ''): Dia {
  const { client } = useAuth()
  const [manana, setManana] = useState(() => diaDeInicio())
  const [dia, setDia] = useState<Dia>()
  const fecha = fija || manana

  // La app instalada se queda abierta por días: al volver a ella se revisa qué día es mañana.
  useEffect(() => {
    const revisar = () => document.visibilityState === 'visible' && setManana(diaDeInicio())
    document.addEventListener('visibilitychange', revisar)
    return () => document.removeEventListener('visibilitychange', revisar)
  }, [])

  useEffect(() => {
    let activo = true
    resumenCategorias(client, fecha).then(
      (resumen) => activo && setDia({ fecha, resumen, error: false }),
      () => activo && setDia({ fecha, error: true }),
    )
    return () => {
      activo = false
    }
  }, [client, fecha])

  // Mientras llega un día nuevo se conserva el anterior, para que la página no se vacíe.
  return dia ?? { fecha, error: false }
}
