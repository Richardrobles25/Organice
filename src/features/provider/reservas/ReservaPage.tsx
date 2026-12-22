import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate, formatDateLong, formatDateTime, formatDays } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { nombreExtra } from '@/features/bookings/api'

import { responderReprogramacion, responderResena, type DetalleReservaProveedor } from './api'
import { useReserva } from './useReserva'
import { Chevron, Estado, Iniciales, NavCel, Par } from './comun'
import { Equipo } from './Equipo'
import { Hoja } from './Hoja'
import {
  dinero,
  estadoProveedor,
  horasHasta,
  plazo,
  sinMulta,
  vigente,
  tipoEvento,
} from './reservas'
import { useEsCelular } from './useEsCelular'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Detalle de una reserva para el proveedor (RF-069, RF-071, RF-044). El contacto y la
// calificación del cliente solo llegan con el anticipo pagado. En celular, las acciones van en
// una barra fija y en hojas (opciones y cliente).

export function ReservaPage() {
  const celular = useEsCelular()
  return (
    <MarcoProveedor seccion="reservas" sinBarra={celular}>
      {() => <Detalle celular={celular} />}
    </MarcoProveedor>
  )
}

function Detalle({ celular }: { celular: boolean }) {
  const { id = '' } = useParams()
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
  const { r, recargar } = useReserva(id)
  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null) return <p className={s.vacio}>No encontramos esa reserva.</p>
  return celular ? (
    <DetalleCelular r={r} aviso={aviso} recargar={recargar} />
  ) : (
    <DetalleEscritorio r={r} aviso={aviso} recargar={recargar} />
  )
}

type Props = { r: DetalleReservaProveedor; aviso?: string; recargar: () => void }

function textos(r: DetalleReservaProveedor) {
  const z = { timeZone: r.zona }
  const pagado =
    r.status === 'anticipo_pagado' || r.status === 'pagada' || r.status === 'completada'
  const horas = horasHasta(r.sinMultaHasta)
  const libre = sinMulta({ status: r.status, sin_multa_hasta: r.sinMultaHasta })
  const avisoTitulo = !vigente(r.status)
    ? null
    : !pagado
      ? `Esperando el anticipo${r.anticipoVence ? ` hasta el ${formatDateTime(r.anticipoVence, z)}` : ''}`
      : horas > 0
        ? `Puedes cancelar sin multa por ${plazo(horas)} más`
        : null
  const estado = estadoProveedor({ status: r.status, pagado: r.pagado, cancelo: r.cancelo })
  const editable = vigente(r.status) && new Date(r.inicio).getTime() > Date.now()
  return { z, pagado, libre, avisoTitulo, estado, editable }
}

