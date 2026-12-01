import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, AppHeader, BottomNav, Button, ProviderCard } from '@/shared/components'
import { formatDate, formatDayMonth, formatMoney } from '@/shared/lib/formato'
import { buscar, type FechaCercana, type Resultado } from './api'
import { Buscador } from './Buscador'
import {
  aDireccion,
  categoriaDe,
  leerBusqueda,
  recordarBusqueda,
  sumarDias,
  type Busqueda,
} from './busqueda'
import s from './search.module.css'

// RF-013 · Resultados: solo proveedores libres en la fecha y con cupo.
// Figma: "Resultados · lista" y "Resultados · sin disponibilidad (±2 días)".

const ENLACES = [
  { label: 'Explorar', href: '/', active: true },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

type Estado = {
  clave: string
  datos?: { proveedores: Resultado[]; cercanas: FechaCercana[] }
}

export function ResultadosPage() {
  const [parametros] = useSearchParams()
  const busqueda = leerBusqueda(parametros)
  const completa = Boolean(busqueda.fecha && busqueda.invitados)

  return (
    <div className={s.pagina}>
      <AppHeader links={ENLACES} />
      <main className={s.principal}>
        <div className={s.cabecera}>
          {/* La clave reinicia el formulario cuando cambia la dirección. */}
          <Buscador
            key={`formulario-${aDireccion(busqueda)}`}
            inicial={parametros.size ? busqueda : undefined}
          />
          {completa && <Resultados key={`lista-${aDireccion(busqueda)}`} busqueda={busqueda} />}
        </div>
        {!completa && (
          <p className={s.mensaje}>
            Elige la fecha y el número de invitados para ver quién está libre.
          </p>
        )}
      </main>
      <BottomNav
        tabs={[
          { label: 'Explorar', href: '/', icon: 'search', active: true },
          { label: 'Favoritos', href: '/favoritos', icon: 'heart' },
          { label: 'Reservas', href: '/reservas', icon: 'calendar' },
          { label: 'Perfil', href: '/cuenta', icon: 'user' },
        ]}
      />
    </div>
  )
}

function Resultados({ busqueda }: { busqueda: Busqueda }) {
  const { client } = useAuth()
  const [intento, setIntento] = useState(0)
  const clave = `${aDireccion(busqueda)}#${intento}`
  const [estado, setEstado] = useState<Estado>()
  const { categoria, fecha, invitados } = busqueda

  useEffect(() => {
    let activo = true
    const pedida = { categoria, fecha, invitados }
    recordarBusqueda(pedida)
    buscar(client, pedida).then(
      (datos) => activo && setEstado({ clave, datos }),
      () => activo && setEstado({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, categoria, fecha, invitados, clave])

  const actual = estado?.clave === clave ? estado : undefined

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

  const { proveedores, cercanas } = actual.datos
  const { nombre, libres } = categoriaDe(categoria)
  const hayCercanas = cercanas.some((c) => c.free_count > 0 && c.day !== fecha)

  return (
    <>
      <Fechas busqueda={busqueda} cercanas={cercanas} />
      <section className={s.resultados} aria-labelledby="titulo-resultados">
        <div className={s.titulo}>
          <h1 id="titulo-resultados">
            {proveedores.length
              ? `${libres} el ${formatDayMonth(fecha)}`
              : `${nombre}: nada libre el ${formatDate(fecha)}`}
          </h1>
          <p role="status">
            {proveedores.length} {proveedores.length === 1 ? 'resultado' : 'resultados'}
          </p>
        </div>

        {proveedores.length ? (
          <ul className={s.rejilla}>
            {proveedores.map((p) => (
              <li key={p.provider_id}>
                <ProviderCard
                  name={p.name}
                  detail={[p.capacity_max && `Hasta ${p.capacity_max} invitados`, p.colonia]
                    .filter(Boolean)
                    .join(' · ')}
                  href={`/proveedor/${p.slug}`}
                  price={
                    p.price_from === null
                      ? 'consultar'
                      : formatMoney(p.price_from, { cents: false })
                  }
                  unit={UNIDAD[p.price_unit ?? 'fijo']}
                  rating={p.rating_avg === null ? undefined : Number(p.rating_avg)}
                  premium={p.premium}
                />
              </li>
            ))}
          </ul>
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
function Fechas({ busqueda, cercanas }: { busqueda: Busqueda; cercanas: FechaCercana[] }) {
  const manana = sumarDias(busqueda.fecha, 1)
  const lista = useRef<HTMLUListElement>(null)

  // En celular las fechas no caben: se deja a la vista la elegida.
  useEffect(() => {
    const ul = lista.current
    const elegida = ul?.querySelector<HTMLElement>('[aria-current="date"]')
    if (ul && elegida)
      ul.scrollLeft = elegida.offsetLeft - (ul.clientWidth - elegida.offsetWidth) / 2
  }, [])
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
            <li key={c.day} data-siguiente={c.day === manana || undefined}>
              {actual || c.free_count === 0 ? (
                <span className={s.fecha} aria-current={actual ? 'date' : undefined}>
                  {contenido}
                </span>
              ) : (
                <Link
                  className={s.fecha}
                  to={aDireccion({ ...busqueda, fecha: c.day })}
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
