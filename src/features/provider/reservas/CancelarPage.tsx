import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { cancelarComoProveedor, type DetalleReservaProveedor } from './api'
import { NavCel, Par } from './comun'
import { useReserva } from './useReserva'
import { dinero, horasHasta, MOTIVOS, plazo, sinMulta, vigente, tipoEvento } from './reservas'
import { useEsCelular } from './useEsCelular'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Cancelar como proveedor (RF-070, RF-121). Primero se ven las consecuencias; el
// motivo es obligatorio. Dentro de sus 24 horas no hay multa; después, la multa es el 10 % del
// precio (Configuración · Límites) y se descuenta de su siguiente pago.

export function CancelarPage() {
  const celular = useEsCelular()
  return (
    <MarcoProveedor seccion="reservas" sinBarra={celular}>
      {() => <Cancelar celular={celular} />}
    </MarcoProveedor>
  )
}

function Cancelar({ celular }: { celular: boolean }) {
  const { id = '' } = useParams()
  const { r } = useReserva(id)
  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null) return <p className={s.vacio}>No encontramos esa reserva.</p>
  if (!vigente(r.status)) return <p className={s.vacio}>Esta reserva ya no se puede cancelar.</p>
  if (horasHasta(r.inicio) === 0)
    return (
      <p className={s.vacio}>
        El evento ya empezó, así que ya no se puede cancelar desde aquí. Si hubo un problema,
        escríbele a Soporte.
      </p>
    )
  return <Formulario r={r} celular={celular} />
}

function Formulario({ r, celular }: { r: DetalleReservaProveedor; celular: boolean }) {
  const { client } = useAuth()
  const navegar = useNavigate()
  const [motivo, setMotivo] = useState('')
  const [mensaje, setMensaje] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const libre = sinMulta({ status: r.status, sin_multa_hasta: r.sinMultaHasta })
  const horas = horasHasta(r.sinMultaHasta)
  const multa = Math.round(r.total * r.multaPct * 100) / 100
  const pct = Math.round(r.multaPct * 1000) / 10
  const listo = motivo !== '' && entiendo && !enviando
  const atras = `/proveedor/reservas/${r.id}`

  const cancelar = async () => {
    setEnviando(true)
    setError('')
    try {
      const texto = [motivo, mensaje.trim()].filter(Boolean).join(': ')
      await cancelarComoProveedor(client, r.id, texto)
      navegar(atras, {
        replace: true,
        state: {
          aviso: `Cancelaste la reserva. ${r.pagado > 0 ? 'El cliente recibe todo su dinero de vuelta.' : 'La fecha volvió a quedar libre.'}`,
        },
      })
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  const dineroBloque = (
    <>
      {!libre && (
        <Par
          k={`Multa (${pct} % del precio)`}
          v={<span style={{ color: 'var(--color-ocupado)' }}>{dinero(multa)}</span>}
          fuerte
        />
      )}
      <Par
        k="El cliente recibe de vuelta"
        v={r.pagado > 0 ? dinero(r.pagado) : 'No ha pagado nada'}
      />
      {!libre && <Par k="Se descuenta de" v="Tu siguiente pago" />}
    </>
  )
  const formulario = (
    <>
      <span className={s.etiqueta}>¿Por qué cancelas? (obligatorio)</span>
      <fieldset className={s.opciones}>
        <legend className={s.etiqueta} style={{ display: 'none' }}>
          Motivo
        </legend>
        {MOTIVOS.map((m) => (
          <label key={m} className={s.opcion}>
            <input
              type="radio"
              name="motivo"
              value={m}
              checked={motivo === m}
              onChange={() => setMotivo(m)}
            />
            {m}
          </label>
        ))}
      </fieldset>
      <label className={s.campo}>
        Mensaje para el cliente (opcional)
        <textarea
          value={mensaje}
          maxLength={400}
          placeholder="Explícale al cliente lo que pasó…"
          onChange={(e) => setMensaje(e.target.value)}
        />
      </label>
    </>
  )
  const confirmar = (
    <>
      <label className={s.casilla}>
        <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
        Entiendo que no se puede deshacer.
      </label>
      {error && <p className={s.error}>{error}</p>}
      <button type="button" className={s.botonPeligro} disabled={!listo} onClick={cancelar}>
        {libre ? 'Cancelar sin multa' : 'Cancelar con multa'}
      </button>
    </>
  )

  if (celular) {
    return (
      <div className={s.celular} style={{ paddingBottom: 200 }}>
        <NavCel atras={atras} titulo="Cancelar reserva" />
        <p className={s.atenuado}>
          {tipoEvento(r.tipoEvento)} · {r.cliente.nombre} · {r.folio}
        </p>
        <div className={s.aviso}>
          <strong>
            {libre
              ? horas > 0
                ? `Sin multa por ${plazo(horas)} más`
                : 'Sin multa'
              : 'Ya pasaron tus 24 h sin multa'}
          </strong>
        </div>
        <div className={s.grupo}>{dineroBloque}</div>
        {formulario}
        <div className={s.barraFija}>
          {confirmar}
          <Link to={atras} className={s.enlace} style={{ textAlign: 'center' }}>
            Mantener la reserva
          </Link>
        </div>
      </div>
    )
  }

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Cancelar reserva</h1>
          <p className={s.atenuado}>
            {tipoEvento(r.tipoEvento)} · {r.cliente.nombre} · revisa qué pasa antes de confirmar.
          </p>
        </div>
        <Link to={atras} className={s.boton}>
          Volver al detalle
        </Link>
      </header>
      <div className={s.dos}>
        <div className={s.columna}>
          <section className={s.tarjeta}>
            <h2>Qué pasa si cancelas</h2>
            <p className={s.atenuado}>
              {libre
                ? horas > 0
                  ? `Te quedan ${plazo(horas)} para cancelar sin multa.`
                  : 'El cliente todavía no paga: puedes cancelar sin multa.'
                : 'La reserva se confirmó hace más de 24 horas: esta cancelación tiene multa y baja tu lugar en la búsqueda.'}
            </p>
          </section>
          <section className={s.tarjeta}>{formulario}</section>
        </div>
        <div className={s.columna}>
          <section className={s.tarjeta}>
            <h2>Lo que pasa con el dinero</h2>
            <div>{dineroBloque}</div>
            <p className={s.atenuado}>
              {r.pagado > 0
                ? 'El cliente recibe su dinero completo y le sugerimos proveedores libres en su fecha.'
                : 'Al cliente le sugerimos proveedores libres en su fecha.'}
              {!libre && ' La multa se descuenta de tu siguiente pago.'}
            </p>
            <div className={s.botones}>
              {confirmar}
              <Link to={atras} className={s.botonOscuro}>
                Mantener la reserva
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  )
}
