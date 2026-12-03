import { useEffect, useRef } from 'react'

/**
 * Animación al hacer scroll: cada elemento con `data-revelar` dentro del contenedor aparece (sube y
 * se desvanece) cuando entra en la pantalla, una sola vez. Con `style={{ '--i': n }}` se escalona.
 *
 * Seguro por diseño: el contenedor solo esconde los elementos cuando el navegador tiene
 * IntersectionObserver (marca `data-revelando`); sin él, todo se ve normal. "Reducir movimiento"
 * lo resuelve base.css (las transiciones duran 0).
 */
export function useRevelar<T extends HTMLElement>() {
  const raiz = useRef<T>(null)

  useEffect(() => {
    const contenedor = raiz.current
    if (!contenedor || typeof IntersectionObserver === 'undefined') return
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (!entrada.isIntersecting) continue
          ;(entrada.target as HTMLElement).dataset.visible = ''
          observador.unobserve(entrada.target)
        }
      },
      // Se revela un poco antes de llegar al centro, cuando ya asoma un 12 %.
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    )
    contenedor.querySelectorAll('[data-revelar]').forEach((el) => observador.observe(el))
    contenedor.dataset.revelando = ''
    return () => observador.disconnect()
  }, [])

  return raiz
}
