import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import {
  activa,
  agregarTarea,
  diasHasta,
  estadoReserva,
  faltaAnticipo,
  faltan,
  leerEventos,
  leerReservas,
  leerTareas,
  marcarTarea,
  porPagar,
  type Evento,
  type Reserva,
  type Tarea,
} from '@/features/bookings/api'
import { Marco } from '@/features/bookings/Marco'
import { leerElegidos, type Elegido } from '@/features/planner'
import s from '@/features/bookings/Reservas.module.css'
import {
  Alert,
  AvisoMovil,
  BotonMovil,
  Button,
  FilaMovil,
  HuecoPie,
  ListaMovil,
  PieMovil,
  TituloMovil,
  movil,
} from '@/shared/components'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import c from '@/features/bookings/celular.module.css'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, formatDateTime, formatMoney, todayIn, formatDays } from '@/shared/lib/formato'
import { Coordinacion } from './Coordinacion'

// Bloque A2 · RF-047 · Un evento (Figma · "12 · Un evento" y "13 · Checklist"): sus reservas, cuánto
// falta, lo reservado contra el presupuesto, el checklist y el chat del evento.

const dinero = (n: number) => formatMoney(n, { cents: false })

export function EventoPage() {
  return (
    <Marco titulo="Evento" movil>
      <UnEvento />
    </Marco>
  )
}

