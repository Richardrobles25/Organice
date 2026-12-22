import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useFavoritos } from '@/features/favorites'
import { AvisoMovil, FilaMovil, HojaMovil, Icon, ListaMovil, Redondo } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate } from '@/shared/lib/formato'
import ficha from '../fichaCelular.module.css'
import {
  alcanceDe,
  datosDe,
  libreDe,
  portadaDe,
  precioDe,
  resumenDe,
  textoDeDueno,
  totalResenas,
  unidadDe,
} from './api'
import { Logo } from './Logo'
import { ElegirDia, UnaResena } from './Partes'
import type { VistaPerfil } from './PerfilPage'
import s from './perfil.module.css'

// RF-127 · Perfil del negocio en el teléfono: la portada hasta arriba con el logo encima, sus
// servicios en lista y la fecha en una hoja que sube.
export function PerfilCelularNegocio({
  perfil,
  fecha,
  onFecha,
  cargando,
  aServicio,
  enlace,
}: VistaPerfil) {
  const navegar = useNavigate()
  const { esFavorito, alternar } = useFavoritos()
  const [hoja, setHoja] = useState<'fecha' | 'resenas'>()
  const portada = portadaDe(perfil)
  const alcance = alcanceDe(perfil)
  const guardado = esFavorito(perfil.id)

  const compartir = async () => {
    try {
      if (navigator.share) await navigator.share({ title: perfil.nombre, url: enlace })
      else await navigator.clipboard.writeText(enlace)
    } catch {
      // Se cerró la hoja de compartir: no pasa nada.
    }
  }

  return (
    <main className={ficha.pagina}>
      <div className={`${ficha.portada} ${s.portadaCelular}`} data-vacia={!portada || undefined}>
        {portada && (
          <div className={ficha.foto}>
            <img src={portada} alt="" />
          </div>
        )}
        <div className={ficha.botonesFoto}>
          <Redondo
            trazo="atras"
            etiqueta="Atrás"
            claro
            onClick={() => (window.history.length > 1 ? navegar(-1) : navegar('/'))}
          />
          <span>
            <Redondo
              trazo="compartir"
              etiqueta="Compartir"
              claro
              onClick={() => void compartir()}
            />
            <Redondo
              trazo={guardado ? 'corazonLleno' : 'corazon'}
              etiqueta={guardado ? 'Quitar de favoritos' : 'Guardar en favoritos'}
              claro
              onClick={() =>
                alternar({ id: perfil.id, name: perfil.nombre, photo: portada ?? undefined })
              }
            />
          </span>
        </div>
      </div>

      <div className={`${ficha.cuerpo} ${s.cuerpoCelular}`}>
        <Logo className={s.logo} nombre={perfil.nombre} url={perfil.logo?.url} />
        <header className={ficha.encabezado}>
          <h1>{perfil.nombre}</h1>
          <p>{resumenDe(perfil)}</p>
          {perfil.calificacion !== null && (
            <p className={ficha.calificacion}>
              <Icon name="star" size={14} />
              <strong>{Number(perfil.calificacion).toFixed(1)}</strong>
              {perfil.total_resenas > 0 && totalResenas(perfil.total_resenas)}
            </p>
          )}
          <p>{datosDe(perfil).join(' · ')}</p>
        </header>

        {perfil.mio && (
          <AvisoMovil titulo="Este es tu perfil">
            {textoDeDueno(perfil)} <Link to="/proveedor/negocio">Editar mi perfil</Link>
          </AvisoMovil>
        )}

        <button type="button" className={ficha.elegir} onClick={() => setHoja('fecha')}>
          <span>
            <strong>{fecha ? `Para el ${formatDate(fecha)}` : '¿Ya tienes fecha?'}</strong>
            <small>{fecha ? 'Cambiar fecha' : 'Ver qué está libre ese día'}</small>
          </span>
          <span aria-hidden="true">›</span>
        </button>

        <div className={s.listaCelular} aria-busy={cargando}>
          <ListaMovil titulo="Servicios">
            {perfil.servicios.map((x) => (
              <FilaMovil
                key={x.id}
                titulo={x.nombre}
                detalle={[x.categoria_nombre, x.capacidad && `Hasta ${x.capacidad} invitados`]
                  .filter(Boolean)
                  .join(' · ')}
                extra={
                  <>
                    {x.desde === null
                      ? 'Precio a consultar'
                      : `Desde ${precioDe(x)} por ${unidadDe(x)}`}
                    {libreDe(x) && <span className={s.libre}>{libreDe(x)}</span>}
                  </>
                }
                imagen={x.foto && fotoChica(x.foto)}
                a={aServicio(x)}
              />
            ))}
          </ListaMovil>
          {!perfil.servicios.length && (
            <p className={ficha.nota}>Todavía no hay servicios publicados.</p>
          )}
        </div>

        {(perfil.descripcion || alcance) && (
          <section className={ficha.bloque}>
            <h2>Sobre {perfil.nombre}</h2>
            {perfil.descripcion && <p className={s.parrafo}>{perfil.descripcion}</p>}
            {alcance && <p>{alcance}</p>}
          </section>
        )}
        {perfil.historia && (
          <section className={ficha.bloque}>
            <h2>Su historia</h2>
            <p className={s.parrafo}>{perfil.historia}</p>
          </section>
        )}

        <section className={`${ficha.bloque} ${s.ultimo}`}>
          <h2>Reseñas</h2>
          {perfil.resenas.length ? (
            <ul className={s.resenas}>
              {perfil.resenas.slice(0, 2).map((r) => (
                <UnaResena key={r.id} r={r} negocio={perfil.nombre} />
              ))}
            </ul>
          ) : (
            <p>Todavía no hay reseñas. Solo opinan clientes que apartaron por ORGANICE.</p>
          )}
          {perfil.resenas.length > 2 && (
            <button type="button" className={s.verMas} onClick={() => setHoja('resenas')}>
              Ver más reseñas
            </button>
          )}
        </section>
      </div>

      <HojaMovil
        abierta={hoja === 'fecha'}
        titulo="¿Qué día es tu fiesta?"
        onCerrar={() => setHoja(undefined)}
      >
        <ElegirDia
          fecha={fecha}
          onFecha={(dia) => {
            onFecha(dia)
            setHoja(undefined)
          }}
        />
        {fecha && (
          <button
            type="button"
            className={s.verMas}
            onClick={() => {
              onFecha('')
              setHoja(undefined)
            }}
          >
            Quitar la fecha
          </button>
        )}
      </HojaMovil>
      <HojaMovil abierta={hoja === 'resenas'} titulo="Reseñas" onCerrar={() => setHoja(undefined)}>
        <ul className={s.resenas}>
          {perfil.resenas.map((r) => (
            <UnaResena key={r.id} r={r} negocio={perfil.nombre} />
          ))}
        </ul>
      </HojaMovil>
    </main>
  )
}
