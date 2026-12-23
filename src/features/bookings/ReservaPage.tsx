import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDateLong, formatDateTime, formatMoney, formatDays } from '@/shared/lib/formato'
import {
  activa,
  estadoReserva,
  extrasDeReserva,
  faltaAnticipo,
  leerReservas,
  nombreExtra,
  pagaTodo,
  responderCambio,
  porPagar,
  totalExtras,
  type ExtraReservado,
  type Reserva,
} from './api'
import { Marco } from './Marco'
import s from './Reservas.module.css'
import { ReservaCelular } from './ReservaCelular'
import {
  proveedorCancelaHasta,
  puedeCancelar,
  quienCancelo,
  seCobroTodo,
  textoCancelada,
  textoDevolucion,
  yaEmpezo,
} from './plazos'
import { TuResena } from './TuResena'
import { useMisResenas } from './useMisResenas'
import { useEsCelular } from '@/shared/lib/useEsCelular'

// Bloque A2 · Detalle de una reserva (Figma · "2 · Detalle de reserva" y "2b"). Un solo diseño para
// todos los estados: arriba a la derecha siempre se ve lo que falta pagar y los botones cambian
// según el estado. El contacto del proveedor solo aparece con el anticipo pagado (anti-fuga).

const dinero = (n: number) => formatMoney(n, { cents: false })

type Paso = { titulo: string; detalle: string; estado: 'hecho' | 'actual' | 'pendiente' }

function pasosDe(r: Reserva): Paso[] {
  const z = { timeZone: r.zona }
  const pagoAnticipo = !!r.anticipo_pagado_el
  const pagada = r.status === 'pagada' || r.status === 'completada'
  const hastaCuando = proveedorCancelaHasta(r)
  const ventana = hastaCuando?.getTime() ?? null
  // Regla P05 · Evento de último momento: el saldo se paga junto con el anticipo (no hay paso aparte).
  const todo = pagaTodo(r)
  const pasos: Paso[] = [
    {
      titulo: 'Apartaste la fecha',
      detalle: `${formatDateTime(r.creada, z)} · ${
        r.status === 'esperando_pago'
          ? 'se confirma en cuanto llegue tu pago'
          : 'quedó confirmada al instante'
      }`,
      estado: 'hecho',
    },
    {
      titulo: pagoAnticipo
        ? `${todo ? 'Pago total' : 'Anticipo pagado'} · ${dinero(r.anticipo)}`
        : `${todo ? 'Pagas el total' : 'Pagas el anticipo'} · ${dinero(r.anticipo)}`,
      detalle: pagoAnticipo
        ? formatDateTime(r.anticipo_pagado_el!, z)
        : r.anticipo_vence
          ? `Antes del ${formatDateTime(r.anticipo_vence, z)} o la fecha se libera`
          : 'Antes de tu evento',
      estado: pagoAnticipo ? 'hecho' : 'actual',
    },
    {
      titulo: 'El proveedor puede cancelar sin costo',
      detalle: hastaCuando
        ? `Hasta el ${formatDateTime(hastaCuando, z)}. Si cancela, te devolvemos todo.`
        : 'Durante las 24 horas siguientes a tu pago',
      estado: ventana && ventana < Date.now() ? 'hecho' : pagoAnticipo ? 'actual' : 'pendiente',
    },
    {
      titulo: pagada
        ? `Saldo pagado · ${dinero(r.total - r.anticipo)}`
        : `Pago del saldo · ${dinero(porPagar(r) - (pagoAnticipo ? 0 : r.anticipo))}`,
      detalle: pagada
        ? 'Ya no debes nada'
        : r.saldo_vence
          ? `Antes del ${formatDateTime(r.saldo_vence, z)} (${r.saldo_dias} ${r.saldo_dias === 1 ? 'día' : 'días'} antes del evento, lo fijó el proveedor)`
          : 'Antes de tu evento',
      estado: pagada
        ? 'hecho'
        : pagoAnticipo && ventana !== null && ventana < Date.now()
          ? 'actual'
          : 'pendiente',
    },
    {
      titulo: 'Tu evento',
      detalle: `${r.dias > 1 ? formatDays(r.dia, r.dias) : formatDateLong(r.dia)}${r.turno ? ` · ${r.turno.toLowerCase()}` : ''}`,
      estado: r.status === 'completada' ? 'hecho' : 'pendiente',
    },
  ]
  return todo
    ? pasos.filter((p) => !p.titulo.includes('saldo') && !p.titulo.includes('Saldo'))
    : pasos
}

