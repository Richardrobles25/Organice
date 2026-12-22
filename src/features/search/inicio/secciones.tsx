import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useFavoritos } from '@/features/favorites'
import { ProviderCard } from '@/shared/components'
import { formatDayMonth, formatMoney } from '@/shared/lib/formato'
import type { ResumenCategoria } from '../api'
import { Buscador } from '../Buscador'
import {
  aDireccion,
  aFicha,
  CATEGORIAS,
  categoriaDe,
  type Busqueda,
  type Categoria,
} from '../busqueda'
import logo from '@/shared/assets/img/logo-tinta.png'
import guirnalda from './assets/guirnalda.png'
import type { FilaInicio } from './filas'
import { Flecha, IconoCategoria } from './iconos'
import { SinLibres, TarjetasCargando } from './estados'
import s from './inicio.module.css'

// Secciones de la página de inicio. Figma: "Inicio · escritorio · sin sesión iniciada" y
// "Inicio · celular".

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

/** El papel picado de ORGANICE. */
export function Guirnalda() {
  return <img className={s.guirnalda} src={guirnalda} alt="" width={204} height={74} />
}

export function Portada() {
  return (
    <section className={s.portada} aria-labelledby="titulo-portada">
      <Guirnalda />
      <h1 id="titulo-portada" className={`titulo-grande ${s.tituloPortada}`}>
        Tu fiesta,
        <br />
        con lo que sí está
        <br />
        libre en tu fecha
      </h1>
      <p className={s.subtitulo}>
        Salones, banquetes, música, decoración y todo lo que necesitas para tu fiesta, en un solo
        lugar.
      </p>
      <Buscador variante="portada" />
    </section>
  )
}

type PropsFila = {
  activa: Categoria
  resumen?: ResumenCategoria[]
  onElegir: (categoria: Categoria) => void
}

/** RF-014 · Las 7 categorías. Elegir una cambia la fila de proveedores libres de abajo. */
export function CategoriasFila({ activa, resumen, onElegir }: PropsFila) {
  return (
    <nav className={s.categorias} aria-label="Categorías">
      <ul>
        {CATEGORIAS.map((c) => {
          const libres = resumen?.find((r) => r.slug === c.slug)?.free_count
          return (
            <li key={c.slug}>
              <button
                type="button"
                aria-pressed={activa === c.slug}
                onClick={() => onElegir(c.slug)}
              >
                <IconoCategoria slug={c.slug} />
                <span>{c.nombre}</span>
                {typeof libres === 'number' && (
                  <span className="solo-lectores">{`, ${libres} libres`}</span>
                )}
              </button>
            </li>
          )
        })}
        <li>
          <Link to="/categorias" className={s.todas}>
            <IconoCategoria slug="todas" />
            <span>Ver todas</span>
          </Link>
        </li>
      </ul>
    </nav>
  )
}

type PropsCarrusel = FilaInicio & {
  fecha: string
  busqueda: Busqueda
  /** La primera fila dice también el día; las demás solo "mañana". */
  conFecha: boolean
}

