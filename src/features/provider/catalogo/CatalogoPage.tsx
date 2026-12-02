import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { formatMoney } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { leerCatalogo, type Servicio } from './api'
import { porUnidad } from './catalogo'
import styles from './Catalogo.module.css'

// Bloque B1 · RF-062 · Catálogo y precios (Figma · D04 · Catálogo · servicios del negocio): todos
// los servicios del negocio, publicados y borradores, agrupados en principales y extras.

type Filtro = 'todos' | 'publicados' | 'borradores'

/** Pestañas de "Mi negocio". Perfil y galería llegan con RF-059 y RF-060. */
export function PestanasNegocio({ activa }: { activa: 'perfil' | 'galeria' | 'catalogo' }) {
  return (
    <nav className={styles.pestanas} aria-label="Mi negocio">
      <span aria-disabled="true" title="Muy pronto" data-activa={activa === 'perfil' || undefined}>
        Perfil
      </span>
      <span aria-disabled="true" title="Muy pronto" data-activa={activa === 'galeria' || undefined}>
        Galería
      </span>
      <Link to="/proveedor/negocio" data-activa={activa === 'catalogo' || undefined}>
        Catálogo y precios
      </Link>
    </nav>
  )
}

function Tarjeta({ s }: { s: Servicio }) {
  return (
    <article className={styles.tarjeta}>
      {s.foto ? (
        <img className={styles.foto} src={s.foto} alt="" loading="lazy" />
      ) : (
        <div className={styles.sinFoto} aria-hidden="true">
          Sin foto
        </div>
      )}
      <div className={styles.datos}>
        <h3>{s.nombre}</h3>
        {s.descripcion && <p className={styles.descripcion}>{s.descripcion}</p>}
        <p className={styles.precio}>
          {s.precioDesde !== null ? (
            <>
              <strong>{formatMoney(s.precioDesde, { cents: false })}</strong> /{' '}
              {porUnidad(s.unidad ?? 'fijo')}
            </>
          ) : (
            <span className={styles.sinPrecio}>Sin tarifas todavía</span>
          )}
        </p>
        <div className={styles.pie}>
          <span className={styles.estado} data-publicado={s.publicado || undefined}>
            {s.publicado ? 'Publicado' : 'Borrador'}
          </span>
          <Link className={styles.editar} to={`/proveedor/negocio/servicios/${s.id}`}>
            Editar
          </Link>
        </div>
      </div>
    </article>
  )
}

export function CatalogoPage() {
  return <MarcoProveedor seccion="negocio">{() => <Catalogo />}</MarcoProveedor>
}

function Catalogo() {
  const { client } = useAuth()
  const [servicios, setServicios] = useState<Servicio[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('todos')

  useEffect(() => {
    let vigente = true
    leerCatalogo(client).then(
      (s) => vigente && setServicios(s),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const lista = servicios ?? []
  const publicados = lista.filter((s) => s.publicado).length
  const visibles = lista.filter((s) =>
    filtro === 'todos' ? true : filtro === 'publicados' ? s.publicado : !s.publicado,
  )
  const grupos = [
    { titulo: 'Servicios principales', items: visibles.filter((s) => s.tipo === 'principal') },
    { titulo: 'Extras', items: visibles.filter((s) => s.tipo === 'extra') },
  ].filter((g) => g.items.length)

  return (
    <section className={styles.catalogo}>
      <header className={styles.cabecera}>
        <div>
          <h1>Catálogo y precios</h1>
          <p className={styles.atenuado}>Cada servicio se puede apartar por separado.</p>
        </div>
        <Link className={styles.botonOscuro} to="/proveedor/negocio/servicios/nuevo">
          + Nuevo servicio
        </Link>
      </header>

      <PestanasNegocio activa="catalogo" />

      {servicios && lista.length > 0 && (
        <div className={styles.filtros} role="group" aria-label="Filtrar servicios">
          {(
            [
              ['todos', 'Todos', lista.length],
              ['publicados', 'Publicados', publicados],
              ['borradores', 'Borradores', lista.length - publicados],
            ] as const
          ).map(([id, texto, n]) => (
            <button
              key={id}
              type="button"
              aria-pressed={filtro === id}
              onClick={() => setFiltro(id)}
            >
              {texto} <span>{n}</span>
            </button>
          ))}
        </div>
      )}

      {error && (
        <p className={styles.vacio} role="alert">
          No pudimos cargar tu catálogo. Revisa tu conexión y recarga la página.
        </p>
      )}

      {servicios && lista.length === 0 && (
        <div className={styles.vacio}>
          <strong>Todavía no tienes servicios</strong>
          <span>
            Agrega lo que ofreces —tu salón, un banquete, el DJ— con sus precios y su anticipo. Cada
            uno se puede apartar por separado.
          </span>
          <Link className={styles.botonOscuro} to="/proveedor/negocio/servicios/nuevo">
            Agregar mi primer servicio
          </Link>
        </div>
      )}

      {grupos.map((g) => (
        <div key={g.titulo} className={styles.grupo}>
          <h2>{g.titulo}</h2>
          <div className={styles.rejilla}>
            {g.items.map((s) => (
              <Tarjeta key={s.id} s={s} />
            ))}
          </div>
        </div>
      ))}

      {servicios && lista.length > 0 && (
        <Link className={styles.agregar} to="/proveedor/negocio/servicios/nuevo">
          + Agregar un servicio
        </Link>
      )}
    </section>
  )
}
