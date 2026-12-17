import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { diasHasta, faltan, leerEventos, type Evento } from '@/features/bookings/api'
import { Marco } from '@/features/bookings/Marco'
import s from '@/features/bookings/Reservas.module.css'
import {
  Alert,
  BotonMovil,
  FilaMovil,
  ListaMovil,
  Pastillas,
  VacioMovil,
  movil,
} from '@/shared/components'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { formatDate, formatMoney, todayIn } from '@/shared/lib/formato'

// Bloque A2 · RF-047 · Mis eventos (Figma · "11 · Mis eventos"). Toda reserva pertenece a un evento:
// aquí se ve cuánto falta, el checklist, lo reservado contra el presupuesto y los servicios.

const dinero = (n: number) => formatMoney(n, { cents: false })
const CATEGORIAS = [
  'Salones',
  'Catering',
  'Espectáculos',
  'Mobiliario',
  'Decoración',
  'Fotografía',
  'Pastelería',
]

export function MisEventosPage() {
  return (
    <Marco titulo="Mis eventos" movil>
      <MisEventos />
    </Marco>
  )
}

function MisEventos() {
  const { client } = useAuth()
  const [lista, setLista] = useState<Evento[]>()
  const [error, setError] = useState(false)
  const [pasados, setPasados] = useState(false)
  const [hoy] = useState(() => todayIn())
  const celular = useEsCelular()

  useEffect(() => {
    let vigente = true
    leerEventos(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const yaPaso = (e: Evento) => e.estado === 'pasado' || (!!e.fecha && diasHasta(e.fecha, hoy) < 0)
  const proximos = (lista ?? []).filter((e) => !yaPaso(e) && e.estado !== 'cancelado')
  const viejos = (lista ?? []).filter(yaPaso)
  const visibles = pasados ? viejos : proximos

  // Celular (Figma · Cliente · "4 · CELULAR · Mis eventos y armador · 1 Mis eventos"): una lista
  // con lo que sigue de cada fiesta; el detalle, a un toque.
  if (celular)
    return (
      <div className={movil.pantalla}>
        {error && <Alert type="error" title="No pudimos cargar tus eventos." />}
        <Pastillas
          etiqueta="Filtrar eventos"
          valor={pasados ? 'pasados' : 'proximos'}
          onCambio={(v) => setPasados(v === 'pasados')}
          opciones={[
            { valor: 'proximos', texto: 'Próximos' },
            { valor: 'pasados', texto: 'Pasados' },
          ]}
        />
        {!lista && !error ? null : visibles.length === 0 ? (
          <VacioMovil
            titulo={pasados ? 'Todavía no tienes eventos pasados' : 'Todavía no tienes eventos'}
            acciones={
              <>
                <BotonMovil a="/">Buscar servicios</BotonMovil>
                <BotonMovil a="/armar" secundario>
                  Armar mi fiesta
                </BotonMovil>
              </>
            }
          >
            Se crea uno al apartar tu primer servicio, o al armar tu fiesta completa.
          </VacioMovil>
        ) : (
          <ListaMovil>
            {visibles.map((e) => {
              const dias = e.fecha ? diasHasta(e.fecha, todayIn({ timeZone: e.zona })) : null
              const servicios = `${e.reservas} ${e.reservas === 1 ? 'servicio reservado' : 'servicios reservados'}`
              return (
                <FilaMovil
                  key={e.id}
                  titulo={e.nombre ?? 'Mi evento'}
                  detalle={[
                    e.fecha ? formatDate(e.fecha) : 'Sin fecha',
                    e.invitados && `${e.invitados} invitados`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  extra={
                    e.estado === 'borrador'
                      ? 'A medio armar'
                      : e.por_pagar > 0
                        ? `Falta pagar ${dinero(e.por_pagar)}`
                        : dias !== null && dias >= 0
                          ? `${servicios}, ${faltan(dias).toLowerCase()}`
                          : servicios
                  }
                  a={e.estado === 'borrador' ? `/armar/${e.id}` : `/eventos/${e.id}`}
                />
              )
            })}
          </ListaMovil>
        )}
      </div>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Mis eventos</h1>
          <p className={s.atenuado}>
            Tus fiestas, con cuánto falta, su checklist, su presupuesto y sus servicios.
          </p>
        </div>
        <Link to="/buscar" className={s.boton} data-tipo="oscuro">
          Buscar servicios
        </Link>
      </header>
      {error && <Alert type="error" title="No pudimos cargar tus eventos." />}
      <div className={s.pestanas} role="group" aria-label="Filtrar eventos">
        <button type="button" aria-pressed={!pasados} onClick={() => setPasados(false)}>
          Próximos<small>{proximos.length}</small>
        </button>
        <button type="button" aria-pressed={pasados} onClick={() => setPasados(true)}>
          Pasados<small>{viejos.length}</small>
        </button>
      </div>

      {!lista && !error ? (
        <div className={s.cargando} aria-busy="true" />
      ) : visibles.length === 0 ? (
        <p className={s.vacio}>
          {pasados
            ? 'Todavía no tienes eventos pasados.'
            : 'Todavía no tienes eventos. Se crea uno al apartar tu primer servicio.'}
        </p>
      ) : (
        <div className={s.rejilla}>
          {visibles.map((e) => {
            const dias = e.fecha ? diasHasta(e.fecha, todayIn({ timeZone: e.zona })) : null
            return (
              <section key={e.id} className={s.tarjeta} aria-label={e.nombre ?? 'Mi evento'}>
                <div className={s.eventoCab}>
                  <div>
                    <h2>{e.nombre ?? 'Mi evento'}</h2>
                    <p>
                      {e.fecha ? formatDate(e.fecha) : 'Sin fecha'}
                      {e.invitados ? ` · ${e.invitados} invitados` : ''}
                    </p>
                  </div>
                  {dias !== null && <span className={s.estado}>{faltan(dias)}</span>}
                </div>
                <div className={s.progreso}>
                  <div>
                    <strong>Checklist</strong>
                    <span>
                      {e.tareas_listas} de {e.tareas} listas
                    </span>
                  </div>
                  <div className={s.barra}>
                    <span
                      style={{ width: `${e.tareas ? (e.tareas_listas / e.tareas) * 100 : 0}%` }}
                    />
                  </div>
                </div>
                <div className={s.progreso}>
                  <div>
                    <strong>Presupuesto</strong>
                    <span>
                      {dinero(e.reservado)}
                      {e.presupuesto ? ` de ${dinero(e.presupuesto)}` : ' reservado'}
                    </span>
                  </div>
                  {e.presupuesto ? (
                    <div className={s.barra}>
                      <span
                        style={{ width: `${Math.min(100, (e.reservado / e.presupuesto) * 100)}%` }}
                      />
                    </div>
                  ) : null}
                </div>
                <ul className={s.categorias} aria-label="Servicios">
                  {CATEGORIAS.map((c) => (
                    <li key={c} data-lista={e.categorias.includes(c)}>
                      {c}
                    </li>
                  ))}
                </ul>
                <div className={s.acciones}>
                  <Link to={`/eventos/${e.id}`} className={s.boton} data-tipo="oscuro">
                    Ver evento
                  </Link>
                  <Link to="/reservas" className={s.boton}>
                    Ver reservas
                  </Link>
                  {/* RF-030 · Lo que quedó a medio armar se retoma en el Armador. */}
                  <Link
                    to={e.estado === 'borrador' ? `/armar/${e.id}` : `/eventos/${e.id}/servicios`}
                    className={s.boton}
                  >
                    {e.estado === 'borrador' ? 'Seguir armando' : 'Agregar servicios'}
                  </Link>
                </div>
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}
