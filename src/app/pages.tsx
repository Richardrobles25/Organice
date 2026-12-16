import { lazy, Suspense } from 'react'
import { Link, useLocation } from 'react-router'
import { Pestanas } from '@/features/search'
import { AppHeader } from '@/shared/components'

// Páginas generales que todavía no pertenecen a ningún bloque.

const Showcase = lazy(() => import('@/shared/showcase/Showcase'))

/** Sistema de diseño (cimiento 1.7). */
export function Sistema() {
  return (
    <Suspense fallback={null}>
      <Showcase />
    </Suspense>
  )
}

export function NoEncontrada() {
  const { pathname } = useLocation()
  // "Mensajes" ya está en el menú aunque su pantalla llega con el bloque B4: la barra la marca.
  const links = [{ label: 'Mensajes', href: '/mensajes', active: pathname === '/mensajes' }]
  return (
    <div className="con-barra">
      <AppHeader links={links} />
      <main className="inicio">
        <h1 className="titulo-seccion">No encontramos esta página</h1>
        <p>Puede que el enlace esté mal escrito o que la página ya no exista.</p>
        <Link to="/">Ir al inicio</Link>
      </main>
      <Pestanas activa={pathname === '/mensajes' ? '/mensajes' : undefined} />
    </div>
  )
}
