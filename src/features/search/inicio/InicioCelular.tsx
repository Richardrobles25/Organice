import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AvisosFavoritos, useFavoritos } from '@/features/favorites'
import { useCuentaProveedor } from '@/features/provider'
import {
  PerfilCelular,
  BottomNav,
  Calendar,
  Icon,
  ProviderCard,
  monthWeeks,
  toIsoDay,
  type DayStatus,
} from '@/shared/components'
import { formatDayMonth, formatMoney, todayIn } from '@/shared/lib/formato'
import {
  aDireccion,
  aFicha,
  CATEGORIAS,
  categoriaDe,
  MAX_INVITADOS,
  recordarBusqueda,
  type Busqueda,
  type Categoria,
} from '../busqueda'
import { PanelBusqueda } from '../PanelBusqueda'
import { SinLibres, TarjetasCargando } from './estados'
import type { FilaInicio } from './filas'
import { IconoCategoria } from './iconos'
import s from './celular.module.css'

// Inicio en celular con diseño propio (Figma · página Cliente · "INICIO · celular (diseño propio)").
// Arriba la búsqueda en píldora y el avatar (abre el perfil); las categorías filtran lo de abajo;
// la búsqueda se abre a pantalla completa por pasos: qué, cuándo y cuántos.

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const
const ATAJOS = [50, 100, 150, 200, 250]

type Props = {
  busqueda: Busqueda
  categoria: Categoria
  fecha: string
  onCategoria: (c: Categoria) => void
  filas: FilaInicio[]
}

export function InicioCelular({ busqueda, categoria, fecha, onCategoria, filas }: Props) {
  const [primera, ...otras] = filas.map((fila) => (
    <Fila key={fila.categoria} {...fila} fecha={fecha} busqueda={busqueda} />
  ))
  const elegir = (c: Categoria) => {
    onCategoria(c)
    // Las categorías se quedan fijas arriba: si ya se bajó, se sube a ver la fila que cambió.
    if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className={s.pagina}>
      <header className={s.arriba}>
        <BusquedaArriba busqueda={busqueda} categoria={categoria} />
        <nav className={s.categorias} aria-label="Categorías">
          {CATEGORIAS.map((c) => (
            <button
              key={c.slug}
              type="button"
              aria-pressed={categoria === c.slug}
              onClick={() => elegir(c.slug)}
            >
              <IconoCategoria slug={c.slug} size={26} />
              <span>{c.nombre}</span>
            </button>
          ))}
          <Link to="/categorias">
            <IconoCategoria slug="todas" size={26} />
            <span>Ver todas</span>
          </Link>
        </nav>
      </header>

      <main className={s.contenido}>
        {primera}
        <Link to="/armar" className={s.armador}>
          <span>
            <strong>Arma toda tu fiesta</strong>
            <small>Solo lo que está libre en tu fecha</small>
          </span>
          <span className={s.botonOscuro}>Empezar</span>
        </Link>
        {otras}
      </main>

      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search', active: true },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Mensajes', href: '/mensajes', icon: 'chat' },
        ]}
      />
      <AvisosFavoritos />
    </div>
  )
}

/** Arriba en celular: la búsqueda en píldora, los filtros y el avatar que abre el perfil. */
export function BusquedaArriba({
  busqueda,
  categoria,
  texto,
}: {
  busqueda: Busqueda
  categoria: Categoria
  /** Lo que se buscó por nombre: la píldora lo enseña y al tocarla se corrige. */
  texto?: string
}) {
  const { client, session, nombre, foto } = useAuth()
  const { menu, hazte } = useCuentaProveedor()
  const [buscador, setBuscador] = useState(false)
  const [perfil, setPerfil] = useState(false)
  const cerrarBuscador = useCallback(() => setBuscador(false), [])
  const cerrarPerfil = useCallback(() => setPerfil(false), [])
  const titulo =
    texto || (busqueda.fecha ? categoriaDe(busqueda.categoria).nombre : '¿Qué fiesta organizas?')
  const detalle =
    texto !== undefined
      ? 'Buscar por nombre'
      : busqueda.fecha
        ? [formatDayMonth(busqueda.fecha), busqueda.invitados && `${busqueda.invitados} invitados`]
            .filter(Boolean)
            .join(' · ')
        : 'Por nombre, categoría o fecha'
  return (
    <>
      <div className={s.busqueda}>
        <button
          type="button"
          className={s.pildora}
          onClick={() => setBuscador(true)}
          aria-label="Buscar proveedores"
        >
          <Icon name="search" size={22} />
          <span className={s.pildoraTexto}>
            <strong>{titulo}</strong>
            <small>{detalle}</small>
          </span>
        </button>
        {texto === undefined && (
          <Link
            to={aDireccion({ ...busqueda, categoria })}
            className={s.filtros}
            aria-label="Filtros"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M3 6h9M15 6h2M3 14h2M8 14h9"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
              />
              <circle
                cx="13.5"
                cy="6"
                r="1.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              />
              <circle
                cx="6.5"
                cy="14"
                r="1.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
              />
            </svg>
          </Link>
        )}
        <button
          type="button"
          className={s.avatar}
          data-sesion={Boolean(session)}
          onClick={() => setPerfil(true)}
          aria-label="Abrir mi perfil"
        >
          {foto ? (
            <img src={foto} alt="" />
          ) : session ? (
            (nombre.trim()[0] ?? 'C').toUpperCase()
          ) : (
            <Icon name="user" size={22} />
          )}
        </button>
      </div>
      {buscador &&
        (texto !== undefined ? (
          <PanelBusqueda inicial={texto} onCerrar={cerrarBuscador} />
        ) : (
          <BuscadorCelular inicial={{ ...busqueda, categoria }} onCerrar={cerrarBuscador} />
        ))}
      {perfil && (
        <PerfilCelular
          datos={{
            nombre: session ? nombre : undefined,
            foto,
            onSalir: () => void client.auth.signOut({ scope: 'local' }).then(cerrarPerfil),
            hazte,
            proveedor: menu,
          }}
          onCerrar={cerrarPerfil}
        />
      )}
    </>
  )
}

