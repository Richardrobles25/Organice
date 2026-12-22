import { useEffect, useRef, useState } from 'react'
import { Link, useNavigationType, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { aFicha, Encabezado, leerBusqueda, PieDePagina } from '@/features/search'
import { Alert, Icon, ProviderCard } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { FichaPage } from '../FichaPage'
import { AccionesTitulo } from '../Maqueta'
import ficha from '../ficha.module.css'
import {
  alcanceDe,
  cargarPerfil,
  datosDe,
  libreDe,
  type Perfil,
  portadaDe,
  precioDe,
  resumenDe,
  type ServicioPerfil,
  textoDeDueno,
  totalResenas,
  unidadDe,
} from './api'
import { aPerfil } from './enlace'
import { Logo } from './Logo'
import { ElegirDia, UnaResena } from './Partes'
import { PerfilCelularNegocio } from './PerfilCelularNegocio'
import s from './perfil.module.css'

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
        {!actual ? (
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
          <Escritorio {...vista} />
        )}
      </main>
      <PieDePagina />
    </div>
  )
}

function Escritorio({ perfil, fecha, onFecha, cargando, aServicio, enlace }: VistaPerfil) {
  const portada = portadaDe(perfil)
  const alcance = alcanceDe(perfil)
  const [todas, setTodas] = useState(false)
  const resenas = todas ? perfil.resenas : perfil.resenas.slice(0, 4)
  const hayTexto = Boolean(perfil.descripcion || perfil.historia || alcance)

  return (
    <>
      <nav className={ficha.ruta} aria-label="Ruta">
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{perfil.nombre}</span>
      </nav>
      <div className={s.portada} data-vacia={!portada || undefined}>
        {portada && <img src={portada} alt="" />}
      </div>
      <header className={`${ficha.titulo} ${s.cabecera}`}>
        <Logo className={s.logo} nombre={perfil.nombre} url={perfil.logo?.url} />
        <div>
          <h1>{perfil.nombre}</h1>
          <p>{resumenDe(perfil)}</p>
          <p>
            {perfil.calificacion !== null && (
              <span className={ficha.dato}>
                <Icon name="star" size={14} />
                <span className="solo-lectores">Calificación</span>
                {Number(perfil.calificacion).toFixed(1)}
                {perfil.total_resenas > 0 && ` · ${totalResenas(perfil.total_resenas)}`}
              </span>
            )}
            {datosDe(perfil).map((d) => (
              <span key={d}>{d}</span>
            ))}
          </p>
        </div>
        <AccionesTitulo
          negocio={{ id: perfil.id, name: perfil.nombre, photo: portada ?? undefined }}
          titulo={perfil.nombre}
          enlace={enlace}
        />
      </header>

      {perfil.mio && (
        <p className={s.tuyo}>
          {textoDeDueno(perfil)} <Link to="/proveedor/negocio">Editar mi perfil</Link>
        </p>
      )}

      <section className={s.seccion} aria-labelledby="titulo-servicios" aria-busy={cargando}>
        <div className={s.arriba}>
          <h2 id="titulo-servicios">Servicios</h2>
          <FechaPerfil fecha={fecha} onFecha={onFecha} />
        </div>
        {perfil.servicios.length ? (
          <ul className={s.servicios}>
            {perfil.servicios.map((x) => {
              const libre = libreDe(x)
              return (
                <li key={x.id}>
                  <ProviderCard
                    name={x.nombre}
                    detail={[x.categoria_nombre, x.capacidad && `Hasta ${x.capacidad} invitados`]
                      .filter(Boolean)
                      .join(' · ')}
                    href={aServicio(x)}
                    price={precioDe(x)}
                    unit={unidadDe(x)}
                    photo={x.foto ?? undefined}
                    status={libre ? { label: libre, muted: !x.libre } : undefined}
                  />
                </li>
              )
            })}
          </ul>
        ) : (
          <p className={s.apoyo}>Todavía no hay servicios publicados.</p>
        )}
      </section>

      <div className={s.columnas} data-una={!hayTexto || undefined}>
        {hayTexto && (
          <section className={ficha.caja}>
            <h2>Sobre {perfil.nombre}</h2>
            {perfil.descripcion && <p className={s.parrafo}>{perfil.descripcion}</p>}
            {perfil.historia && (
              <>
                <h3 className={s.subtitulo}>Su historia</h3>
                <p className={s.parrafo}>{perfil.historia}</p>
              </>
            )}
            {alcance && <p>{alcance}</p>}
          </section>
        )}
        <section className={ficha.caja}>
          <h2>Reseñas</h2>
          <p>Solo opinan clientes que apartaron por ORGANICE.</p>
          {perfil.resenas.length ? (
            <ul className={s.resenas}>
              {resenas.map((r) => (
                <UnaResena key={r.id} r={r} negocio={perfil.nombre} />
              ))}
            </ul>
          ) : (
            <p>Todavía no hay reseñas.</p>
          )}
          {perfil.resenas.length > resenas.length && (
            <button type="button" className={ficha.enlace} onClick={() => setTodas(true)}>
              Ver más reseñas
            </button>
          )}
        </section>
      </div>
    </>
  )
}

/** "Para el 15/01/2027 · Cambiar fecha", con el calendario debajo. */
function FechaPerfil({ fecha, onFecha }: { fecha: string; onFecha: (f: string) => void }) {
  const [abierto, setAbierto] = useState(false)
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!abierto) return
    const fuera = (e: PointerEvent) =>
      !caja.current?.contains(e.target as Node) && setAbierto(false)
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false)
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', escape)
    }
  }, [abierto])
  return (
    <div className={s.fecha} ref={caja}>
      <span>{fecha ? `Para el ${formatDate(fecha)}` : '¿Ya tienes fecha?'}</span>
      <button
        type="button"
        className={ficha.enlace}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        {fecha ? 'Cambiar fecha' : 'Ver qué está libre'}
      </button>
      {fecha && (
        <button type="button" className={ficha.enlace} onClick={() => onFecha('')}>
          Quitar
        </button>
      )}
      {abierto && (
        <div className={s.calendario} role="dialog" aria-label="Elegir fecha">
          <ElegirDia
            fecha={fecha}
            onFecha={(dia) => {
              onFecha(dia)
              setAbierto(false)
            }}
          />
        </div>
      )}
    </div>
  )
}