// ------------------------------------------------------------ Escritorio
function DetalleEscritorio({ r, aviso, recargar }: Props) {
  const { z, pagado, libre, avisoTitulo, estado, editable } = textos(r)
  return (
    <>
      <p className={s.migas}>
        <Link to="/proveedor/reservas">Reservas</Link> <Chevron /> <strong>{r.folio}</strong>
      </p>
      <header className={s.encabezado}>
        <div>
          <h1>
            {tipoEvento(r.tipoEvento)} · {r.cliente.nombre}
          </h1>
          <p className={s.atenuado}>
            {r.confirmada
              ? `Se confirmó al instante el ${formatDateTime(r.confirmada, z)}.`
              : `Apartada el ${formatDateTime(r.creada, z)}.`}
          </p>
        </div>
        <span style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Estado {...estado} />
          {editable && (
            <Link to={`/proveedor/reservas/${r.id}/modificar`} className={s.boton}>
              Modificar reserva
            </Link>
          )}
        </span>
      </header>
      {aviso && <Alert type="success" title={aviso} duracion={6000} />}
      {avisoTitulo && (
        <div className={s.aviso}>
          <div>
            <strong>{avisoTitulo}</strong>
            <p>
              {pagado
                ? 'Después, cancelar tiene multa y baja tu lugar en la búsqueda. Si cancelas, el cliente recibe todo su dinero de vuelta.'
                : 'Si no llega a tiempo, la fecha se libera sola.'}
            </p>
          </div>
        </div>
      )}
      <div className={s.dos}>
        <div className={s.columna}>
          <section className={s.tarjeta}>
            <h2>Evento</h2>
            <dl className={s.datos}>
              <div>
                <dt>{r.dias > 1 ? `Fechas (${r.dias} días)` : 'Fecha'}</dt>
                <dd>{r.dias > 1 ? formatDays(r.dia, r.dias) : formatDateLong(r.dia)}</dd>
              </div>
              <div>
                <dt>Turno</dt>
                <dd>{r.turno ?? 'Sin turno'}</dd>
              </div>
              <div>
                <dt>Servicio</dt>
                <dd>{r.servicio}</dd>
              </div>
              <div>
                <dt>Invitados</dt>
                <dd>{r.invitados} personas</dd>
              </div>
            </dl>
            {r.extras.length > 0 && (
              <>
                <h3>Extras que agregó el cliente</h3>
                <dl className={s.cuentas}>
                  {r.extras.map((x) => (
                    <div key={x.nombre}>
                      <dt>{nombreExtra(x)}</dt>
                      <dd>{dinero(x.precio * x.cantidad)}</dd>
                    </div>
                  ))}
                </dl>
                <p className={s.atenuado}>Ya están sumados en el total.</p>
              </>
            )}
            {r.notas && (
              <>
                <h3>Notas de la reserva</h3>
                <p className={s.cita}>{r.notas}</p>
              </>
            )}
            <Cambio r={r} recargar={recargar} />
          </section>
          <Equipo key={r.id} r={r} />
          <Cancelacion r={r} />
          <section className={s.tarjeta}>
            <h2>Historial</h2>
            <Historial r={r} />
          </section>
          <Resena r={r} recargar={recargar} />
        </div>
        <div className={s.columna}>
          {vigente(r.status) && (
            <section className={s.tarjeta}>
              <h2>¿Necesitas cancelar?</h2>
              <Link
                to={`/proveedor/reservas/${r.id}/cancelar`}
                className={libre ? s.boton : s.botonPeligro}
              >
                {libre ? 'Cancelar sin multa' : 'Cancelar con multa'}
              </Link>
              <p className={s.atenuado}>
                El cliente recibe todo su dinero de vuelta y le sugerimos proveedores libres en su
                fecha.
              </p>
            </section>
          )}
          {r.puedeCalificar && (
            <section className={s.tarjeta}>
              <h2>Califica al cliente</h2>
              <p className={s.atenuado}>Tienes 14 días después del evento. Nunca es pública.</p>
              <Link to={`/proveedor/reservas/${r.id}/calificar`} className={s.botonOscuro}>
                Calificar
              </Link>
            </section>
          )}
          {r.status !== 'cancelada' && r.status !== 'expirada' && (
            <section className={s.tarjeta}>
              <h3>Lo que recibirás</h3>
              <Cuentas r={r} />
            </section>
          )}
          <section className={s.tarjeta}>
            <h3>Cliente</h3>
            <Cliente r={r} pagado={pagado} />
          </section>
        </div>
      </div>
    </>
  )
}

function Cuentas({ r }: { r: DetalleReservaProveedor }) {
  const pct = Math.round(r.comisionTasa * 1000) / 10
  return (
    <dl className={s.cuentas}>
      <div>
        <dt>Total del evento</dt>
        <dd>{dinero(r.total)}</dd>
      </div>
      <div>
        <dt>Pagado por el cliente</dt>
        <dd>{dinero(r.pagado)}</dd>
      </div>
      <div>
        <dt>Comisión ORGANICE ({pct} %)</dt>
        <dd>− {dinero(r.comision)}</dd>
      </div>
      <div className={s.total}>
        <dt>Tú recibes</dt>
        <dd className={s.grande}>{dinero(r.recibes)}</dd>
      </div>
      <p className={s.atenuado}>Se deposita en tu cuenta 24 a 48 horas después del evento.</p>
    </dl>
  )
}

