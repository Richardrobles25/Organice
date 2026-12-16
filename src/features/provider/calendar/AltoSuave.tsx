import { useLayoutEffect, useRef, type ReactNode } from 'react'
import s from './calendario.module.css'

/**
 * Cuando su contenido cambia de tamaño, el alto se acomoda poco a poco y lo de abajo no brinca.
 */
export function AltoSuave({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null)
  const anterior = useRef<number>(undefined)

  useLayoutEffect(() => {
    const c = caja.current
    const alto = (c?.firstElementChild as HTMLElement | null)?.offsetHeight
    if (!c || alto === undefined || alto === anterior.current) return
    // Si venía a media animación, sigue desde donde va.
    const desde = c.getAnimations?.().length ? c.offsetHeight : anterior.current
    anterior.current = alto
    if (desde === undefined || !c.animate) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    c.getAnimations().forEach((a) => a.cancel())
    c.animate(
      [
        { height: `${desde}px`, overflow: 'clip' },
        { height: `${alto}px`, overflow: 'clip' },
      ],
      { duration: 320, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
    )
  })

  return (
    <div ref={caja} className={s.alto}>
      <div>{children}</div>
    </div>
  )
}
