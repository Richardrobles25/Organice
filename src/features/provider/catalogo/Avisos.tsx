import { useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { salir } from '@/shared/lib/movimiento'
import { haceCuanto } from './borrador'
import a from './Asistente.module.css'
import e from './EditarServicio.module.css'

/** Aviso fijo abajo de la ventana: se ve en cualquier parte de la página y no empuja nada. */
export function AvisoFijo({ children }: { children: ReactNode }) {
  // Fuera de la página: su animación de entrada movería lo que va fijo.
  return createPortal(<div className={e.avisoFijo}>{children}</div>, document.body)
}

/** RF-062 · Se recuperó del navegador lo que llevaba sin guardar. */
export function Recuperado({ cuando, alDescartar }: { cuando: number; alDescartar: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  return (
    <div ref={caja} className={a.recuperado} role="status">
      <span>
        Recuperamos lo que llevabas sin guardar ({haceCuanto(cuando)}). Se guarda solo mientras
        escribes.
      </span>
      <button type="button" onClick={() => void salir(caja.current).then(alDescartar)}>
        Descartar
      </button>
    </div>
  )
}