function Cliente({ r, pagado }: { r: DetalleReservaProveedor; pagado: boolean }) {
  const c = r.cliente
  return (
    <>
      <div className={s.cliente}>
        <Iniciales nombre={c.nombre} />
        <div>
          <strong>{c.nombreCompleto ?? c.nombre}</strong>
          <p className={s.atenuado}>
            {c.promedio != null ? `${c.promedio} de 5 · ` : ''}
            {c.reservas} {c.reservas === 1 ? 'reserva' : 'reservas'} en ORGANICE
          </p>
        </div>
      </div>
      {pagado ? (
        <>
          {c.telefono && (
            <p className={s.contacto}>
              <a href={`tel:${c.telefono}`}>{c.telefono}</a>
            </p>
          )}
          {c.correo && (
            <p className={s.contacto}>
              <a href={`mailto:${c.correo}`}>{c.correo}</a>
            </p>
          )}
        </>
      ) : (
        <p className={s.atenuado}>Su contacto y su calificación se ven cuando pague el anticipo.</p>
      )}
      <Link to="/proveedor/mensajes" className={s.boton}>
        Escribir por mensaje
      </Link>
    </>
  )
}

function Historial({ r }: { r: DetalleReservaProveedor }) {
  return (
    <ol className={s.historial}>
      {r.historial.map((h, i) => (
        <li key={i}>
          {h.texto}
          <small>{formatDateTime(h.fecha, { timeZone: r.zona })}</small>
        </li>
      ))}
    </ol>
  )
}

function Cambio({ r, recargar }: { r: DetalleReservaProveedor; recargar: () => void }) {
  const { client } = useAuth()
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const c = r.cambioPendiente
  if (!c) return null
  if (c.pedidoPor === 'proveedor')
    return (
      <p className={s.cita}>
        Propusiste {String(c.despues.invitados)} invitados (antes {String(c.antes.invitados)}).
        Espera la respuesta del cliente.
      </p>
    )
  const responder = async (acepta: boolean) => {
    setEnviando(true)
    setError('')
    try {
      await responderReprogramacion(client, c.id, acepta)
      recargar()
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }
  return (
    <div className={s.aviso} style={{ flexDirection: 'column' }}>
      <div>
        <strong>El cliente pidió cambiar la fecha</strong>
        <p>
          Al {formatDate(String(c.despues.date))}. Si aceptas, la fecha nueva queda apartada y la
          anterior se libera.
        </p>
      </div>
      {error && <p className={s.error}>{error}</p>}
      <span style={{ display: 'flex', gap: 10 }}>
        <button
          type="button"
          className={s.botonOscuro}
          disabled={enviando}
          onClick={() => responder(true)}
        >
          Aceptar
        </button>
        <button
          type="button"
          className={s.boton}
          disabled={enviando}
          onClick={() => responder(false)}
        >
          Rechazar
        </button>
      </span>
    </div>
  )
}

function Cancelacion({ r }: { r: DetalleReservaProveedor }) {
  if (r.status !== 'cancelada') return null
  return (
    <section className={s.tarjeta}>
      <h2>{r.cancelo === 'proveedor' ? 'La cancelaste' : 'La canceló el cliente'}</h2>
      <p className={s.atenuado}>
        {r.canceladaEl ? `El ${formatDateTime(r.canceladaEl, { timeZone: r.zona })}. ` : ''}
        {r.motivoCancelacion ? `Motivo: ${r.motivoCancelacion}.` : ''}
      </p>
      {r.multa && (
        <p className={s.atenuado}>
          Esta cancelación tiene una multa de {dinero(r.multa.monto)}, que se descuenta de tu
          siguiente pago.
        </p>
      )}
    </section>
  )
}

function Resena({ r, recargar }: { r: DetalleReservaProveedor; recargar: () => void }) {
  const { client } = useAuth()
  const res = r.resena
  const [texto, setTexto] = useState(res?.respuesta ?? '')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [ahora] = useState(() => Date.now())
  if (!res) return null
  const editable = !res.respondida || ahora - new Date(res.respondida).getTime() < 24 * 3_600_000
  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      await responderResena(client, res.id, texto)
      recargar()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }
  return (
    <section className={s.tarjeta}>
      <h2>Reseña del cliente</h2>
      <p aria-label={`${res.rating} de 5 estrellas`}>{'★'.repeat(res.rating)}</p>
      <p className={s.cita}>{res.comentario}</p>
      {editable ? (
        <>
          <label className={s.campo}>
            Tu respuesta (una sola; la puedes editar durante 24 horas)
            <textarea value={texto} maxLength={500} onChange={(e) => setTexto(e.target.value)} />
          </label>
          {error && <p className={s.error}>{error}</p>}
          <button
            type="button"
            className={s.botonOscuro}
            disabled={!texto.trim() || enviando}
            onClick={enviar}
          >
            {res.respuesta ? 'Guardar cambios' : 'Responder'}
          </button>
        </>
      ) : (
        <p className={s.atenuado}>Tu respuesta: {res.respuesta}</p>
      )}
    </section>
  )
}

