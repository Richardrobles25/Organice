import type { ReactNode } from 'react'
import { Paginacion } from '../team/Paginacion'
import type { Paginas } from '../team/paginas'
import s from './Permisos.module.css'

// Bloque B1 · RF-085 · Un negocio en la cola de la izquierda (Permisos y Solicitudes): su nombre, un
// dato, y al abrirlo, sus documentos.

/** "1 a 15 de 100" con flechas, fijo arriba de la cola. Con una sola página no sale. */
export function PaginasDeCola<T>({ paginas }: { paginas: Paginas<T> }) {
  if (paginas.paginas < 2) return null
  return (
    <div className={s.paginas}>
      <Paginacion paginas={paginas} nombre="negocios" />
    </div>
  )
}

export function NegocioEnCola({
  nombre,
  detalle,
  abierto,
  alAlternar,
  children,
}: {
  nombre: string
  detalle: ReactNode
  abierto: boolean
  alAlternar: () => void
  children: ReactNode
}) {
  return (
    <section aria-label={nombre}>
      <button type="button" className={s.negocio} aria-expanded={abierto} onClick={alAlternar}>
        <span>
          <strong>{nombre}</strong>
          <small>{detalle}</small>
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="m6 9 6 6 6-6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {abierto && <div className={s.servicios}>{children}</div>}
    </section>
  )
}
