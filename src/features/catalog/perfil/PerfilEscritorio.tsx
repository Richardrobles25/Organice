import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { VisorFotos } from '@/features/media'
import { Guirnalda } from '@/features/search'
import { Icon } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate } from '@/shared/lib/formato'
import { AccionesTitulo } from '../Maqueta'
import ficha from '../ficha.module.css'
import {
  alcanceDe,
  datosDe,
  type FotoPerfil,
  fotosDe,
  type Galeria,
  libreDe,
  portadaDe,
  precioDe,
  renglonesDe,
  type Resena,
  resumenDe,
  type ServicioPerfil,
  textoDeDueno,
  totalResenas,
  unidadDe,
} from './api'
import { Logo } from './Logo'
import { ElegirDia } from './Partes'
import type { VistaPerfil } from './PerfilPage'
import s from './escritorio.module.css'

// RF-127 · Perfil del negocio en la computadora, como una invitación: el nombre en grande, sus fotos
// colgadas de un hilo y recortadas como papel picado, y una barra que se queda arriba con las partes
// de la página y la fecha.
export function PerfilEscritorio({
  perfil,
  fecha,
  onFecha,
  cargando,
  aServicio,
  enlace,
  galeria,
}: VistaPerfil & { galeria: Galeria }) {
  const [visor, setVisor] = useState<number>()
  const fotos = fotosDe(perfil, galeria)
  const datos = datosDe(perfil)
  const alcance = alcanceDe(perfil)
  const variasCategorias = new Set(perfil.servicios.map((x) => x.categoria)).size > 1
  const haySobre = Boolean(perfil.descripcion || perfil.historia || alcance)
  const partes = [
    { id: 'servicios', nombre: 'Servicios' },
    ...(haySobre ? [{ id: 'sobre', nombre: 'Sobre el negocio' }] : []),
    { id: 'resenas', nombre: 'Reseñas' },
  ]

  return (
    <>
      <div className={s.arriba}>
        <nav className={ficha.ruta} aria-label="Ruta">
          <Link to="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{perfil.nombre}</span>
        </nav>
        <AccionesTitulo
          negocio={{ id: perfil.id, name: perfil.nombre, photo: portadaDe(perfil) ?? undefined }}
          titulo={perfil.nombre}
          enlace={enlace}
        />
      </div>
      {perfil.mio && (
        <p className={s.tuyo}>
          {textoDeDueno(perfil)} <Link to="/proveedor/negocio">Editar mi perfil</Link>
        </p>
      )}

      <header className={s.titulo}>
        {perfil.logo ? (
          <Logo className={s.logo} nombre={perfil.nombre} url={perfil.logo.url} />
        ) : (
          !fotos.arriba.length && <Guirnalda />
        )}
        <h1 data-largo={perfil.nombre.length > 26 || undefined}>{perfil.nombre}</h1>
        <p>{resumenDe(perfil)}</p>
        <ul>
          {perfil.calificacion !== null && (
            <li className={s.calificacion}>
              <Icon name="star" size={15} />
              <span className="solo-lectores">Calificación</span>
              <strong>{Number(perfil.calificacion).toFixed(1)}</strong>
              {perfil.total_resenas > 0 && totalResenas(perfil.total_resenas)}
            </li>
          )}
          {datos.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      </header>

      {fotos.arriba.length > 0 && (
        <PapelPicado
          fotos={fotos.arriba}
          total={fotos.todas.length}
          nombre={perfil.nombre}
          onVer={(f) => setVisor(f ? fotos.todas.findIndex((x) => x.id === f.id) : 0)}
        />
      )}
      {visor !== undefined && (
        <VisorFotos
          recorrido
          fotos={fotos.todas}
          inicio={visor}
          alCerrar={() => setVisor(undefined)}
        />
      )}

      <Barra nombre={perfil.nombre} partes={partes}>
        {perfil.servicios.length > 0 && <Fecha fecha={fecha} onFecha={onFecha} />}
      </Barra>

      <section id="servicios" className={s.parte} aria-labelledby="titulo-servicios">
        <h2 id="titulo-servicios">{fecha ? `Para el ${formatDate(fecha)}` : 'Lo que ofrece'}</h2>
        {perfil.servicios.length ? (
          <div className={s.servicios} aria-busy={cargando}>
            {renglonesDe(perfil.servicios).map((renglon) => (
              <ul key={renglon[0].id} data-cuantos={renglon.length}>
                {renglon.map((x) => (
                  <Servicio
                    key={x.id}
                    x={x}
                    a={aServicio(x)}
                    texto={galeria.textos[x.id]}
                    conCategoria={variasCategorias}
                    solo={perfil.servicios.length === 1}
                  />
                ))}
              </ul>
            ))}
          </div>
        ) : (
          <p className={s.apoyo}>Todavía no hay servicios publicados.</p>
        )}
      </section>

      {haySobre && (
        <section id="sobre" className={s.sobre} aria-labelledby="titulo-sobre">
          <h2 id="titulo-sobre">Sobre el negocio</h2>
          <div>
            {perfil.descripcion && (
              <p className={s.frase} data-larga={perfil.descripcion.length > 180 || undefined}>
                {perfil.descripcion}
              </p>
            )}
            {perfil.historia && <p className={s.historia}>{perfil.historia}</p>}
            {alcance && <p className={s.historia}>{alcance}</p>}
          </div>
        </section>
      )}

      <section id="resenas" className={s.parte} aria-labelledby="titulo-resenas">
        <Resenas
          resenas={perfil.resenas}
          total={perfil.total_resenas}
          calificacion={perfil.calificacion}
          negocio={perfil.nombre}
        />
      </section>
    </>
  )
}

/** Las fotos colgadas de un hilo que cruza la pantalla, recortadas como papel picado. */
function PapelPicado({
  fotos,
  total,
  nombre,
  onVer,
}: {
  fotos: FotoPerfil[]
  total: number
  nombre: string
  onVer: (f?: FotoPerfil) => void
}) {
  return (
    <div className={s.hilo}>
      <div className={s.fotos} data-cuantas={fotos.length}>
        {fotos.map((f, i) => (
          <button
            key={f.id}
            type="button"
            aria-label={`Ver foto ${i + 1} de ${nombre}`}
            onClick={() => onVer(f)}
          >
            <img src={fotos.length < 4 || i === 2 ? f.url : fotoChica(f.url)} alt="" />
          </button>
        ))}
      </div>
      {total > fotos.length && (
        <button type="button" className={s.verFotos} onClick={() => onVer()}>
          Ver las {total} fotos
        </button>
      )}
    </div>
  )
}

/** Las partes de la página y la fecha. Se queda arriba al bajar y marca en cuál se va. */
function Barra({
  nombre,
  partes,
  children,
}: {
  nombre: string
  partes: { id: string; nombre: string }[]
  children: React.ReactNode
}) {
  const barra = useRef<HTMLDivElement>(null)
  const [lugar, setLugar] = useState({ parte: 'servicios', arriba: false })
  const ids = partes.map((p) => p.id).join()

  useEffect(() => {
    const ver = () => {
      const alto = barra.current?.offsetHeight ?? 0
      const alFinal = window.innerHeight + window.scrollY >= document.body.scrollHeight - 4
      const pasadas = ids.split(',').filter((id) => {
        const e = document.getElementById(id)
        return e && e.getBoundingClientRect().top <= alto + 120
      })
      const parte = (alFinal ? ids.split(',') : pasadas).at(-1) ?? 'servicios'
      const arriba = (barra.current?.getBoundingClientRect().top ?? 1) <= 0
      setLugar((v) => (v.parte === parte && v.arriba === arriba ? v : { parte, arriba }))
    }
    window.addEventListener('scroll', ver, { passive: true })
    return () => window.removeEventListener('scroll', ver)
  }, [ids])

  const ir = (id: string) => {
    const suave = !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById(id)?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto' })
  }

  return (
    <div className={s.barra} ref={barra} data-arriba={lugar.arriba || undefined}>
      <div>
        <span className={s.nombre} aria-hidden="true">
          {lugar.arriba && nombre}
        </span>
        <nav aria-label="Partes del perfil">
          {partes.map((p) => (
            <a
              key={p.id}
              href={`#${p.id}`}
              aria-current={lugar.parte === p.id ? 'true' : undefined}
              onClick={(e) => {
                e.preventDefault()
                ir(p.id)
              }}
            >
              {p.nombre}
            </a>
          ))}
        </nav>
        <div className={s.lado}>{children}</div>
      </div>
    </div>
  )
}

function Servicio({
  x,
  a,
  texto,
  conCategoria,
  solo,
}: {
  x: ServicioPerfil
  a: string
  texto?: string
  conCategoria: boolean
  /** Es el único que ofrece: sale en grande. */
  solo: boolean
}) {
  const libre = libreDe(x)
  const detalle = [
    conCategoria && x.categoria_nombre,
    x.capacidad && `Hasta ${x.capacidad} invitados`,
  ].filter(Boolean)
  return (
    <li className={s.servicio} data-ocupado={x.libre === false || undefined}>
      <div className={s.foto}>
        {x.foto && (
          <img src={solo ? x.foto : fotoChica(x.foto)} alt="" loading="lazy" decoding="async" />
        )}
        {libre && <span className={s.libre}>{libre}</span>}
      </div>
      <div className={s.que}>
        <h3>
          {/* El enlace cubre toda la tarjeta. */}
          <Link to={a}>{x.nombre}</Link>
        </h3>
        {detalle.length > 0 && <p>{detalle.join(' · ')}</p>}
        {texto && <p className={s.texto}>{texto}</p>}
        <p className={s.precio}>
          {x.desde === null ? (
            'Precio a consultar'
          ) : (
            <>
              Desde <strong>{precioDe(x)}</strong> por {unidadDe(x)}
            </>
          )}
        </p>
        {solo && (
          <span className={s.boton} aria-hidden="true">
            Ver fechas y apartar
          </span>
        )}
      </div>
    </li>
  )
}

function Resenas({
  resenas,
  total,
  calificacion,
  negocio,
}: {
  resenas: Resena[]
  total: number
  calificacion: number | string | null
  negocio: string
}) {
  const [todas, setTodas] = useState(false)
  if (!resenas.length)
    return (
      <div className={s.sinResenas}>
        <h2 id="titulo-resenas">Reseñas</h2>
        <p className={s.apoyo}>
          Todavía no hay reseñas. Solo opinan clientes que apartaron por ORGANICE.
        </p>
      </div>
    )
  const vistas = todas ? resenas : resenas.slice(0, 4)
  return (
    <div className={s.opiniones}>
      <div className={s.promedio}>
        <h2 id="titulo-resenas">Reseñas</h2>
        {calificacion !== null && (
          <p className={s.numero}>
            {Number(calificacion).toFixed(1)}
            <span>de 5</span>
          </p>
        )}
        <p className={s.apoyo}>
          {totalResenas(total)}. Solo opinan clientes que apartaron por ORGANICE.
        </p>
      </div>
      <div>
        <ul>
          {vistas.map((r) => (
            <li key={r.id}>
              <p className={s.comentario}>{r.comentario}</p>
              <p className={s.quien}>
                <strong>{r.autor}</strong>
                <span>{r.estrellas} de 5</span>
                <span>
                  {r.servicio} · {formatDate(r.publicada)}
                </span>
              </p>
              {r.respuesta && (
                <blockquote>
                  <strong>Respuesta de {negocio}</strong>
                  <p>{r.respuesta}</p>
                </blockquote>
              )}
            </li>
          ))}
        </ul>
        {resenas.length > vistas.length && (
          <button type="button" className={s.contorno} onClick={() => setTodas(true)}>
            Ver más reseñas
          </button>
        )}
      </div>
    </div>
  )
}

/** La fecha de la fiesta; el calendario se abre debajo. */
function Fecha({ fecha, onFecha }: { fecha: string; onFecha: (f: string) => void }) {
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
      {fecha && (
        <button type="button" className={ficha.enlace} onClick={() => onFecha('')}>
          Quitar fecha
        </button>
      )}
      <button
        type="button"
        className={s.campo}
        data-elegida={Boolean(fecha) || undefined}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        {fecha ? `Cambiar ${formatDate(fecha)}` : '¿Ya tienes fecha?'}
      </button>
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
