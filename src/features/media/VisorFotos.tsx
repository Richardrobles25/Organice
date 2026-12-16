import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fotoChica } from '@/shared/lib/archivos'
import s from './VisorFotos.module.css'

// Visor de fotos en grande (compartido, `media`): fondo oscuro, flechas y teclado (← → Escape),
// contador "3 de 7" y, abajo, las acciones que pase quien lo abre (p. ej. "Hacer principal").

export type FotoVisor = { id: string; url: string; texto?: string }

export function VisorFotos({
  fotos,
  inicio,
  alCerrar,
  acciones,
}: {
  fotos: FotoVisor[]
  inicio: number
  alCerrar: () => void
  /** Botones para la foto que se está viendo. */
  acciones?: (foto: FotoVisor) => ReactNode
}) {
  const [i, setI] = useState(inicio)
  const cerrar = useRef<HTMLButtonElement>(null)
  const total = fotos.length
  const actual = fotos[Math.min(i, total - 1)]

  useEffect(() => {
    cerrar.current?.focus()
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar()
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % total)
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + total) % total)
    }
    document.addEventListener('keydown', alTeclear)
    // La página de atrás no se mueve mientras el visor está abierto.
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = antes
    }
  }, [alCerrar, total])

  if (!actual) return null

  return createPortal(
    <div
      className={s.visor}
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${i + 1} de ${total}`}
      onClick={(e) => e.target === e.currentTarget && alCerrar()}
    >
      <div className={s.arriba}>
        <span>
          {i + 1} de {total}
          {actual.texto && ` · ${actual.texto}`}
        </span>
        <button ref={cerrar} type="button" className={s.cerrar} onClick={alCerrar}>
          Cerrar
        </button>
      </div>
      <div className={s.escenario} onClick={(e) => e.target === e.currentTarget && alCerrar()}>
        {total > 1 && (
          <button
            type="button"
            className={s.flecha}
            aria-label="Foto anterior"
            onClick={() => setI((x) => (x - 1 + total) % total)}
          >
            ‹
          </button>
        )}
        <div className={s.marco} onClick={(e) => e.target === e.currentTarget && alCerrar()}>
          <img key={actual.id} src={actual.url} alt="" className={s.foto} />
        </div>
        {total > 1 && (
          <button
            type="button"
            className={s.flecha}
            data-lado="siguiente"
            aria-label="Foto siguiente"
            onClick={() => setI((x) => (x + 1) % total)}
          >
            ›
          </button>
        )}
      </div>
      {acciones && <div className={s.acciones}>{acciones(actual)}</div>}
      {total > 1 && (
        <div className={s.tiras}>
          {fotos.map((f, j) => (
            <button
              key={f.id}
              type="button"
              aria-label={`Ver foto ${j + 1}`}
              aria-current={j === i || undefined}
              onClick={() => setI(j)}
            >
              <img src={fotoChica(f.url)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
