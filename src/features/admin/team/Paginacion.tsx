import type { ReactNode } from 'react'
import type { Paginas } from './paginas'
import s from './Paginacion.module.css'

// Pieza 1.11 · Barra de una lista del panel: su título o filtros a la izquierda y, a la derecha,
// "1 a 10 de 34" con flechas para ir a la página anterior o siguiente.

export function Paginacion<T>({
  paginas: p,
  nombre,
  children,
}: {
  paginas: Paginas<T>
  /** Qué se lista, para lectores de pantalla ("negocios", "registros"…). */
  nombre: string
  children?: ReactNode
}) {
  return (
    <div className={s.barra}>
      <div className={s.izquierda}>{children}</div>
      {p.total > 0 && (
        <nav className={s.paginas} aria-label={`Páginas de ${nombre}`}>
          <span aria-live="polite">
            {p.desde} a {p.hasta} de {p.total}
          </span>
          <button
            type="button"
            aria-label="Página anterior"
            disabled={p.pagina === 0}
            onClick={() => p.irA(p.pagina - 1)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="m15 18-6-6 6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
          <button
            type="button"
            aria-label="Página siguiente"
            disabled={p.pagina >= p.paginas - 1}
            onClick={() => p.irA(p.pagina + 1)}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="m9 18 6-6-6-6"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </nav>
      )}
    </div>
  )
}
