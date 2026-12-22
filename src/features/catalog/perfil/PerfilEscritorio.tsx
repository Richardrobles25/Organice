import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { VisorFotos } from '@/features/media'
import { Icon } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate } from '@/shared/lib/formato'
import { AccionesTitulo } from '../Maqueta'
import ficha from '../ficha.module.css'
import {
  alcanceDe,
  datosDe,
  fotosDe,
  type Galeria,
  libreDe,
  portadaDe,
  precioDe,
  resumenDe,
  type ServicioPerfil,
  textoDeDueno,
  totalResenas,
  unidadDe,
} from './api'
import { Logo } from './Logo'
import { ElegirDia, UnaResena } from './Partes'
import type { VistaPerfil } from './PerfilPage'
import s from './escritorio.module.css'

// RF-127 · Perfil del negocio en la computadora: a la izquierda, fija, la ficha con quién es y la
// fecha; a la derecha sus fotos, sus servicios en renglones con el precio a la vista y las reseñas.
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
  const [todas, setTodas] = useState(false)
  const fotos = fotosDe(perfil, galeria)
  const resenas = todas ? perfil.resenas : perfil.resenas.slice(0, 4)
  const datos = [...datosDe(perfil), alcanceDe(perfil)].filter(Boolean)
  const variasCategorias = new Set(perfil.servicios.map((x) => x.categoria)).size > 1

  return (
    <>
      <nav className={ficha.ruta} aria-label="Ruta">
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{perfil.nombre}</span>
      </nav>

      <div className={s.partes}>
        <aside className={s.ficha}>
          <header>
            <Logo className={s.logo} nombre={perfil.nombre} url={perfil.logo?.url} />
            <h1>{perfil.nombre}</h1>
            <p>{resumenDe(perfil)}</p>
            {perfil.calificacion !== null && (
              <p className={s.calificacion}>
                <Icon name="star" size={16} />
                <span className="solo-lectores">Calificación</span>
                <strong>{Number(perfil.calificacion).toFixed(1)}</strong>
                {perfil.total_resenas > 0 && (
                  <a href="#resenas">{totalResenas(perfil.total_resenas)}</a>
                )}
              </p>
            )}
          </header>

          {perfil.servicios.length > 0 && <Fecha fecha={fecha} onFecha={onFecha} />}

          <ul className={s.datos}>
            {datos.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <div className={s.acciones}>
            <AccionesTitulo
              negocio={{
                id: perfil.id,
                name: perfil.nombre,
                photo: portadaDe(perfil) ?? undefined,
              }}
              titulo={perfil.nombre}
              enlace={enlace}
            />
          </div>
        </aside>

        <div className={s.contenido}>
          {perfil.mio && (
            <p className={s.tuyo}>
              {textoDeDueno(perfil)} <Link to="/proveedor/negocio">Editar mi perfil</Link>
            </p>
          )}

          {fotos.arriba.length > 0 && (
            <div className={s.fotos} data-cuantas={fotos.arriba.length}>
              {fotos.arriba.map((f, i) => (
                <button
                  key={f.id}
                  type="button"
                  aria-label={`Ver foto ${i + 1} de ${perfil.nombre}`}
                  onClick={() => setVisor(fotos.todas.findIndex((x) => x.id === f.id))}
                >
                  <img src={i ? fotoChica(f.url) : f.url} alt="" />
                </button>
              ))}
              {fotos.todas.length > fotos.arriba.length && (
                <button type="button" className={s.verFotos} onClick={() => setVisor(0)}>
                  Ver las {fotos.todas.length} fotos
                </button>
              )}
            </div>
          )}
          {visor !== undefined && (
            <VisorFotos
              recorrido
              fotos={fotos.todas}
              inicio={visor}
              alCerrar={() => setVisor(undefined)}
            />
          )}

          {perfil.descripcion && <p className={s.descripcion}>{perfil.descripcion}</p>}

          <section aria-labelledby="titulo-servicios" aria-busy={cargando}>
            <h2 id="titulo-servicios">Servicios</h2>
            {perfil.servicios.length ? (
              <ul className={s.servicios}>
                {perfil.servicios.map((x) => (
                  <Servicio
                    key={x.id}
                    x={x}
                    a={aServicio(x)}
                    texto={galeria.textos[x.id]}
                    conCategoria={variasCategorias}
                  />
                ))}
              </ul>
            ) : (
              <p className={s.apoyo}>Todavía no hay servicios publicados.</p>
            )}
          </section>

          {perfil.historia && (
            <section aria-labelledby="titulo-historia">
              <h2 id="titulo-historia">Su historia</h2>
              <p className={s.historia}>{perfil.historia}</p>
            </section>
          )}

          <section id="resenas" aria-labelledby="titulo-resenas">
            <h2 id="titulo-resenas">Reseñas</h2>
            <p className={s.apoyo}>
              {!perfil.resenas.length && 'Todavía no hay reseñas. '}
              Solo opinan clientes que apartaron por ORGANICE.
            </p>
            {perfil.resenas.length > 0 && (
              <ul className={s.resenas}>
                {resenas.map((r) => (
                  <UnaResena key={r.id} r={r} negocio={perfil.nombre} />
                ))}
              </ul>
            )}
            {perfil.resenas.length > resenas.length && (
              <button type="button" className={ficha.enlace} onClick={() => setTodas(true)}>
                Ver más reseñas
              </button>
            )}
          </section>
        </div>
      </div>
    </>
  )
}

function Servicio({
  x,
  a,
  texto,
  conCategoria,
}: {
  x: ServicioPerfil
  a: string
  texto?: string
  conCategoria: boolean
}) {
  const libre = libreDe(x)
  const detalle = [
    conCategoria && x.categoria_nombre,
    x.capacidad && `Hasta ${x.capacidad} invitados`,
  ].filter(Boolean)
  return (
    <li className={s.servicio} data-ocupado={x.libre === false || undefined}>
      <div className={s.foto}>
        {x.foto && <img src={fotoChica(x.foto)} alt="" loading="lazy" decoding="async" />}
      </div>
      <div className={s.que}>
        <h3>
          {/* El enlace cubre todo el renglón. */}
          <Link to={a}>{x.nombre}</Link>
        </h3>
        {detalle.length > 0 && <p>{detalle.join(' · ')}</p>}
        {texto && <p className={s.texto}>{texto}</p>}
      </div>
      <div className={s.precio}>
        {x.desde === null ? (
          <p>Precio a consultar</p>
        ) : (
          <p>
            Desde <strong>{precioDe(x)}</strong> por {unidadDe(x)}
          </p>
        )}
        {libre && <p className={s.libre}>{libre}</p>}
      </div>
    </li>
  )
}

/** La fecha de la fiesta, como un campo; el calendario se abre encima. */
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
      <button
        type="button"
        className={s.campo}
        aria-expanded={abierto}
        onClick={() => setAbierto((v) => !v)}
      >
        <span>
          <small>{fecha ? 'Fecha de tu fiesta' : '¿Ya tienes fecha?'}</small>
          <strong>{fecha ? formatDate(fecha) : 'Ver qué está libre'}</strong>
        </span>
        <Icon name="calendar" size={20} />
      </button>
      {fecha && (
        <button type="button" className={ficha.enlace} onClick={() => onFecha('')}>
          Quitar fecha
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