export function ReservaPage() {
  return (
    <Marco activo="/reservas" titulo="Reserva" movil>
      <Detalle />
    </Marco>
  )
}

function Detalle() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
  // El aviso es de lo que se acaba de hacer: al recargar ya no se repite.
  useEffect(() => {
    if (aviso) window.history.replaceState({ ...window.history.state, usr: null }, '')
  }, [aviso])
  const [r, setR] = useState<Reserva | null>()
  const [extras, setExtras] = useState<ExtraReservado[]>([])
  const [version, setVersion] = useState(0)
  const [ahora] = useState(() => Date.now())
  const celular = useEsCelular()
  const mia = useMisResenas().get(id)

  useEffect(() => {
    let vigente = true
    leerReservas(client).then(
      (l) => vigente && setR(l.find((x) => x.id === id) ?? null),
      () => vigente && setR(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id, version])

  useEffect(() => {
    let vigente = true
    extrasDeReserva(client, id).then(
      (l) => vigente && setExtras(l),
      // Si falla, el total se ve en un solo renglón, como siempre.
      () => vigente && setExtras([]),
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null) return <p className={s.vacio}>No encontramos esa reserva.</p>

  if (celular)
    return (
      <ReservaCelular
        r={r}
        aviso={aviso}
        ahora={ahora}
        extras={extras}
        mia={mia}
        propuesta={<PropuestaProveedor r={r} onRespondida={() => setVersion((v) => v + 1)} />}
      />
    )

  const est = estadoReserva(r)
  const viva = activa(r)
  const sinAnticipo = viva && faltaAnticipo(r)
  /** Cancelada o vencida: ya no hay nada por pagar. */
  const parada = r.status === 'cancelada' || r.status === 'expirada'
  const deuda = porPagar(r)
  const devolucion = viva ? textoDevolucion(r, ahora) : null
  const empezo = yaEmpezo(r, ahora)
  const puedeReprogramar =
    ['confirmada', 'anticipo_pagado', 'pagada'].includes(r.status) && !r.cambio_pendiente && !empezo

  return (
    <>
      <p className={s.migas}>
        <Link to="/reservas">Mis reservas</Link> / {r.evento ?? 'Mi evento'} / {r.proveedor}
      </p>
      <header className={s.encabezado}>
        <div>
          <h1>Detalle de reserva</h1>
          <p className={s.atenuado}>
            {r.proveedor} · {r.evento ?? 'Mi evento'}
          </p>
        </div>
        <Link to="/reservas" className={s.boton}>
          Ver todas mis reservas
        </Link>
      </header>
      {aviso && <Alert type="success" title={aviso} duracion={6000} />}

      <div className={s.dos}>
        <div className={s.columna}>
          <TuResena r={r} mia={mia} />
          <section className={s.tarjeta}>
            <div className={s.ficha}>
              {r.foto ? <img src={fotoChica(r.foto)} alt="" /> : null}
              <div>
                <span className={s.titulo}>
                  <h2>{r.proveedor}</h2>
                  <span className={s.estado} data-tono={est.tono}>
                    {est.texto}
                  </span>
                </span>
                <p className={s.atenuado}>{r.servicio}</p>
                <dl className={s.datos}>
                  <div>
                    <dt>{r.dias > 1 ? `Fechas (${r.dias} días)` : 'Fecha'}</dt>
                    <dd>{formatDays(r.dia, r.dias)}</dd>
                  </div>
                  <div>
                    <dt>Turno</dt>
                    <dd>{r.turno ?? 'Sin turno'}</dd>
                  </div>
                  <div>
                    <dt>Invitados</dt>
                    <dd>{r.invitados ?? 0} personas</dd>
                  </div>
                  <div>
                    <dt>Folio</dt>
                    <dd>{r.folio}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </section>

          {parada ? (
            <section className={s.tarjeta}>
              <h2>{r.status === 'expirada' ? 'La reserva expiró' : 'La reserva se canceló'}</h2>
              <p className={s.nota}>
                {r.status === 'expirada'
                  ? 'No se recibió el pago a tiempo y la fecha se liberó. No se te cobró nada.'
                  : `${quienCancelo(r)}${r.cancelada_el ? ` el ${formatDateTime(r.cancelada_el, { timeZone: r.zona })}` : ''}.${r.motivo_cancelacion ? ` Motivo: ${r.motivo_cancelacion}` : ''}`}
              </p>
              {r.status === 'cancelada' && <p className={s.nota}>{textoCancelada(r)}</p>}
            </section>
          ) : (
            <section className={s.tarjeta} aria-labelledby="seguimiento">
              <h2 id="seguimiento">Seguimiento</h2>
              <ol className={s.pasos}>
                {pasosDe(r).map((p) => (
                  <li key={p.titulo} className={s.paso} data-estado={p.estado}>
                    <span className={s.circulo}>
                      {p.estado === 'hecho' && (
                        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
                          <path
                            d="M2.5 6.2l2.3 2.3L9.5 3.8"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                    </span>
                    <div>
                      <strong>{p.titulo}</strong>
                      <span>{p.detalle}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {r.notas && (
            <section className={s.tarjeta}>
              <h2>Tus notas para el proveedor</h2>
              <p className={s.nota}>{r.notas}</p>
            </section>
          )}
        </div>

        <aside className={s.columna}>
          <section className={s.tarjeta} aria-labelledby="montos">
            <h2 id="montos">Montos</h2>
            <dl className={s.filas}>
              <div>
                <dt>Servicio</dt>
                <dd>{dinero(r.total - totalExtras(extras))}</dd>
              </div>
              {extras.map((x) => (
                <div key={x.nombre}>
                  <dt>{nombreExtra(x)}</dt>
                  <dd>{dinero(x.precio * x.cantidad)}</dd>
                </div>
              ))}
              {extras.length > 0 && (
                <div>
                  <dt>Total</dt>
                  <dd>{dinero(r.total)}</dd>
                </div>
              )}
              <div>
                <dt>
                  {pagaTodo(r)
                    ? r.anticipo_pagado_el
                      ? 'Pagado al apartar'
                      : 'Se paga al apartar'
                    : r.anticipo_pagado_el
                      ? 'Anticipo pagado'
                      : 'Anticipo'}
                </dt>
                <dd>{r.anticipo_pagado_el ? `−${dinero(r.anticipo)}` : dinero(r.anticipo)}</dd>
              </div>
            </dl>
            {parada ? null : (
              <div className={s.total}>
                <span>Por pagar</span>
                <strong>{dinero(deuda)}</strong>
              </div>
            )}
            {r.total > 0 && !parada && (
              <div className={s.barra} aria-hidden="true">
                <span style={{ width: `${Math.round((r.pagado / r.total) * 100)}%` }} />
              </div>
            )}
            <p className={s.nota}>
              {parada
                ? r.anticipo_pagado_el
                  ? 'La reserva se canceló: ya no pagas nada más.'
                  : 'No se te cobró nada.'
                : sinAnticipo && pagaTodo(r)
                  ? `Pagas el total de ${dinero(r.total)}${r.anticipo_vence ? ` antes del ${formatDateTime(r.anticipo_vence, { timeZone: r.zona })}` : ''}${seCobroTodo(r) ? ', porque falta poco para tu evento' : ''}.`
                  : sinAnticipo
                    ? `Primero el anticipo de ${dinero(r.anticipo)}${r.anticipo_vence ? `, antes del ${formatDateTime(r.anticipo_vence, { timeZone: r.zona })}` : ''}. Después, el saldo de ${dinero(r.total - r.anticipo)}${r.saldo_vence ? ` antes del ${formatDateTime(r.saldo_vence, { timeZone: r.zona })}` : ' antes de tu evento'}.`
                    : `Pagado ${dinero(r.pagado)} de ${dinero(r.total)}.${deuda > 0 && r.saldo_vence ? ` El saldo se paga antes del ${formatDateTime(r.saldo_vence, { timeZone: r.zona })}.` : ''}`}
            </p>
            {viva && (
              <div className={s.botones}>
                {deuda > 0 && (
                  <Button disabled title="El pago en línea llega con la pasarela de pagos">
                    {sinAnticipo ? (pagaTodo(r) ? 'Pagar total' : 'Pagar anticipo') : 'Pagar saldo'}
                  </Button>
                )}
                {puedeReprogramar && (
                  <Link to={`/reservas/${r.id}/reprogramar`} className={s.boton}>
                    Reprogramar fecha
                  </Link>
                )}
                {puedeCancelar(r, ahora) && (
                  <Link to={`/reservas/${r.id}/cancelar`} className={`${s.boton} ${s.peligro}`}>
                    Cancelar reserva
                  </Link>
                )}
              </div>
            )}
            {viva && deuda > 0 && (
              <p className={s.nota}>
                El pago con tarjeta, OXXO o SPEI se activa con la pasarela de pagos.
              </p>
            )}
          </section>

          <section className={s.tarjeta} aria-labelledby="contacto">
            <h2 id="contacto">Contacto del proveedor</h2>
            {parada && !r.telefono && !r.correo ? (
              <p className={s.nota}>Su teléfono ya no se muestra porque la reserva no sigue.</p>
            ) : r.telefono || r.correo ? (
              <dl className={s.filas}>
                {r.telefono && (
                  <div>
                    <dt>Teléfono</dt>
                    <dd>{r.telefono}</dd>
                  </div>
                )}
                {r.correo && (
                  <div>
                    <dt>Correo</dt>
                    <dd>{r.correo}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className={s.nota}>
                El teléfono se muestra cuando pagas {pagaTodo(r) ? 'el total' : 'el anticipo'}.
              </p>
            )}
            <Link to="/mensajes" className={s.boton}>
              Escribir por el chat
            </Link>
          </section>

          {viva && r.cambio_pendiente?.pedidoPor === 'proveedor' ? (
            <PropuestaProveedor r={r} onRespondida={() => setVersion((v) => v + 1)} />
          ) : r.cambio_pendiente ? (
            <div className={s.aviso}>
              <strong>Pediste cambiar la fecha</strong>
              <span>
                Al {formatDays(r.cambio_pendiente.fecha ?? r.dia, r.dias)}
                {r.cambio_pendiente.turno
                  ? `, turno ${r.cambio_pendiente.turno.toLowerCase()}`
                  : ''}
                . Mientras el proveedor responde, tu fecha actual sigue apartada.
              </span>
            </div>
          ) : sinAnticipo ? (
            <div className={s.aviso}>
              <strong>Si no pagas a tiempo</strong>
              <span>La reserva pasa a Expirada, la fecha se libera y no se te cobra nada.</span>
            </div>
          ) : devolucion ? (
            <div className={s.aviso}>
              <strong>Cancelación con reembolso</strong>
              <span>{devolucion}</span>
            </div>
          ) : null}
        </aside>
      </div>
    </>
  )
}

/** Bloque B3 · El proveedor propone otro número de invitados: el cliente acepta o rechaza (RF-072). */
function PropuestaProveedor({ r, onRespondida }: { r: Reserva; onRespondida: () => void }) {
  const { client } = useAuth()
  const [estado, setEstado] = useState<'listo' | 'enviando' | 'aceptado' | 'rechazado'>('listo')
  const [error, setError] = useState('')
  const c = r.cambio_pendiente!
  const responder = async (acepta: boolean) => {
    setEstado('enviando')
    setError('')
    try {
      await responderCambio(client, c.id, acepta)
      setEstado(acepta ? 'aceptado' : 'rechazado')
      onRespondida()
    } catch (e) {
      setError((e as Error).message)
      setEstado('listo')
    }
  }
  if (estado === 'aceptado' || estado === 'rechazado')
    return (
      <div className={s.aviso}>
        <strong>{estado === 'aceptado' ? 'Aceptaste el cambio' : 'Rechazaste el cambio'}</strong>
        <span>Le avisamos al proveedor.</span>
      </div>
    )
  return (
    <div className={s.aviso}>
      <strong>El proveedor propone un cambio</strong>
      <span>
        {c.invitadosAntes} a {c.invitados} invitados
        {c.total != null && Number(c.total) !== r.total
          ? `; el total queda en ${dinero(Number(c.total))}`
          : '; el precio no cambia'}
        . Mientras no respondas, tu reserva sigue igual.
      </span>
      {error && <span>{error}</span>}
      <span className={s.acciones}>
        <button
          type="button"
          className={s.boton}
          data-tipo="oscuro"
          disabled={estado === 'enviando'}
          onClick={() => responder(true)}
        >
          Aceptar
        </button>
        <button
          type="button"
          className={s.boton}
          disabled={estado === 'enviando'}
          onClick={() => responder(false)}
        >
          Rechazar
        </button>
      </span>
    </div>
  )
}
