import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { useFavoritos } from '@/features/favorites'
import { Alert, Button, ProviderCard } from '@/shared/components'
import { formatDate, formatDayMonth, formatMoney } from '@/shared/lib/formato'
import { buscar, type FechaCercana, type Resultado } from './api'
import { BarraFiltros } from './BarraFiltros'
import { Buscador } from './Buscador'
import {
  aDireccion,
  aFicha,
  categoriaDe,
  leerBusqueda,
  recordarBusqueda,
  sumarDias,
  type Busqueda,
} from './busqueda'
import {
  aplicarFiltros,
  conFiltros,
  cuantosFiltros,
  leerFiltros,
  SIN_FILTROS,
  type Filtros,
  type Posicion,
} from './filtros'
import estilosFiltros from './filtros.module.css'
import { Encabezado, Pestanas } from './Marco'
import { ResultadosTexto } from './ResultadosTexto'
import { BusquedaArriba } from './inicio/InicioCelular'
import s from './search.module.css'

// RF-013 · Resultados: solo proveedores libres en la fecha y con cupo.
// RF-016 y RF-017 · Sobre esa lista se filtra y se ordena (ver `filtros.ts`).
// Figma: "Resultados · lista" y "Resultados · sin disponibilidad (±2 días)".

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

type Estado = {
  clave: string
  categoria: string
  datos?: { proveedores: Resultado[]; cercanas: FechaCercana[] }
}

export function ResultadosPage() {
  const [parametros] = useSearchParams()
  const busqueda = leerBusqueda(parametros)
  // Sin invitados (al venir de una categoría) se enseña todo lo libre de ese día.
  const completa = Boolean(busqueda.fecha)
  // RF-015 · Con `q` en la dirección se busca por nombre o palabra, sin fecha.
  const texto = parametros.get('q')?.trim().replace(/\s+/g, ' ')
  if (texto !== undefined) {
    return (
      <div className={s.pagina}>
        <Encabezado celular={{ oculto: true }} />
        <div className={s.arribaCelular}>
          <BusquedaArriba busqueda={busqueda} categoria={busqueda.categoria} texto={texto} />
        </div>
        <main className={s.principal}>
          <ResultadosTexto texto={texto} />
        </main>
        <Pestanas />
      </div>
    )
  }

  return (
    <div className={s.pagina}>
      <Encabezado celular={{ oculto: true }} />
      {/* En celular, arriba la misma búsqueda en píldora del inicio (diseño propio). */}
      <div className={s.arribaCelular}>
        <BusquedaArriba busqueda={busqueda} categoria={busqueda.categoria} />
      </div>
      <main className={s.principal}>
        <div className={s.cabecera}>
          {/* La clave reinicia el formulario cuando cambia la dirección. */}
          <div className={s.soloEscritorio}>
            <Buscador
              key={`formulario-${aDireccion(busqueda)}`}
              inicial={parametros.size ? busqueda : undefined}
            />
          </div>
          {completa && <Resultados busqueda={busqueda} />}
        </div>
        {!completa && (
          <p className={s.mensaje}>
            Elige la fecha y el número de invitados para ver quién está libre.
          </p>
        )}
      </main>
      <Pestanas />
    </div>
  )
}

