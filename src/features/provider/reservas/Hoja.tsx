import { useEffect, useId, type ReactNode } from 'react'
import s from './ReservasProveedor.module.css'

// Hoja que sube desde abajo (celular): oscurece la pantalla, se cierra tocando afuera o con Esc.
export function Hoja({
  abierta,
  titulo,
  subtitulo,
  onCerrar,
  children,
}: {
  abierta: boolean
  titulo: string
  subtitulo?: string
  onCerrar: () => void
  children: ReactNode
}) {
  const id = useId()
  useEffect(() => {
    if (!abierta) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', tecla)
    // Con la hoja abierta, el fondo no se desplaza.
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [abierta, onCerrar])
  if (!abierta) return null
  return (
    <div className={s.velo} onClick={onCerrar}>
      <div
        className={s.hoja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        onClick={(e) => e.stopPropagation()}
      >
        <span className={s.asa} aria-hidden="true" />
        <div className={s.hojaTitulo}>
          <h2 id={id}>{titulo}</h2>
          {subtitulo && <p className={s.atenuado}>{subtitulo}</p>}
        </div>
        {children}
      </div>
    </div>
  )
}
