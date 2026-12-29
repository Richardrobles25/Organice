import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Select } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatMoney } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import type { MiNegocio } from '../registro/api'
import { CATEGORIAS } from '../registro/negocio'
import {
  leerCatalogo,
  resumenPermisos,
  type EstadoServicio,
  type ResumenPermisos,
  type Servicio,
} from './api'
import { porUnidad } from './catalogo'
import { AvisoFijo } from './Avisos'
import styles from './Catalogo.module.css'
import a from './Asistente.module.css'
import { ServiciosAprobados } from './ServiciosAprobados'

// Bloque B1 · RF-062 · Tus servicios (Figma · D04 · D1 y D9): cada cosa que ofrece el negocio,
// agrupada por categoría, con buscador, filtros de categoría y estado, y orden.

type Filtro = 'todos' | EstadoServicio
type Orden = 'recientes' | 'precio-menor' | 'precio-mayor' | 'nombre'

const ESTADOS: [Filtro, string][] = [
  ['todos', 'Todos'],
  ['publicado', 'Publicados'],
  ['en_revision', 'En revisión'],
  ['borrador', 'Borradores'],
]

const ETIQUETA: Record<EstadoServicio, string> = {
  publicado: 'Publicado',
  en_revision: 'En revisión',
  borrador: 'Borrador',
}

/** Sin acentos ni mayúsculas, para buscar "salon" y encontrar "Salón". */
const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function ServiciosPage() {
  return (
    <MarcoProveedor seccion="servicios">
      {(negocio) => <Servicios negocio={negocio} />}
    </MarcoProveedor>
  )
}

