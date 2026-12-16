import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Categoria } from '@/features/search/busqueda'
import { TablaComparar } from './TablaComparar'
import { leerLista, limpiarLista } from './comparador'
import s from './comparador.module.css'

// RF-025 · Comparar sin salirse de la ficha: una ventana encima (en celular, pantalla completa).
// El negocio que se está viendo va siempre primero.

const SALIDA_MS = 200 // igual que --mov-salida

type Props = {
  negocio: string
  categoria: string
  /** Los mismos de la ficha: si se cambian aquí, también cambian allá. */
  fecha: string
  invitados: number
  onFecha: (fecha: string) => void
  onInvitados: (invitados: number | null) => void
  evento: string | null
  enEvento: boolean
  onCerrar: () => void
}

export function VentanaComparar({
  negocio,
  categoria,
  fecha,
  invitados,
  onFecha,
  onInvitados,
  evento,
  enEvento,
  onCerrar,
}: Props) {
  const [otros, setOtros] = useState(() => leerLista(categoria).filter((x) => x !== negocio))
  const [saliendo, setSaliendo] = useState(false)
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined)

  // Mientras está abierta, la ficha de atrás no se mueve ni recibe el teclado.
  useEffect(() => {
    const atras = document.getElementById('root')
    const foco = document.activeElement as HTMLElement | null
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    atras?.setAttribute('inert', '')
    return () => {
      clearTimeout(reloj.current)
      document.body.style.overflow = antes
      atras?.removeAttribute('inert')
      foco?.focus?.({ preventScroll: true })
    }
  }, [])

  const cerrar = () => {
    if (saliendo) return
    setSaliendo(true)
    reloj.current = setTimeout(onCerrar, SALIDA_MS)
  }

  return createPortal(
    <div className={s.capa} data-saliendo={saliendo || undefined}>
      <div className={s.velo} onClick={cerrar} aria-hidden="true" />
      <section
        className={s.ventana}
        data-grande
        role="dialog"
        aria-modal="true"
        aria-label="Comparar"
      >
        <TablaComparar
          categoria={categoria as Categoria}
          lista={limpiarLista([negocio, ...otros])}
          fecha={fecha}
          invitados={invitados}
          evento={evento}
          enEvento={enEvento}
          viendo={negocio}
          onCerrar={cerrar}
          onCambiar={(c) => {
            if (c.lista) setOtros(c.lista.filter((x) => x !== negocio))
            if (c.fecha !== undefined) onFecha(c.fecha)
            if (c.invitados !== undefined) onInvitados(c.invitados)
          }}
        />
      </section>
    </div>,
    document.body,
  )
}
