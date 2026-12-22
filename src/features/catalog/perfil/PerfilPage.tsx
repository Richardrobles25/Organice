import { useEffect, useState } from 'react'
import { Link, useNavigationType, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { aFicha, Encabezado, leerBusqueda, PieDePagina } from '@/features/search'
import { Alert } from '@/shared/components'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { FichaPage } from '../FichaPage'
import ficha from '../ficha.module.css'
import { cargarGaleria, cargarPerfil, type Galeria, type Perfil, type ServicioPerfil } from './api'
import { aPerfil } from './enlace'
import { PerfilCelularNegocio } from './PerfilCelularNegocio'
import { PerfilEscritorio } from './PerfilEscritorio'

// RF-127 · Perfil público del negocio: quién es, sus servicios y sus reseñas. Se arma solo con lo
// que el proveedor llena en "Mi negocio". Apartar sigue siendo en la página de cada servicio.

/** `/negocio/:slug` es el perfil; con un servicio o una categoría, la página de ese servicio. */
export function NegocioPublicoPage() {
  const { slug } = useParams()
  const [parametros] = useSearchParams()
  const tipo = useNavigationType()
  const servicio = parametros.get('servicio') ?? parametros.get('categoria')
  // Del servicio al perfil (y al revés) es la misma ruta: hay que empezar desde arriba. Con "atrás" se
  // vuelve a donde se iba.
  const lugar = `${slug}#${servicio ?? ''}`
  useEffect(() => {
    if (tipo !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' })
    // Solo al cambiar de página, no al cambiar la fecha.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lugar])
  return servicio === null ? <PerfilPage /> : <FichaPage />
}

type Carga = { slug: string; clave: string; perfil?: Perfil | null; sinPerfiles?: boolean }

export type VistaPerfil = {
  perfil: Perfil
  fecha: string
  onFecha: (fecha: string) => void
  /** Mientras llega lo de otra fecha se deja lo anterior a la vista. */
  cargando: boolean
  aServicio: (x: ServicioPerfil) => string
  /** El enlace para compartir, sin la fecha de quien lo comparte. */
  enlace: string
}

function PerfilPage() {
  const { slug = '' } = useParams()
  const [parametros, setParametros] = useSearchParams()
  const { client, session, loading } = useAuth()
  const yo = session?.user.id
  const { fecha, invitados } = leerBusqueda(parametros)
  const evento = parametros.get('evento')
  const [carga, setCarga] = useState<Carga>()
  const [galeria, setGaleria] = useState<Galeria & { slug: string }>()
  const celular = useEsCelular()
  const clave = `${slug}#${yo ?? ''}#${fecha}#${invitados ?? ''}`

  useEffect(() => {
    if (loading) return
    let activo = true
    cargarPerfil(client, slug, fecha, invitados).then(
      (perfil) => activo && setCarga({ slug, clave, perfil }),
      (e: { code?: string }) =>
        activo && setCarga({ slug, clave, sinPerfiles: e?.code === 'PGRST202' }),
    )
    return () => {
      activo = false
    }
  }, [client, slug, fecha, invitados, clave, loading])

  // Las fotos y descripciones de sus servicios solo salen en la computadora; no cambian con la fecha.
  useEffect(() => {
    if (loading || celular) return
    let activo = true
    cargarGaleria(client, slug).then((g) => activo && setGaleria({ slug, ...g }))
    return () => {
      activo = false
    }
  }, [client, slug, celular, loading])

  const actual = carga?.slug === slug ? carga : undefined
  // Si la base todavía no tiene los perfiles, se abre la página de sus servicios como antes.
  if (actual?.sinPerfiles) return <FichaPage />
  const perfil = actual?.perfil

  const onFecha = (dia: string) => {
    const p = new URLSearchParams(parametros)
    if (dia) p.set('fecha', dia)
    else p.delete('fecha')
    setParametros(p, { replace: true, preventScrollReset: true })
  }
  const vista = perfil && {
    perfil,
    fecha,
    onFecha,
    cargando: actual.clave !== clave,
    aServicio: (x: ServicioPerfil) =>
      `${aFicha(slug, { categoria: x.categoria, fecha, invitados }, x.id)}${evento ? `&evento=${evento}` : ''}`,
    enlace: `${location.origin}${aPerfil(slug)}`,
  }

  if (vista && celular)
    return (
      <>
        <Encabezado celular={{ oculto: true }} />
        <PerfilCelularNegocio {...vista} />
      </>
    )

  return (
    <div className={ficha.pagina}>
      <Encabezado celular={{ titulo: '' }} />
      <main className={ficha.principal}>
        {!actual || (perfil && galeria?.slug !== slug) ? (
          <p role="status">Cargando…</p>
        ) : perfil === undefined ? (
          <Alert type="error" title="No pudimos cargar este negocio">
            Revisa tu internet y recarga la página.
          </Alert>
        ) : !vista ? (
          <div className={ficha.nada}>
            <h1>Este negocio no está disponible</h1>
            <Link to="/">Ir al inicio</Link>
          </div>
        ) : (
          <PerfilEscritorio key={slug} {...vista} galeria={galeria ?? { fotos: [], textos: {} }} />
        )}
      </main>
      <PieDePagina />
    </div>
  )
}