// ------------------------------------------------------------ Celular
function DetalleCelular({ r, aviso, recargar }: Props) {
  const { pagado, libre, avisoTitulo, estado, editable } = textos(r)
  const [opciones, setOpciones] = useState(false)
  const [cliente, setCliente] = useState(false)
  const [nota, setNota] = useState(false)
  const horas = horasHasta(r.sinMultaHasta)
  return (
    <div className={s.celular}>
      <NavCel atras="/proveedor/reservas" titulo="Reserva" />
      {aviso && <Alert type="success" title={aviso} duracion={6000} />}
      <div className={s.resumen}>
        <Estado {...estado} />
        <h2>
          {tipoEvento(r.tipoEvento)} · {r.cliente.nombre}
        </h2>
        <p className={s.atenuado}>
          {formatDays(r.dia, r.dias)}
          {r.turno ? ` · ${r.turno.toLowerCase()}` : ''} · folio {r.folio}
        </p>
      </div>
      {avisoTitulo && (
        <div className={s.aviso}>
          <strong>{avisoTitulo}</strong>
        </div>
      )}
      <span className={s.etiqueta}>Evento</span>
      <div className={s.grupo}>
        <Par k={r.dias > 1 ? `Fechas (${r.dias} días)` : 'Fecha'} v={formatDays(r.dia, r.dias)} />
        <Par k="Turno" v={r.turno ?? 'Sin turno'} />
        <Par k="Invitados" v={r.invitados} />
        {r.notas && (
          <button type="button" className={s.filaCel} onClick={() => setNota(true)}>
            <span className={s.nombre}>
              <span>Notas de la reserva</span>
            </span>
            <Chevron />
          </button>
        )}
      </div>
      {r.extras.length > 0 && (
        <>
          <span className={s.etiqueta}>Extras que agregó el cliente</span>
          <div className={s.grupo}>
            {r.extras.map((x) => (
              <Par key={x.nombre} k={nombreExtra(x)} v={dinero(x.precio * x.cantidad)} />
            ))}
          </div>
        </>
      )}
      <Cambio r={r} recargar={recargar} />
      <Equipo key={r.id} r={r} celular />
      <span className={s.etiqueta}>Pago</span>
      <div className={s.grupo}>
        <Par k="Total del evento" v={dinero(r.total)} />
        <Par k="Pagado" v={dinero(r.pagado)} />
        {vigente(r.status) && r.saldoVence && r.pagado < r.total && (
          <Par
            k={`Saldo · vence ${formatDate(r.saldoVence, { timeZone: r.zona })}`}
            v={dinero(r.total - r.pagado)}
          />
        )}
        {r.status === 'cancelada' || r.status === 'expirada' ? (
          <Par k="Tú recibes" v="Nada: se canceló" fuerte />
        ) : (
          <Par k="Tú recibes" v={dinero(r.recibes)} fuerte />
        )}
      </div>
      <span className={s.etiqueta}>Cliente</span>
      <div className={s.grupo}>
        <button type="button" className={s.filaCel} onClick={() => setCliente(true)}>
          <Iniciales nombre={r.cliente.nombre} />
          <span className={s.nombre}>
            <strong>{r.cliente.nombreCompleto ?? r.cliente.nombre}</strong>
            <span>
              {r.cliente.promedio != null ? `${r.cliente.promedio} de 5 · ` : ''}
              {r.cliente.reservas} {r.cliente.reservas === 1 ? 'reserva' : 'reservas'} en ORGANICE
            </span>
          </span>
          <Chevron />
        </button>
      </div>
      <Cancelacion r={r} />
      <Resena r={r} recargar={recargar} />

      <div className={s.barraFija}>
        {r.puedeCalificar ? (
          <Link to={`/proveedor/reservas/${r.id}/calificar`} className={s.botonOscuro}>
            Calificar al cliente
          </Link>
        ) : (
          <div className={s.acciones}>
            <Link to="/proveedor/mensajes" className={s.boton}>
              Mensaje
            </Link>
            <button type="button" className={s.botonOscuro} onClick={() => setOpciones(true)}>
              Opciones
            </button>
          </div>
        )}
      </div>

      <Hoja
        abierta={opciones}
        titulo={`${tipoEvento(r.tipoEvento)} · ${r.cliente.nombre}`}
        subtitulo={`${formatDays(r.dia, r.dias)} · ${estado.texto.toLowerCase()}`}
        onCerrar={() => setOpciones(false)}
      >
        <div>
          {editable && (
            <Link to={`/proveedor/reservas/${r.id}/modificar`} className={s.accion}>
              Modificar reserva
              <small>Invitados o notas</small>
            </Link>
          )}
          <Link to="/proveedor/mensajes" className={s.accion}>
            Escribir al cliente
          </Link>
          <HistorialAccion r={r} />
          {vigente(r.status) && (
            <Link
              to={`/proveedor/reservas/${r.id}/cancelar`}
              className={s.accion}
              data-peligro="true"
            >
              Cancelar reserva
              <small>
                {libre
                  ? horas > 0
                    ? `Sin multa por ${plazo(horas)} más`
                    : 'Sin multa'
                  : 'Con multa'}
              </small>
            </Link>
          )}
        </div>
        <button type="button" className={s.boton} onClick={() => setOpciones(false)}>
          Cerrar
        </button>
      </Hoja>

      <Hoja
        abierta={cliente}
        titulo={r.cliente.nombreCompleto ?? r.cliente.nombre}
        onCerrar={() => setCliente(false)}
      >
        <div className={s.centro}>
          <Iniciales nombre={r.cliente.nombre} grande />
        </div>
        <div className={s.cifras}>
          <div>
            <strong>{r.cliente.promedio ?? 'Sin'}</strong>
            <small>Promedio</small>
          </div>
          <div>
            <strong>{r.cliente.reservas}</strong>
            <small>Reservas</small>
          </div>
          <div>
            <strong>{r.cliente.calificaciones ?? 0}</strong>
            <small>Calificaciones</small>
          </div>
        </div>
        {pagado ? (
          <div className={s.grupo}>
            {r.cliente.telefono && (
              <Par
                k="Teléfono"
                v={<a href={`tel:${r.cliente.telefono}`}>{r.cliente.telefono}</a>}
              />
            )}
            {r.cliente.correo && (
              <Par k="Correo" v={<a href={`mailto:${r.cliente.correo}`}>{r.cliente.correo}</a>} />
            )}
          </div>
        ) : (
          <p className={s.atenuado}>
            Su contacto y su calificación se ven cuando pague el anticipo.
          </p>
        )}
        <Link to="/proveedor/mensajes" className={s.botonOscuro}>
          Escribir por mensaje
        </Link>
      </Hoja>

      <Hoja abierta={nota} titulo="Notas de la reserva" onCerrar={() => setNota(false)}>
        <p className={s.cita}>{r.notas}</p>
      </Hoja>
    </div>
  )
}

function HistorialAccion({ r }: { r: DetalleReservaProveedor }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <>
      <button
        type="button"
        className={s.accion}
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
      >
        Historial y cambios
        <small>{r.historial.length} movimientos</small>
      </button>
      {abierto && <Historial r={r} />}
    </>
  )
}
