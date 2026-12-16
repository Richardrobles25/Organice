import { useEffect } from 'react'
import { useNavigate } from 'react-router'

/** Cada tanto conviene una carga completa: es cuando el navegador busca la versión nueva de la app. */
const RECARGAR_CADA_MS = 60 * 60 * 1000
const abierta = Date.now()

/**
 * A dónde lleva un enlace `<a>` dentro de la app, o `null` si lo debe abrir el navegador: otra
 * página web, archivos, pestaña nueva, una parte de la misma página (#) o clic con teclas.
 */
export function destinoInterno(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0) return null
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null
  const a = (e.target as Element | null)?.closest?.('a')
  const href = a?.getAttribute('href')
  if (!a || !href || href.startsWith('#') || a.hasAttribute('download')) return null
  if (a.target && a.target !== '_self') return null
  const url = new URL(a.href, window.location.href)
  if (url.origin !== window.location.origin) return null
  if (/\.[a-z0-9]+$/i.test(url.pathname)) return null
  return url.pathname + url.search + url.hash
}

/** Los enlaces `<a href="/…">` cambian de pantalla sin volver a cargar toda la página. */
export function useEnlacesInternos() {
  const navigate = useNavigate()
  useEffect(() => {
    const alTocar = (e: MouseEvent) => {
      const destino = destinoInterno(e)
      if (destino === null || Date.now() - abierta > RECARGAR_CADA_MS) return
      e.preventDefault()
      const { pathname, search, hash } = window.location
      if (destino === pathname + search + hash) window.scrollTo({ top: 0, behavior: 'smooth' })
      else void navigate(destino)
    }
    document.addEventListener('click', alTocar)
    return () => document.removeEventListener('click', alTocar)
  }, [navigate])
}
