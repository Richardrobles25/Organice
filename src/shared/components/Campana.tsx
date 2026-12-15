import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Icon } from './Icon'
import styles from './AppHeader.module.css'

// Campana del encabezado (RF-048). `shared` no conoce de dónde salen las notificaciones: las pone
// `features/notifications` con este contexto, una vez para toda la app, y así todas las pantallas
// con encabezado enseñan el contador y el submenú sin pasarle nada.

export type DatosCampana = {
  sinLeer: number
  /** Contenido del submenú; `cerrar` lo cierra al elegir una. */
  menu: (cerrar: () => void) => ReactNode
  /** Se llama al abrir el submenú, para traer lo más nuevo. */
  alAbrir?: () => void
}

// eslint-disable-next-line react-refresh/only-export-components
export const CampanaContext = createContext<DatosCampana | null>(null)

/** Sin el contexto es un enlace a la página de notificaciones. */
export function Campana({ href, cuantas = 0 }: { href: string; cuantas?: number }) {
  const datos = useContext(CampanaContext)
  const [abierta, setAbierta] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const submenu = useRef<HTMLDivElement>(null)
  const sinLeer = datos?.sinLeer ?? cuantas

  // Igual que el menú de cuenta: se cierra con un clic fuera o con Escape.
  useEffect(() => {
    if (!abierta) return
    const alTocar = (e: PointerEvent) => {
      const donde = e.target as Node
      if (!submenu.current?.contains(donde) && !boton.current?.contains(donde)) setAbierta(false)
    }
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierta(false)
      boton.current?.focus()
    }
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('keydown', alTeclear)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('keydown', alTeclear)
    }
  }, [abierta])

  const etiqueta = sinLeer ? `Notificaciones: ${sinLeer} sin leer` : 'Notificaciones'
  const contenido = (
    <>
      <Icon name="bell" />
      {!!sinLeer && (
        <span className={`${styles.count} ${styles.corner}`} aria-hidden="true">
          {sinLeer > 9 ? '9+' : sinLeer}
        </span>
      )}
    </>
  )

  if (!datos)
    return (
      <a className={styles.round} href={href} aria-label={etiqueta}>
        {contenido}
      </a>
    )

  return (
    <>
      <button
        ref={boton}
        type="button"
        className={`${styles.round} ${styles.campana}`}
        aria-label={etiqueta}
        aria-expanded={abierta}
        onClick={() => {
          if (!abierta) datos.alAbrir?.()
          setAbierta(!abierta)
        }}
      >
        {contenido}
      </button>
      {abierta && (
        <div ref={submenu} className={styles.menuAvisos} role="region" aria-label="Notificaciones">
          {datos.menu(() => setAbierta(false))}
        </div>
      )}
    </>
  )
}
