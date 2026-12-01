import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { AppHeader, BottomNav } from '@/shared/components'
import { libresDeCategoria, resumenCategorias, type Resultado, type ResumenCategoria } from '../api'
import { fechaSugerida, ultimaBusqueda, type Categoria } from '../busqueda'
import {
  ArmadorYSueltos,
  Carrusel,
  CategoriasFila,
  FranjaProveedores,
  PieDePagina,
  Portada,
} from './secciones'
import s from './inicio.module.css'

const ENLACES_SIN_SESION = [
  { label: 'Explorar', href: '/', active: true },
  { label: 'Armar mi fiesta', href: '/armar' },
]
const ENLACES_CON_SESION = [
  ...ENLACES_SIN_SESION,
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

type Carga<T> = { clave: string; datos?: T }

/** Página de inicio (RF-013 y RF-014). Figma: "Inicio · escritorio" e "Inicio · celular". */
export function InicioPage() {
  const { client, session, loading } = useAuth()
  // La fecha que se ve es la última que buscó la persona, o el primer sábado a 2 semanas o más.
  const [busqueda] = useState(ultimaBusqueda)
  const [fecha] = useState(() => busqueda.fecha || fechaSugerida())
  const [categoria, setCategoria] = useState<Categoria>(busqueda.categoria)
  const [resumen, setResumen] = useState<Carga<ResumenCategoria[]>>()
  const [libres, setLibres] = useState<Carga<Resultado[]>>()
  const claveLibres = `${categoria}|${fecha}`

  useEffect(() => {
    let activo = true
    resumenCategorias(client, fecha).then(
      (datos) => activo && setResumen({ clave: fecha, datos }),
      () => activo && setResumen({ clave: fecha }),
    )
    return () => {
      activo = false
    }
  }, [client, fecha])

  useEffect(() => {
    let activo = true
    libresDeCategoria(client, categoria, fecha).then(
      (datos) => activo && setLibres({ clave: claveLibres, datos }),
      () => activo && setLibres({ clave: claveLibres }),
    )
    return () => {
      activo = false
    }
  }, [client, categoria, fecha, claveLibres])

  const actual = libres?.clave === claveLibres ? libres : undefined

  return (
    <div className={s.pagina}>
      <AppHeader
        links={session ? ENLACES_CON_SESION : ENLACES_SIN_SESION}
        guest={!loading && !session}
        account={
          session
            ? {
                name:
                  (session.user.user_metadata as { full_name?: string }).full_name ||
                  session.user.email ||
                  'Mi cuenta',
                onSignOut: () => void client.auth.signOut(),
              }
            : undefined
        }
      />
      <main>
        <Portada />
        <CategoriasFila activa={categoria} resumen={resumen?.datos} onElegir={setCategoria} />
        <Carrusel
          categoria={categoria}
          fecha={fecha}
          busqueda={busqueda}
          proveedores={actual?.datos}
          error={Boolean(actual && !actual.datos)}
        />
        <ArmadorYSueltos resumen={resumen?.datos} />
        <FranjaProveedores />
      </main>
      <PieDePagina />
      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search', active: true },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Perfil', href: '/cuenta', icon: 'user' },
        ]}
      />
    </div>
  )
}
