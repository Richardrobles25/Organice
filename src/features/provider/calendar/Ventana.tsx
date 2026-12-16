import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import s from './calendario.module.css'

const SALIDA_MS = 200 // igual que --mov-salida

/** Ventana encima del calendario; en celular sube desde abajo. Se cierra con Esc o tocando afuera. */
export function Ventana({
  titulo,
  tocarAfuera = true,
  onCerrar,
  children,
}: {
  titulo: string
  /** Si tocar afuera la cierra. En formularios largos no, para no perder lo escrito. */
  tocarAfuera?: boolean
  onCerrar: () => void
  /** Recibe la función que cierra con su animación. */
  children: (cerrar: () => void) => ReactNode
}) {
  const id = useId()
  const [saliendo, setSaliendo] = useState(false)
  const caja = useRef<HTMLElement>(null)
  const alCerrar = useRef(onCerrar)
  useEffect(() => {
    alCerrar.current = onCerrar
  }, [onCerrar])

  // Mientras está abierta, lo de atrás no se mueve ni recibe el teclado.
  useEffect(() => {
    const atras = document.getElementById('root')
    const foco = document.activeElement as HTMLElement | null
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    atras?.setAttribute('inert', '')
    caja.current?.focus({ preventScroll: true })
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setSaliendo(true)
    window.addEventListener('keydown', tecla)
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
      atras?.removeAttribute('inert')
      foco?.focus?.({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!saliendo) return
    const t = setTimeout(() => alCerrar.current(), SALIDA_MS)
    return () => clearTimeout(t)
  }, [saliendo])

  const cerrar = () => setSaliendo(true)
  return createPortal(
    <div className={s.capa} data-saliendo={saliendo || undefined}>
      <div className={s.velo} onClick={tocarAfuera ? cerrar : undefined} aria-hidden="true" />
      <section
        ref={caja}
        className={s.ventana}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <header>
          <h2 id={id}>{titulo}</h2>
          <button type="button" className={s.redondo} aria-label="Cerrar" onClick={cerrar}>
            ×
          </button>
        </header>
        {children(cerrar)}
      </section>
    </div>,
    document.body,
  )
}
