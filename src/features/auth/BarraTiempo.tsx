import { useState, type CSSProperties } from 'react'
import f from './formularios.module.css'

type Props = {
  /** Momento (ms desde 1970) en que termina la espera. */
  hasta: number
  /** Duración completa de la espera, para saber qué tan llena empieza la barra. */
  totalMs: number
}

/**
 * Barra que se vacía en tiempo real hasta que termina una espera: bloqueo por intentos (RF-006) y
 * "Reenviar enlace en 0:59". Usa `key={hasta}` para reiniciarla cuando empieza otra espera.
 */
export function BarraTiempo({ hasta, totalMs }: Props) {
  const [restante] = useState(() => Math.max(0, hasta - Date.now()))
  const estilo = {
    '--inicio': Math.min(1, restante / totalMs),
    '--duracion': `${restante}ms`,
  } as CSSProperties
  return (
    <div className={f.barraTiempo} aria-hidden="true">
      <span style={estilo} />
    </div>
  )
}
