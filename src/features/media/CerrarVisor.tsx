import type { RefObject } from 'react'
import s from './VerDocumento.module.css'

/** La X de los visores (fotos y documentos). */
export function CerrarVisor({
  ref,
  alCerrar,
}: {
  ref: RefObject<HTMLButtonElement | null>
  alCerrar: () => void
}) {
  return (
    <button ref={ref} type="button" className={s.cerrar} aria-label="Cerrar" onClick={alCerrar}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6 6 18"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </svg>
    </button>
  )
}
