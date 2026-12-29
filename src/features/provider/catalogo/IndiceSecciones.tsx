import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import s from './IndiceSecciones.module.css'

/** Qué secciones hay ahora: las que llevan `data-indice` con su nombre corto, en orden. */
const secciones = (caja: HTMLElement | null) =>
  Array.from(caja?.querySelectorAll<HTMLElement>('[data-indice]') ?? [])

/**
 * Barra que se queda arriba al bajar: enseña las secciones de una página larga, marca en cuál vas y
 * lleva a la que toques. Se arma sola con las que haya en `contenido`.
 */
export function IndiceSecciones({
  contenido,
  label,
}: {
  /** El elemento que tiene las secciones; `null` mientras no está puesto. */
  contenido: HTMLElement | null
  label: string
}) {
  const [nombres, setNombres] = useState<string[]>([])
  const [actual, setActual] = useState('')
  const barra = useRef<HTMLElement>(null)
  const linea = useRef<HTMLSpanElement>(null)
  // Mientras va hacia la sección que se tocó, no se marcan las que pasa.
  const destino = useRef<string>(undefined)
  const llegada = useRef(0)

  const marcar = useCallback(() => {
    const lista = secciones(contenido)
    if (!lista.length || !barra.current) return
    if (destino.current) return
    const raiz = document.documentElement
    const alFinal = window.innerHeight + window.scrollY >= raiz.scrollHeight - 4
    // La que cruza la línea a un tercio de la pantalla; hasta abajo, la última.
    const limite = barra.current.offsetHeight + window.innerHeight * 0.3
    const pasadas = lista.filter((x) => x.getBoundingClientRect().top <= limite)
    const va = alFinal && window.scrollY > 0 ? lista.at(-1)! : (pasadas.at(-1) ?? lista[0])
    setActual(va.dataset.indice!)
  }, [contenido])

  // Las secciones cambian: unas llegan después y otras dependen de cómo cobra.
  useLayoutEffect(() => {
    if (!contenido) return
    const leer = () => {
      const nuevos = secciones(contenido).map((x) => x.dataset.indice!)
      setNombres((antes) => (antes.join('|') === nuevos.join('|') ? antes : nuevos))
      marcar()
    }
    leer()
    const o = new MutationObserver(leer)
    o.observe(contenido, { childList: true, subtree: true })
    return () => o.disconnect()
  }, [contenido, marcar])

  useEffect(() => {
    let cuadro = 0
    const alBajar = () => {
      if (destino.current) {
        // Llegó cuando deja de moverse.
        window.clearTimeout(llegada.current)
        llegada.current = window.setTimeout(() => (destino.current = undefined), 160)
        return
      }
      cancelAnimationFrame(cuadro)
      cuadro = requestAnimationFrame(marcar)
    }
    // Si la persona mueve la página a medio camino, manda ella.
    const soltar = () => (destino.current = undefined)
    window.addEventListener('scroll', alBajar, { passive: true })
    window.addEventListener('resize', alBajar)
    window.addEventListener('wheel', soltar, { passive: true })
    window.addEventListener('touchmove', soltar, { passive: true })
    return () => {
      cancelAnimationFrame(cuadro)
      window.clearTimeout(llegada.current)
      window.removeEventListener('scroll', alBajar)
      window.removeEventListener('resize', alBajar)
      window.removeEventListener('wheel', soltar)
      window.removeEventListener('touchmove', soltar)
    }
  }, [marcar])

  // La línea se desliza a la sección marcada, y en celular la barra la deja a la vista.
  useLayoutEffect(() => {
    const colocar = (suave: boolean) => {
      const b = barra.current
      const boton = b?.querySelector<HTMLElement>('[aria-current]')
      if (!b || !boton || !linea.current) return
      linea.current.style.width = `${boton.offsetWidth}px`
      linea.current.style.transform = `translateX(${boton.offsetLeft}px)`
      b.scrollTo?.({
        left: boton.offsetLeft - (b.clientWidth - boton.offsetWidth) / 2,
        behavior: suave ? 'smooth' : 'auto',
      })
    }
    colocar(!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    const alCambiar = () => colocar(false)
    window.addEventListener('resize', alCambiar)
    return () => window.removeEventListener('resize', alCambiar)
  }, [actual, nombres])

  function ir(nombre: string) {
    const seccion = secciones(contenido).find((x) => x.dataset.indice === nombre)
    if (!seccion || !barra.current) return
    destino.current = nombre
    setActual(nombre)
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({
      top: window.scrollY + seccion.getBoundingClientRect().top - barra.current.offsetHeight - 16,
      behavior: quieto ? 'auto' : 'smooth',
    })
    // Con teclado o lector de pantalla, se sigue desde la sección.
    seccion.tabIndex = -1
    seccion.focus({ preventScroll: true })
    // Por si ya estaba ahí y la página no se mueve.
    window.clearTimeout(llegada.current)
    llegada.current = window.setTimeout(() => (destino.current = undefined), 400)
  }

  return (
    <nav ref={barra} className={s.barra} aria-label={label}>
      {nombres.map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === actual ? 'true' : undefined}
          onClick={() => ir(n)}
        >
          {n}
        </button>
      ))}
      <span ref={linea} className={s.linea} aria-hidden="true" />
    </nav>
  )
}