/** RF-013 · Los proveedores libres de la categoría en la fecha, con flechas para recorrerlos. */
export function Carrusel({
  categoria,
  fecha,
  busqueda,
  proveedores,
  error,
  conFecha,
}: PropsCarrusel) {
  const titulo = `titulo-${categoria}`
  const riel = useRef<HTMLUListElement>(null)
  const [extremos, setExtremos] = useState({ inicio: true, fin: false })
  const { libres } = categoriaDe(categoria)
  const { esFavorito, alternar } = useFavoritos()

  useEffect(() => {
    const el = riel.current
    if (!el) return
    const medir = () =>
      setExtremos({
        inicio: el.scrollLeft <= 4,
        fin: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4,
      })
    medir()
    el.addEventListener('scroll', medir, { passive: true })
    window.addEventListener('resize', medir)
    return () => {
      el.removeEventListener('scroll', medir)
      window.removeEventListener('resize', medir)
    }
  }, [proveedores])

  const mover = (signo: 1 | -1) =>
    riel.current?.scrollBy({ left: signo * riel.current.clientWidth * 0.85, behavior: 'smooth' })
  const ver = aDireccion({ ...busqueda, categoria, fecha })

  return (
    <section className={s.carrusel} aria-labelledby={titulo}>
      <div className={s.encabezado}>
        <h2 id={titulo} className={s.tituloSeccion}>
          <Link to={ver}>
            {libres} mañana
            {conFecha && `, ${formatDayMonth(fecha)}`}
            <Flecha lado="derecha-chica" />
          </Link>
        </h2>
        <div className={s.flechas}>
          <button
            type="button"
            aria-label="Anteriores"
            disabled={extremos.inicio}
            onClick={() => mover(-1)}
          >
            <Flecha lado="izquierda" />
          </button>
          <button
            type="button"
            aria-label="Siguientes"
            disabled={extremos.fin}
            onClick={() => mover(1)}
          >
            <Flecha lado="derecha" />
          </button>
        </div>
      </div>

      {error ? (
        <p className={s.vacio} role="alert">
          No pudimos cargar los proveedores. Revisa tu internet y recarga la página.
        </p>
      ) : !proveedores ? (
        <TarjetasCargando className={s.riel} cuantas={5} />
      ) : proveedores.length === 0 ? (
        <SinLibres className={s.vacio} categoria={categoria} />
      ) : (
        <ul className={s.riel} ref={riel}>
          {proveedores.map((p) => (
            <li key={p.service_id}>
              <ProviderCard
                name={p.name}
                business={p.business}
                detail={[p.capacity_max && `Hasta ${p.capacity_max} invitados`, p.colonia]
                  .filter(Boolean)
                  .join(' · ')}
                href={aFicha(p.slug, { categoria, fecha, invitados: null }, p.service_id)}
                price={
                  p.price_from === null ? 'consultar' : formatMoney(p.price_from, { cents: false })
                }
                unit={UNIDAD[p.price_unit ?? 'fijo']}
                rating={p.rating_avg === null ? undefined : Number(p.rating_avg)}
                premium={p.premium}
                photo={p.photo ?? undefined}
                favorite={esFavorito(p.provider_id)}
                onToggleFavorite={() =>
                  alternar({ id: p.provider_id, name: p.business, photo: p.photo })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

const EJEMPLO = [
  { nombre: 'Salón Las Jacarandas', tipo: 'Salón', precio: '$18,000', hecho: true },
  { nombre: 'Banquete · 150 personas', tipo: 'Banquetes', precio: '$42,000', hecho: true },
  { nombre: 'DJ Marea', tipo: 'DJ y sonido', precio: '$6,500', hecho: true },
  { nombre: 'Mobiliario', tipo: 'Pendiente', precio: 'Elegir', hecho: false },
]

const SUELTOS: { slug: Categoria; nombre: string }[] = [
  { slug: 'espectaculos', nombre: 'DJ y sonido' },
  { slug: 'mobiliario', nombre: 'Renta de mobiliario' },
  { slug: 'fotografia', nombre: 'Fotografía y video' },
  { slug: 'decoracion', nombre: 'Decoración' },
  { slug: 'pasteleria', nombre: 'Pastelería' },
]

/** El Armador (A4) y la contratación de un solo servicio. */
export function ArmadorYSueltos({ resumen }: { resumen?: ResumenCategoria[] }) {
  return (
    <div className={s.armadorFila}>
      <section className={s.armador} aria-labelledby="titulo-armador">
        <div className={s.armadorTexto}>
          <p className={s.sobretitulo}>Armador de fiesta completa</p>
          <h2 id="titulo-armador" className={s.tituloArmador}>
            Arma toda tu fiesta en un solo lugar
          </h2>
          <p>
            Elige fecha e invitados una sola vez. Te mostramos salón, banquete, música y mobiliario
            que sí están libres ese día, con el total al instante.
          </p>
          <Link to="/armar" className={s.botonOscuro}>
            Empezar a armar mi fiesta
          </Link>
        </div>
        <div className={s.resumen} role="img" aria-label="Ejemplo de una fiesta armada">
          <p className={s.resumenEjemplo}>Ejemplo</p>
          <h3>Tu fiesta</h3>
          <p className={s.resumenFecha}>14/02/2027 · 150 invitados</p>
          <ul>
            {EJEMPLO.map((fila) => (
              <li key={fila.nombre} data-hecho={fila.hecho}>
                <span className={s.marca} aria-hidden="true" />
                <span>
                  <strong>{fila.nombre}</strong>
                  <small>{fila.tipo}</small>
                </span>
                <span className={s.resumenPrecio}>{fila.precio}</span>
              </li>
            ))}
          </ul>
          <p className={s.total}>
            <span>Total estimado</span>
            <strong>$66,500</strong>
          </p>
        </div>
      </section>

      <section className={s.sueltos} aria-labelledby="titulo-sueltos">
        <h2 id="titulo-sueltos" className={s.tituloSueltos}>
          ¿Solo necesitas una cosa?
        </h2>
        <p>También puedes contratar cada servicio por separado, sin armar la fiesta completa.</p>
        <ul>
          {SUELTOS.map(({ slug, nombre }) => {
            const dato = resumen?.find((r) => r.slug === slug)
            return (
              <li key={slug}>
                <Link to={`/buscar?categoria=${slug}`}>
                  <IconoCategoria slug={slug} size={24} />
                  <span>{nombre}</span>
                  {dato?.price_from != null && (
                    <small>desde {formatMoney(dato.price_from, { cents: false })}</small>
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}

/** Ejemplo ilustrativo del calendario del proveedor (febrero de 2027 empieza en lunes). */
const APARTADOS = new Set([6, 13, 20])
const FUERA = new Set([12, 26, 27])

export function FranjaProveedores() {
  return (
    <section className={s.proveedores} aria-labelledby="titulo-proveedores">
      <div>
        <p className={s.sobretituloClaro}>Para proveedores</p>
        <h2 id="titulo-proveedores" className={s.tituloProveedores}>
          Tu calendario, sin dobles reservas
        </h2>
        <p className={s.textoProveedores}>
          Registra tu salón o tu servicio, abre tu calendario por turnos y bloquea lo que vendes por
          fuera. Cada cliente llega con su anticipo ya pagado.
        </p>
        <div className={s.botones}>
          <Link to="/proveedores" className={s.botonClaro}>
            Registrar mi negocio
          </Link>
          <Link to="/como-funciona" className={s.botonContorno}>
            Ver cómo funciona
          </Link>
        </div>
        <p className={s.nota}>Sin renta mensual. Solo pagas comisión cuando te reservan.</p>
      </div>
      <div className={s.calendario} role="img" aria-label="Ejemplo del calendario de un proveedor">
        <p className={s.calEncabezado}>
          <strong>Febrero 2027</strong>
          <span>Turno noche · ejemplo</span>
        </p>
        <ol className={s.calDias} aria-hidden="true">
          {['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ol>
        <ol className={s.calCuadricula} aria-hidden="true">
          <li />
          {Array.from({ length: 28 }, (_, i) => i + 1).map((dia) => (
            <li
              key={dia}
              data-estado={APARTADOS.has(dia) ? 'apartada' : FUERA.has(dia) ? 'fuera' : 'libre'}
            >
              {dia}
            </li>
          ))}
        </ol>
        <ul className={s.calLeyenda} aria-hidden="true">
          <li data-estado="apartada">Apartada en ORGANICE</li>
          <li data-estado="fuera">Vendida por fuera</li>
          <li data-estado="libre">Libre</li>
        </ul>
      </div>
    </section>
  )
}

export function PieDePagina() {
  return (
    <footer className={s.pie}>
      <div className={s.pieColumnas}>
        <div>
          <img src={logo} alt="ORGANICE" width={156} height={52} />
          <p className={s.pieMarca}>La app que te arma tu fiesta.</p>
        </div>
        <div>
          <h2>Explorar</h2>
          <ul>
            {CATEGORIAS.map((c) => (
              <li key={c.slug}>
                <Link to={`/buscar?categoria=${c.slug}`}>{c.nombre}</Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2>ORGANICE</h2>
          <ul>
            <li>
              <Link to="/como-funciona">Cómo funciona</Link>
            </li>
            <li>
              <Link to="/armar">Armar mi fiesta</Link>
            </li>
            <li>
              <Link to="/ayuda">Ayuda</Link>
            </li>
            <li>
              <Link to="/contacto">Contacto</Link>
            </li>
          </ul>
        </div>
        <div>
          <h2>Proveedores</h2>
          <ul>
            <li>
              <Link to="/proveedores">Registrar mi negocio</Link>
            </li>
            <li>
              <Link to="/proveedores/calendario">Calendario y reservas</Link>
            </li>
            <li>
              <Link to="/planes">Planes</Link>
            </li>
          </ul>
        </div>
      </div>
      <div className={s.pieBarra}>
        <p>© 2026 ORGANICE. Todos los derechos reservados.</p>
        <p>Español (MX) · MXN</p>
      </div>
    </footer>
  )
}