function Resultados({ busqueda }: { busqueda: Busqueda }) {
  const { client } = useAuth()
  const { esFavorito, alternar } = useFavoritos()
  const [parametros, setParametros] = useSearchParams()
  const filtros = leerFiltros(parametros)
  const cambiarFiltros = (nuevos: Filtros) =>
    setParametros(conFiltros(parametros, nuevos), { replace: true, preventScrollReset: true })
  const [ubicacion, setUbicacion] = useState<Posicion | 'sin permiso'>()
  const [intento, setIntento] = useState(0)
  const clave = `${aDireccion(busqueda)}#${intento}`
  const [estado, setEstado] = useState<Estado>()
  const { categoria, fecha, invitados } = busqueda

  useEffect(() => {
    let activo = true
    const pedida = { categoria, fecha, invitados }
    recordarBusqueda(pedida)
    buscar(client, pedida).then(
      (datos) => activo && setEstado({ clave, categoria, datos }),
      () => activo && setEstado({ clave, categoria }),
    )
    return () => {
      activo = false
    }
  }, [client, categoria, fecha, invitados, clave])

  // RF-017 · "Más cercanos" necesita saber dónde está la persona; se pide solo al elegirlo.
  const pideCercanos = filtros.orden === 'cercanos'
  useEffect(() => {
    if (!pideCercanos || ubicacion || !navigator.geolocation) return
    let activo = true
    navigator.geolocation.getCurrentPosition(
      (p) => activo && setUbicacion({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => activo && setUbicacion('sin permiso'),
      { maximumAge: 600_000, timeout: 10_000 },
    )
    return () => {
      activo = false
    }
  }, [pideCercanos, ubicacion])

  // Al cambiar de fecha se deja a la vista la lista anterior (atenuada) mientras llega la nueva,
  // para que la página no se vacíe y vuelva a armarse.
  const cargando = estado?.clave !== clave
  const actual = !cargando || (estado?.datos && estado.categoria === categoria) ? estado : undefined

  if (!actual) {
    return (
      <p className={s.mensaje} role="status">
        Buscando quién está libre…
      </p>
    )
  }
  if (!actual.datos) {
    return (
      <div className={s.mensaje}>
        <Alert type="error" title="No pudimos buscar">
          Revisa tu internet y vuelve a intentarlo.
        </Alert>
        <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
          Reintentar
        </Button>
      </div>
    )
  }

  const { proveedores: libresHoy, cercanas } = actual.datos
  const posicion = typeof ubicacion === 'object' ? ubicacion : null
  const proveedores = aplicarFiltros(libresHoy, filtros, posicion)
  const filtrado = cuantosFiltros(filtros) > 0
  const unidad = UNIDAD[libresHoy.find((p) => p.price_unit)?.price_unit ?? 'fijo']
  const { nombre, libres } = categoriaDe(categoria)
  const hayCercanas = cercanas.some((c) => c.free_count > 0 && c.day !== fecha)

  return (
    <>
      <Fechas busqueda={busqueda} cercanas={cercanas} filtros={filtros} />
      <section className={s.resultados} aria-labelledby="titulo-resultados" aria-busy={cargando}>
        <div className={s.titulo}>
          <h1 id="titulo-resultados">
            {libresHoy.length
              ? `${libres} el ${formatDayMonth(fecha)}`
              : `${nombre}: nada libre el ${formatDate(fecha)}`}
          </h1>
          <p role="status">
            {proveedores.length} {proveedores.length === 1 ? 'resultado' : 'resultados'}
          </p>
        </div>

        {libresHoy.length > 0 && (
          <BarraFiltros
            proveedores={libresHoy}
            filtros={filtros}
            unidad={unidad}
            onCambiar={cambiarFiltros}
          />
        )}
        {pideCercanos && (ubicacion === 'sin permiso' || !navigator.geolocation) && (
          <div className={estilosFiltros.aviso}>
            <Alert type="warning" title="No pudimos saber dónde estás">
              Permite la ubicación en tu navegador para ordenar por cercanía. Mientras, se muestran
              por relevancia.
            </Alert>
          </div>
        )}

        {proveedores.length ? (
          // La clave cambia con cada lista nueva (otra fecha, otro filtro u orden): así las tarjetas
          // vuelven a entrar una tras otra.
          <ul
            className={s.rejilla}
            key={`${actual.clave}|${conFiltros(new URLSearchParams(), filtros)}`}
          >
            {proveedores.map((p, i) => (
              <li key={p.service_id} style={{ '--i': Math.min(i, 9) } as CSSProperties}>
                <ProviderCard
                  name={p.name}
                  business={p.business}
                  detail={[p.capacity_max && `Hasta ${p.capacity_max} invitados`, p.colonia]
                    .filter(Boolean)
                    .join(' · ')}
                  href={aFicha(p.slug, busqueda, p.service_id)}
                  price={
                    p.price_from === null
                      ? 'consultar'
                      : formatMoney(p.price_from, { cents: false })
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
        ) : libresHoy.length ? (
          <div className={s.vacio}>
            <h2>Ningún resultado con esos filtros</h2>
            <p>Hay {libresHoy.length} libres ese día. Prueba quitar algún filtro.</p>
            {filtrado && (
              <Button
                variant="secondary"
                onClick={() => cambiarFiltros({ ...SIN_FILTROS, orden: filtros.orden })}
              >
                Quitar filtros
              </Button>
            )}
          </div>
        ) : (
          <div className={s.vacio}>
            <h2>
              {hayCercanas
                ? 'Ese día no hay lugar, pero hay opciones cerca'
                : 'No encontramos opciones libres'}
            </h2>
            <p>
              {hayCercanas
                ? 'Prueba una de las fechas cercanas de arriba.'
                : `Prueba otra fecha, menos invitados u otro tipo de servicio.`}
            </p>
            <Link to="/">Ir al inicio</Link>
          </div>
        )}
      </section>
    </>
  )
}

/** RF-013 · "¿Considerarías 2 días antes o después?". */
function Fechas({
  busqueda,
  cercanas,
  filtros,
}: {
  busqueda: Busqueda
  cercanas: FechaCercana[]
  filtros: Filtros
}) {
  // Al cambiar de día se conservan los filtros.
  const conLosFiltros = (direccion: string) => {
    const [ruta, consulta] = direccion.split('?')
    return `${ruta}?${conFiltros(new URLSearchParams(consulta), filtros)}`
  }
  const manana = sumarDias(busqueda.fecha, 1)
  const lista = useRef<HTMLUListElement>(null)

  // En celular las fechas no caben: se deja a la vista la elegida.
  useEffect(() => {
    const ul = lista.current
    const elegida = ul?.querySelector<HTMLElement>('[aria-current="date"]')
    if (ul && elegida)
      ul.scrollLeft = elegida.offsetLeft - (ul.clientWidth - elegida.offsetWidth) / 2
  }, [busqueda.fecha, cercanas])

  // Al llegar las fechas de otro día la fila se recorre: cada pastilla se desliza desde donde
  // estaba y las nuevas aparecen, en vez de saltar de golpe.
  const antes = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    const ul = lista.current
    if (!ul) return
    const quieto =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    const ahora = new Map<string, number>()
    for (const li of ul.querySelectorAll<HTMLElement>('li[data-dia]')) {
      const dia = li.dataset.dia ?? ''
      ahora.set(dia, li.offsetLeft)
      if (quieto || typeof li.animate !== 'function' || !antes.current.size) continue
      const previa = antes.current.get(dia)
      const opciones = { duration: 380, easing: 'cubic-bezier(0.2, 0, 0, 1)' }
      if (previa === undefined) {
        li.animate(
          [
            { opacity: 0, transform: 'scale(0.9)' },
            { opacity: 1, transform: 'none' },
          ],
          opciones,
        )
      } else if (previa !== li.offsetLeft) {
        li.animate(
          [{ transform: `translateX(${previa - li.offsetLeft}px)` }, { transform: 'none' }],
          opciones,
        )
      }
    }
    antes.current = ahora
  }, [cercanas])

  return (
    <nav className={s.fechas} aria-label="Fechas cercanas">
      <span>Fechas cercanas</span>
      <ul ref={lista}>
        {cercanas.map((c) => {
          const actual = c.day === busqueda.fecha
          const corta = new Intl.DateTimeFormat('es-MX', {
            weekday: 'short',
            day: 'numeric',
            timeZone: 'UTC',
          })
            .format(new Date(`${c.day}T12:00:00Z`))
            .replace(/[.,]/g, '')
          const contenido = (
            <>
              <strong>{corta}</strong> {c.free_count} {c.free_count === 1 ? 'libre' : 'libres'}
            </>
          )
          return (
            <li key={c.day} data-dia={c.day} data-siguiente={c.day === manana || undefined}>
              {actual || c.free_count === 0 ? (
                <span className={s.fecha} aria-current={actual ? 'date' : undefined}>
                  {contenido}
                </span>
              ) : (
                <Link
                  className={s.fecha}
                  to={conLosFiltros(aDireccion({ ...busqueda, fecha: c.day }))}
                  preventScrollReset
                  aria-label={`${formatDate(c.day)}, ${c.free_count} libres`}
                >
                  {contenido}
                </Link>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