// ------------------------------------------------------------ Carruseles
function Fila(p: FilaInicio & { fecha: string; busqueda: Busqueda }) {
  const { esFavorito, alternar } = useFavoritos()
  return (
    <section className={s.seccion}>
      <div className={s.seccionTitulo}>
        <h2>{categoriaDe(p.categoria).libres} mañana</h2>
        <Link to={aDireccion({ ...p.busqueda, categoria: p.categoria, fecha: p.fecha })}>
          Ver todos
        </Link>
      </div>
      {p.error ? (
        <p className={s.vacio} role="alert">
          No pudimos cargar los proveedores. Revisa tu internet.
        </p>
      ) : !p.proveedores ? (
        <TarjetasCargando className={s.riel} cuantas={2} />
      ) : p.proveedores.length === 0 ? (
        <SinLibres className={s.vacio} categoria={p.categoria} />
      ) : (
        <ul className={s.riel}>
          {p.proveedores.map((x) => (
            <li key={x.service_id}>
              <ProviderCard
                name={x.name}
                business={x.business}
                detail={[x.capacity_max && `Hasta ${x.capacity_max} invitados`, x.colonia]
                  .filter(Boolean)
                  .join(' · ')}
                href={aFicha(
                  x.slug,
                  { categoria: p.categoria, fecha: p.fecha, invitados: null },
                  x.service_id,
                )}
                price={
                  x.price_from === null ? 'consultar' : formatMoney(x.price_from, { cents: false })
                }
                unit={UNIDAD[x.price_unit ?? 'fijo']}
                rating={x.rating_avg === null ? undefined : Number(x.rating_avg)}
                premium={x.premium}
                photo={x.photo ?? undefined}
                favorite={esFavorito(x.provider_id)}
                onToggleFavorite={() =>
                  alternar({ id: x.provider_id, name: x.business, photo: x.photo })
                }
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

// ------------------------------------------------------------ Búsqueda a pantalla completa
type Paso = 'que' | 'cuando' | 'cuantos'

function BuscadorCelular({ inicial, onCerrar }: { inicial: Busqueda; onCerrar: () => void }) {
  const navigate = useNavigate()
  const hoy = todayIn()
  const [datos, setDatos] = useState<Busqueda>(inicial)
  const [paso, setPaso] = useState<Paso>('que')
  const [porNombre, setPorNombre] = useState(false)
  const [mes, setMes] = useState(() => {
    const [a, m] = (inicial.fecha || hoy).split('-').map(Number)
    return { anio: a!, mes: m! - 1 }
  })
  useBloquearFondo(onCerrar)

  const dias: Record<string, DayStatus> = {}
  for (const dia of monthWeeks(mes.anio, mes.mes).flat()) {
    if (dia && toIsoDay(dia) >= hoy) dias[toIsoDay(dia)] = 'available'
  }
  const invitados = datos.invitados ?? 0
  const setInvitados = (n: number) =>
    setDatos((d) => ({ ...d, invitados: Math.min(MAX_INVITADOS, Math.max(1, n)) }))

  const buscar = () => {
    if (!datos.fecha) return setPaso('cuando')
    if (!datos.invitados) return setPaso('cuantos')
    recordarBusqueda(datos)
    navigate(aDireccion(datos))
  }

  const plegado = (p: Paso, etiqueta: string, valor: string) => (
    <button type="button" className={s.plegado} onClick={() => setPaso(p)}>
      <span>{etiqueta}</span>
      <strong>{valor}</strong>
    </button>
  )

  // RF-015 · Buscar por nombre: el mismo buscador de la computadora, a pantalla completa.
  if (porNombre) return <PanelBusqueda onCerrar={onCerrar} />

  return (
    <div className={s.capa} role="dialog" aria-modal="true" aria-label="Buscar">
      <div className={s.capaCabecera}>
        <button type="button" className={s.redondo} onClick={onCerrar} aria-label="Cerrar">
          ✕
        </button>
        <span>Buscar</span>
        <span />
      </div>
      <div className={s.pasos}>
        <button type="button" className={s.porNombre} onClick={() => setPorNombre(true)}>
          <Icon name="search" size={20} />
          <span>
            <strong>Buscar por nombre</strong>
            <small>Un salón, un negocio o un servicio</small>
          </span>
        </button>
        <p className={s.separador}>O encuentra lo que está libre en tu fecha</p>
        {paso === 'que' ? (
          <section className={s.abierto}>
            <h2>¿Qué necesitas?</h2>
            <div className={s.mosaicos}>
              {CATEGORIAS.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={datos.categoria === c.slug}
                  onClick={() => {
                    setDatos((d) => ({ ...d, categoria: c.slug }))
                    setPaso('cuando')
                  }}
                >
                  <IconoCategoria slug={c.slug} size={24} />
                  {c.nombre}
                </button>
              ))}
            </div>
          </section>
        ) : (
          plegado('que', '¿Qué necesitas?', categoriaDe(datos.categoria).nombre)
        )}

        {paso === 'cuando' ? (
          <section className={s.abierto}>
            <h2>¿Cuándo es tu fiesta?</h2>
            <Calendar
              year={mes.anio}
              month={mes.mes}
              days={dias}
              showStatus={false}
              selected={datos.fecha ? { from: datos.fecha, to: datos.fecha } : undefined}
              onMonthChange={(anio, m) => setMes({ anio, mes: m })}
              onSelect={(f) => {
                setDatos((d) => ({ ...d, fecha: f }))
                setPaso('cuantos')
              }}
            />
          </section>
        ) : (
          plegado('cuando', '¿Cuándo?', datos.fecha ? formatDayMonth(datos.fecha) : 'Elige fecha')
        )}

        {paso === 'cuantos' ? (
          <section className={s.abierto}>
            <h2>¿Cuántos invitados?</h2>
            <div className={s.contador}>
              <button
                type="button"
                aria-label="Menos invitados"
                onClick={() => setInvitados(invitados - 10)}
              >
                −
              </button>
              <label>
                <input
                  type="number"
                  inputMode="numeric"
                  aria-label="Invitados"
                  min={1}
                  max={MAX_INVITADOS}
                  value={datos.invitados ?? ''}
                  placeholder="0"
                  onChange={(e) =>
                    setDatos((d) => ({
                      ...d,
                      invitados:
                        e.target.value === ''
                          ? null
                          : Math.min(
                              MAX_INVITADOS,
                              Math.max(1, Math.trunc(Number(e.target.value))),
                            ),
                    }))
                  }
                />
                <small>personas</small>
              </label>
              <button
                type="button"
                aria-label="Más invitados"
                onClick={() => setInvitados(invitados + 10)}
              >
                +
              </button>
            </div>
            <div className={s.chips}>
              {ATAJOS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={datos.invitados === n}
                  onClick={() => setInvitados(n)}
                >
                  {n === 250 ? '250+' : n}
                </button>
              ))}
            </div>
          </section>
        ) : (
          plegado(
            'cuantos',
            '¿Cuántos invitados?',
            datos.invitados ? `${datos.invitados}` : 'Agrega',
          )
        )}
      </div>
      <div className={s.pie}>
        <button
          type="button"
          className={s.enlace}
          onClick={() => {
            setDatos({ categoria: inicial.categoria, fecha: '', invitados: null })
            setPaso('que')
          }}
        >
          Borrar todo
        </button>
        <button type="button" className={s.botonOscuro} onClick={buscar}>
          <Icon name="search" size={18} /> Buscar
        </button>
      </div>
    </div>
  )
}

/** Con una capa abierta, el fondo no se desplaza y Esc la cierra. */
function useBloquearFondo(onCerrar: () => void) {
  useEffect(() => {
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    window.addEventListener('keydown', tecla)
    return () => {
      document.body.style.overflow = antes
      window.removeEventListener('keydown', tecla)
    }
  }, [onCerrar])
}