function Servicios({ negocio }: { negocio: MiNegocio }) {
  const { client } = useAuth()
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
  const [servicios, setServicios] = useState<Servicio[]>()
  const [resumen, setResumen] = useState<Record<string, ResumenPermisos>>({})
  const [error, setError] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('todas')
  const [estado, setEstado] = useState<Filtro>('todos')
  const [orden, setOrden] = useState<Orden>('recientes')

  useEffect(() => {
    let vigente = true
    leerCatalogo(client).then(
      (s) => vigente && setServicios(s),
      () => vigente && setError(true),
    )
    resumenPermisos(client).then(
      (r) => vigente && setResumen(r),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])

  const lista = useMemo(() => servicios ?? [], [servicios])
  const q = normalizar(busqueda.trim())
  const visibles = useMemo(() => {
    const filtrados = lista.filter(
      (s) =>
        (categoria === 'todas' || s.categoria === categoria) &&
        (estado === 'todos' || s.estado === estado) &&
        (!q || normalizar(`${s.nombre} ${s.descripcion} ${s.incluye.join(' ')}`).includes(q)),
    )
    const precio = (s: Servicio) => s.precioDesde ?? Number.POSITIVE_INFINITY
    return [...filtrados].sort((x, y) =>
      orden === 'nombre'
        ? x.nombre.localeCompare(y.nombre, 'es')
        : orden === 'precio-menor'
          ? precio(x) - precio(y)
          : orden === 'precio-mayor'
            ? (y.precioDesde ?? 0) - (x.precioDesde ?? 0)
            : y.creado.localeCompare(x.creado),
    )
  }, [lista, categoria, estado, q, orden])

  const cuenta = (f: (s: Servicio) => boolean) => lista.filter(f).length
  const categoriasConServicios = CATEGORIAS.filter((c) => lista.some((s) => s.categoria === c.slug))
  const grupos = CATEGORIAS.map((c) => ({
    ...c,
    items: visibles.filter((s) => s.categoria === c.slug),
  })).filter((g) => g.items.length)
  const hayFiltros = busqueda || categoria !== 'todas' || estado !== 'todos'
  const limpiar = () => {
    setBusqueda('')
    setCategoria('todas')
    setEstado('todos')
  }

  // Atajos del estado vacío: las categorías del negocio, y "otra categoría".
  const atajos = CATEGORIAS.filter((c) => negocio.categorias.includes(c.slug)).slice(0, 2)

  return (
    <section className={styles.catalogo}>
      {aviso && (
        <AvisoFijo>
          <Alert type="success" title={aviso} duracion={5000} />
        </AvisoFijo>
      )}
      {servicios && <ServiciosAprobados servicios={servicios} />}
      <header className={styles.cabecera}>
        <div>
          <h1>Tus servicios</h1>
          <p className={styles.atenuado}>
            Cada servicio se aparta por separado, con su precio, sus fotos y, si lo pide su
            categoría, su permiso.
          </p>
        </div>
        <Link className={styles.botonOscuro} to="/proveedor/servicios/nuevo">
          + Nuevo servicio
        </Link>
      </header>

      {error && (
        <p className={styles.vacio} role="alert">
          No pudimos cargar tus servicios. Revisa tu conexión y recarga la página.
        </p>
      )}

      {servicios && lista.length === 0 && (
        <div className={a.listo}>
          <h1>Todavía no tienes servicios</h1>
          <p>
            Tu negocio ya está aprobado. Agrega lo que ofreces, como tu salón, la comida o el
            mobiliario, cada uno con su precio, sus fotos y su anticipo. Apareces en las búsquedas
            en cuanto publicas el primero.
          </p>
          <strong>¿Qué quieres ofrecer primero?</strong>
          <div className={a.atajos}>
            {atajos.map((c) => (
              <Link key={c.slug} to={`/proveedor/servicios/nuevo?categoria=${c.slug}`}>
                <strong>{c.nombre}</strong>
                <small>
                  {resumen[c.slug]?.obligatorios
                    ? 'Pide permiso para publicarse'
                    : 'Se publica al guardar'}
                </small>
              </Link>
            ))}
            <Link to="/proveedor/servicios/nuevo">
              <strong>Otra categoría</strong>
              <small>Catering, espectáculos, decoración…</small>
            </Link>
          </div>
          <Link className={styles.botonOscuro} to="/proveedor/servicios/nuevo">
            + Agregar mi primer servicio
          </Link>
        </div>
      )}

      {lista.length > 0 && (
        <div className={a.herramientas}>
          <div className={a.busqueda}>
            <input
              type="search"
              aria-label="Buscar en tus servicios"
              placeholder='Busca por nombre, por ejemplo "sillas" o "turno noche"'
              value={busqueda}
              onChange={(x) => setBusqueda(x.target.value)}
            />
            <Select
              aria-label="Categoría"
              value={categoria}
              options={[
                { value: 'todas', label: 'Todas las categorías' },
                ...categoriasConServicios.map((c) => ({
                  value: c.slug as string,
                  label: c.nombre,
                })),
              ]}
              onChange={setCategoria}
            />
            <Select
              aria-label="Orden"
              value={orden}
              options={[
                { value: 'recientes', label: 'Más recientes primero' },
                { value: 'precio-menor', label: 'Precio: menor a mayor' },
                { value: 'precio-mayor', label: 'Precio: mayor a menor' },
                { value: 'nombre', label: 'Nombre (A a Z)' },
              ]}
              onChange={setOrden}
            />
          </div>
          <div className={a.chips} role="group" aria-label="Estado">
            {ESTADOS.map(([id, texto]) => (
              <button
                key={id}
                type="button"
                aria-pressed={estado === id}
                onClick={() => setEstado(id)}
              >
                {texto}{' '}
                <span>{id === 'todos' ? lista.length : cuenta((s) => s.estado === id)}</span>
              </button>
            ))}
          </div>
          {categoriasConServicios.length > 1 && (
            <div className={a.chips} role="group" aria-label="Categorías">
              <button
                type="button"
                aria-pressed={categoria === 'todas'}
                onClick={() => setCategoria('todas')}
              >
                Todas <span>{lista.length}</span>
              </button>
              {categoriasConServicios.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={categoria === c.slug}
                  onClick={() => setCategoria(c.slug)}
                >
                  {c.nombre} <span>{cuenta((s) => s.categoria === c.slug)}</span>
                </button>
              ))}
            </div>
          )}
          <div className={a.resultado}>
            <span>
              {visibles.length} {visibles.length === 1 ? 'servicio' : 'servicios'}
            </span>
            {hayFiltros && (
              <button type="button" onClick={limpiar}>
                Limpiar filtros
              </button>
            )}
          </div>
        </div>
      )}

      {lista.length > 0 && visibles.length === 0 && (
        <p className={styles.vacio}>Ningún servicio coincide con lo que buscas.</p>
      )}

      {grupos.map((g) => (
        <div key={g.slug} className={styles.grupo}>
          <h2>{g.nombre}</h2>
          <div className={styles.rejilla}>
            {g.items.map((s) => (
              <Tarjeta key={s.id} s={s} />
            ))}
          </div>
        </div>
      ))}

      {lista.length > 0 && (
        <Link className={styles.agregar} to="/proveedor/servicios/nuevo">
          + Agregar un servicio
        </Link>
      )}
    </section>
  )
}

function Tarjeta({ s }: { s: Servicio }) {
  return (
    <article className={styles.tarjeta}>
      {s.foto ? (
        <img className={styles.foto} src={fotoChica(s.foto)} alt="" loading="lazy" />
      ) : (
        <div className={styles.sinFoto} aria-hidden="true">
          Sin fotos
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
            <span className={styles.sinPrecio}>Sin precio todavía</span>
          )}
        </p>
        <div className={styles.pie}>
          <span
            className={a.estado}
            data-estado={s.estado === 'en_revision' ? 'en-revision' : s.estado}
          >
            {ETIQUETA[s.estado]}
          </span>
          <Link
            className={styles.editar}
            to={
              s.estado === 'borrador'
                ? `/proveedor/servicios/nuevo?paso=2&id=${s.id}`
                : `/proveedor/servicios/${s.id}`
            }
          >
            {s.estado === 'borrador' ? 'Continuar' : 'Editar'}
          </Link>
        </div>
      </div>
    </article>
  )
}