function UnEvento() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const [evento, setEvento] = useState<Evento | null>()
  const [reservas, setReservas] = useState<Reserva[]>([])
  const [tareas, setTareas] = useState<Tarea[]>([])
  const [elegidos, setElegidos] = useState<Elegido[]>([])
  const [nueva, setNueva] = useState('')
  const [error, setError] = useState<string>()
  const [version, setVersion] = useState(0)
  const celular = useEsCelular()

  useEffect(() => {
    let vigente = true
    Promise.all([
      leerEventos(client),
      leerReservas(client),
      leerTareas(client, id),
      leerElegidos(client, id).catch(() => [] as Elegido[]),
    ]).then(
      ([es, rs, ts, els]) => {
        if (!vigente) return
        setEvento(es.find((e) => e.id === id) ?? null)
        setReservas(rs.filter((r) => r.evento_id === id))
        setTareas(ts)
        setElegidos(els)
      },
      () => vigente && setEvento(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])

  if (evento === undefined) return <div className={s.cargando} aria-busy="true" />
  if (evento === null) return <p className={s.vacio}>No encontramos ese evento.</p>

  const vivas = reservas.filter(activa)
  const dias = evento.fecha ? diasHasta(evento.fecha, todayIn({ timeZone: evento.zona })) : null
  const abierto = evento.estado !== 'cancelado' && (dias === null || dias >= 0)
  const pendientes = elegidos.filter((e) => !e.booking_id)
  const faltantes = [
    'Salones',
    'Catering',
    'Espectáculos',
    'Mobiliario',
    'Decoración',
    'Fotografía',
    'Pastelería',
  ].filter((c) => !evento.categorias.includes(c))

  async function hacer(accion: () => Promise<void>) {
    setError(undefined)
    try {
      await accion()
      setVersion((v) => v + 1)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // Celular (Figma · Cliente · "4 · CELULAR · Mis eventos y armador · 2 Un evento"): cuánto falta,
  // lo que hay que pagar, sus servicios y lo que falta, en una sola columna.
  if (celular) {
    const listas = tareas.filter((t) => t.done_at).length
    const urgente = vivas.find((r) => faltaAnticipo(r))
    return (
      <div className={movil.pantalla}>
        <TituloMovil
          apoyo={`${evento.fecha ? formatDate(evento.fecha) : 'Sin fecha'}${evento.invitados ? `, ${evento.invitados} invitados` : ''}${dias !== null && dias >= 0 ? `. ${dias === 0 ? 'Es hoy' : faltan(dias)}` : ''}`}
        >
          {evento.nombre ?? 'Mi evento'}
        </TituloMovil>
        {error && <Alert type="error" title={error} />}
        {urgente && (
          <AvisoMovil atencion titulo={`Paga ${dinero(urgente.anticipo)} a ${urgente.proveedor}`}>
            <span>
              {urgente.anticipo_vence
                ? `Antes del ${formatDateTime(urgente.anticipo_vence, { timeZone: urgente.zona })} o la fecha se libera.`
                : 'Para dejar tu fecha segura.'}
            </span>
            <span className={c.botonAviso}>
              <BotonMovil a={`/reservas/${urgente.id}`}>Ver la reserva</BotonMovil>
            </span>
          </AvisoMovil>
        )}

        {abierto && pendientes.length > 0 && (
          <ListaMovil titulo="Por apartar">
            {pendientes.map((e) => (
              <FilaMovil
                key={e.item_id}
                imagen={e.photo ? fotoChica(e.photo) : null}
                titulo={e.service_name}
                detalle={`${e.provider_name}${e.shift_name ? `, ${e.shift_name.toLowerCase()}` : ''}`}
                extra={
                  !e.available ? 'Ya no está libre' : e.total !== null ? dinero(e.total) : undefined
                }
                a={`/eventos/${id}/servicios?ver=apartar`}
              />
            ))}
          </ListaMovil>
        )}

        <ListaMovil titulo={`Servicios, ${evento.categorias.length} de 7`}>
          {reservas.length === 0 && (
            <p className={c.nota}>Este evento todavía no tiene reservas.</p>
          )}
          {reservas.map((r) => (
            <FilaMovil
              key={r.id}
              imagen={r.foto ? fotoChica(r.foto) : null}
              titulo={r.proveedor}
              detalle={`${r.servicio}${r.turno ? `, ${r.turno.toLowerCase()}` : ''}`}
              extra={estadoReserva(r).texto}
              a={`/reservas/${r.id}`}
            />
          ))}
        </ListaMovil>

        {abierto && faltantes.length > 0 && (
          <ListaMovil titulo="Te falta">
            {faltantes.map((f) => (
              <FilaMovil
                key={f}
                titulo={f}
                accion={{ texto: 'Buscar', a: `/eventos/${id}/servicios` }}
              />
            ))}
          </ListaMovil>
        )}

        <ListaMovil titulo="Tu fiesta">
          <FilaMovil
            titulo="Checklist"
            detalle={
              tareas.length ? `${listas} de ${tareas.length} listas` : 'Arma tu lista de pendientes'
            }
            a={`/eventos/${id}/checklist`}
          />
          <FilaMovil
            titulo="Presupuesto"
            detalle={
              evento.presupuesto
                ? `${dinero(evento.reservado)} de ${dinero(evento.presupuesto)}`
                : `${dinero(evento.reservado)} reservado`
            }
            extra={evento.por_pagar > 0 ? `Por pagar ${dinero(evento.por_pagar)}` : undefined}
          />
          <FilaMovil titulo="Mensajes" detalle="Tus chats con los proveedores" a="/mensajes" />
        </ListaMovil>
        <Coordinacion key={id} evento={id} />

        {abierto && (
          <>
            <HuecoPie />
            <PieMovil>
              <BotonMovil a={`/eventos/${id}/servicios`}>Agregar servicio</BotonMovil>
            </PieMovil>
          </>
        )}
      </div>
    )
  }

  return (
    <>
      <p className={s.migas}>
        <Link to="/cuenta/eventos">Mis eventos</Link> / {evento.nombre ?? 'Mi evento'}
      </p>
      <header className={s.encabezado}>
        <div>
          <h1>{evento.nombre ?? 'Mi evento'}</h1>
          <p className={s.atenuado}>
            {evento.fecha ? formatDate(evento.fecha) : 'Sin fecha'}
            {evento.invitados ? ` · ${evento.invitados} invitados` : ''} · horas del lugar del
            evento
          </p>
        </div>
        {abierto && (
          <Link to={`/eventos/${id}/servicios`} className={s.boton}>
            Agregar servicio
          </Link>
        )}
      </header>
      {error && <Alert type="error" title={error} />}

      <div className={s.dos}>
        <div className={s.columna}>
          {/* RF-027 · Lo que se agregó al evento pero todavía no se aparta. */}
          {abierto && pendientes.length > 0 && (
            <section className={s.evento} aria-labelledby="por-apartar">
              <div className={s.eventoCab}>
                <div>
                  <h2 id="por-apartar">Por apartar</h2>
                  <p>Los elegiste, pero la fecha todavía no está reservada.</p>
                </div>
                <Link
                  to={`/eventos/${id}/servicios?ver=apartar`}
                  className={s.boton}
                  data-tipo="oscuro"
                >
                  Revisar y apartar
                </Link>
              </div>
              <ul className={s.reservas}>
                {pendientes.map((e) => (
                  <li key={e.item_id} className={s.reserva}>
                    {e.photo ? (
                      <img className={s.foto} src={fotoChica(e.photo)} alt="" loading="lazy" />
                    ) : (
                      <span className={s.foto} />
                    )}
                    <div className={s.reservaTexto}>
                      <span className={s.titulo}>
                        <strong>{e.service_name}</strong>
                        {!e.available && (
                          <span className={s.estado} data-tono="parado">
                            Ya no está libre
                          </span>
                        )}
                      </span>
                      <span>
                        {e.provider_name}
                        {e.shift_name ? ` · ${e.shift_name.toLowerCase()}` : ''}
                      </span>
                      {e.total !== null && <b>{dinero(e.total)}</b>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className={s.evento} aria-labelledby="servicios-reservados">
            <div className={s.eventoCab}>
              <div>
                <h2 id="servicios-reservados">Servicios reservados</h2>
                <p>
                  {evento.categorias.length} de 7 categorías
                  {faltantes.length ? ` · faltan ${faltantes.join(', ').toLowerCase()}` : ''}
                </p>
              </div>
            </div>
            {reservas.length === 0 ? (
              <p className={s.nota} style={{ marginTop: 12 }}>
                Este evento todavía no tiene reservas.
              </p>
            ) : (
              <ul className={s.reservas}>
                {reservas.map((r) => {
                  const est = estadoReserva(r)
                  return (
                    <li key={r.id} className={s.reserva}>
                      {r.foto ? (
                        <img className={s.foto} src={fotoChica(r.foto)} alt="" loading="lazy" />
                      ) : (
                        <span className={s.foto} />
                      )}
                      <div className={s.reservaTexto}>
                        <span className={s.titulo}>
                          <strong>{r.proveedor}</strong>
                          <span className={s.estado} data-tono={est.tono}>
                            {est.texto}
                          </span>
                        </span>
                        <span>
                          {r.servicio} · {formatDays(r.dia, r.dias)}
                          {r.turno ? ` · ${r.turno.toLowerCase()}` : ''}
                        </span>
                        <b>
                          {dinero(r.total)}
                          {porPagar(r) > 0 ? ` · por pagar ${dinero(porPagar(r))}` : ''}
                        </b>
                      </div>
                      <Link to={`/reservas/${r.id}`} className={s.boton}>
                        Ver detalle
                      </Link>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className={s.tarjeta} aria-labelledby="checklist">
            <h2 id="checklist">
              Checklist · {tareas.filter((t) => t.done_at).length} de {tareas.length} listas
            </h2>
            {/* RF-028 · El checklist completo: plantilla por tipo de fiesta, fechas y avisos. */}
            <Link to={`/eventos/${id}/checklist`} className={s.boton}>
              {tareas.length ? 'Ver checklist completo' : 'Armar mi checklist'}
            </Link>
            {tareas.length > 0 && (
              <ul className={s.tareas}>
                {tareas.map((t) => (
                  <li key={t.id} data-lista={!!t.done_at}>
                    <input
                      type="checkbox"
                      checked={!!t.done_at}
                      aria-label={t.title}
                      onChange={(e) =>
                        void hacer(() => marcarTarea(client, t.id, e.target.checked))
                      }
                    />
                    <span>{t.title}</span>
                  </li>
                ))}
              </ul>
            )}
            <form
              className={s.nueva}
              onSubmit={(e) => {
                e.preventDefault()
                if (nueva.trim().length < 3) return
                void hacer(async () => {
                  await agregarTarea(client, id, nueva.trim())
                  setNueva('')
                })
              }}
            >
              <input
                value={nueva}
                maxLength={120}
                placeholder="Nueva tarea, como “Elegir el pastel”"
                aria-label="Nueva tarea"
                onChange={(e) => setNueva(e.target.value)}
              />
              <Button type="submit" variant="secondary" disabled={nueva.trim().length < 3}>
                Agregar
              </Button>
            </form>
          </section>
        </div>

        <aside className={s.columna}>
          {dias !== null && dias >= 0 && (
            <section className={s.tarjeta} aria-label="Cuánto falta">
              <span className={s.etiqueta}>FALTAN</span>
              <strong className={s.grande}>
                {dias === 0 ? 'Hoy' : faltan(dias).replace('Faltan ', '')}
              </strong>
              <p className={s.nota}>
                {formatDate(evento.fecha!)}, hora del lugar del evento.
                {faltantes.length ? ` Te faltan ${faltantes.join(', ').toLowerCase()}.` : ''}
              </p>
            </section>
          )}
          <section className={s.tarjeta} aria-labelledby="presupuesto">
            <h2 id="presupuesto">Presupuesto</h2>
            <dl className={s.filas}>
              {vivas.map((r) => (
                <div key={r.id}>
                  <dt>{r.proveedor}</dt>
                  <dd>{dinero(r.total)}</dd>
                </div>
              ))}
            </dl>
            <div className={s.total}>
              <span>
                {evento.presupuesto ? `Reservado de ${dinero(evento.presupuesto)}` : 'Reservado'}
              </span>
              <strong>{dinero(evento.reservado)}</strong>
            </div>
            <p className={s.nota}>
              {evento.presupuesto
                ? `Te quedan ${dinero(Math.max(0, evento.presupuesto - evento.reservado))} de tu presupuesto. `
                : ''}
              Por pagar: {dinero(evento.por_pagar)}.
            </p>
          </section>
          <Coordinacion key={id} evento={id} />
          <div className={s.aviso}>
            <strong>Chat del evento</strong>
            <span>
              Tus conversaciones con los proveedores de este evento, en un solo lugar. El teléfono
              de cada uno se ve al pagar su anticipo. <Link to="/mensajes">Ir a mensajes</Link>
            </span>
          </div>
        </aside>
      </div>
    </>
  )
}
