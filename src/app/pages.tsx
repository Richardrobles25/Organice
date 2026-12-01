import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Buscador } from '@/features/search'
import { Button } from '@/shared/components'

// Páginas generales que todavía no pertenecen a ningún bloque.

const Showcase = lazy(() => import('@/shared/showcase/Showcase'))

export function Inicio() {
  return (
    <main className="inicio">
      <img src="/pwa-512x512.png" alt="" width={192} height={192} />
      <h1 className="titulo-grande">ORGANICE</h1>
      <p>Organiza tu fiesta completa en un solo lugar.</p>
      <Buscador />
      <EstadoSesion />
    </main>
  )
}

/** Provisional hasta que exista el encabezado de la app: muestra si hay sesión. */
function EstadoSesion() {
  const { loading, session, client } = useAuth()
  if (loading) return null
  if (!session) {
    return (
      <p className="inicio-acciones">
        <Link to="/iniciar-sesion">Inicia sesión</Link> · <Link to="/registro">Crea tu cuenta</Link>
      </p>
    )
  }
  const nombre = (session.user.user_metadata as { full_name?: string }).full_name
  return (
    <div className="inicio-acciones">
      <p>
        Hola, <strong>{nombre || session.user.email}</strong>
      </p>
      <Button variant="secondary" onClick={() => void client.auth.signOut()}>
        Cerrar sesión
      </Button>
    </div>
  )
}

/** Sistema de diseño (cimiento 1.7). */
export function Sistema() {
  return (
    <Suspense fallback={null}>
      <Showcase />
    </Suspense>
  )
}

export function NoEncontrada() {
  return (
    <main className="inicio">
      <h1 className="titulo-seccion">No encontramos esta página</h1>
      <p>Puede que el enlace esté mal escrito o que la página ya no exista.</p>
      <Link to="/">Ir al inicio</Link>
    </main>
  )
}
