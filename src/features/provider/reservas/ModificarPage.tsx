import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { modificarReserva, type DetalleReservaProveedor } from './api'
import { NavCel, Par } from './comun'
import { useReserva } from './useReserva'
import { vigente, tipoEvento } from './reservas'
import { useEsCelular } from './useEsCelular'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Modificar una reserva (RF-072). Las notas se guardan al momento; los invitados son
// una condición importante y se le proponen al cliente, que acepta o rechaza. El turno y la hora
// los fija el turno del servicio: para cambiarlos se usa la reprogramación (RF-038).

export function ModificarPage() {
  const celular = useEsCelular()
  return (
    <MarcoProveedor seccion="reservas" sinBarra={celular}>
      {() => <Modificar celular={celular} />}
    </MarcoProveedor>
  )
}

function Modificar({ celular }: { celular: boolean }) {
  const { id = '' } = useParams()
  const { r } = useReserva(id)
  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null) return <p className={s.vacio}>No encontramos esa reserva.</p>
  if (!vigente(r.status)) return <p className={s.vacio}>Esta reserva ya no se puede modificar.</p>
  return <Formulario r={r} celular={celular} />
}

function Formulario({ r, celular }: { r: DetalleReservaProveedor; celular: boolean }) {
  const { client } = useAuth()
  const navegar = useNavigate()
  const [invitados, setInvitados] = useState(r.invitados)
  const [notas, setNotas] = useState(r.notas ?? '')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const atras = `/proveedor/reservas/${r.id}`
  const tope = r.capacidadMax ?? 5000
  const piso = Math.max(1, r.capacidadMin ?? 1)
  const fuera = !Number.isInteger(invitados) || invitados < piso || invitados > tope
  const cambiaInvitados = !Number.isNaN(invitados) && invitados !== r.invitados
  const cambiaNotas = notas.trim() !== (r.notas ?? '')
  const bloqueado = !!r.cambioPendiente && cambiaInvitados

  const guardar = async () => {
    setEnviando(true)
    setError('')
    try {
      await modificarReserva(client, r.id, {
        invitados: cambiaInvitados ? invitados : undefined,
        notas: cambiaNotas ? notas : undefined,
      })
      navegar(atras, {
        replace: true,
        state: {
          aviso: cambiaInvitados
            ? 'Le propusimos el cambio al cliente. Te avisamos cuando responda.'
            : 'Guardamos las notas.',
        },
      })
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  const contador = (
    <span className={s.contadorNumero}>
      <button
        type="button"
        aria-label="Menos invitados"
        onClick={() => setInvitados((n) => Math.max(piso, (Number.isInteger(n) ? n : piso) - 1))}
      >
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        aria-label="Invitados"
        min={piso}
        max={tope}
        value={Number.isNaN(invitados) ? '' : invitados}
        onChange={(e) =>
          setInvitados(e.target.value === '' ? NaN : Math.trunc(Number(e.target.value)))
        }
        style={{
          width: 72,
          textAlign: 'center',
          font: 'inherit',
          fontWeight: 600,
          border: '1px solid var(--color-borde)',
          borderRadius: 10,
          padding: '6px 4px',
        }}
      />
      <button
        type="button"
        aria-label="Más invitados"
        onClick={() => setInvitados((n) => Math.min(tope, (Number.isInteger(n) ? n : piso) + 1))}
      >
        +
      </button>
    </span>
  )
  const campos = (
    <>
      <div className={celular ? s.grupo : undefined}>
        <div className={s.par}>
          <span>Invitados</span>
          {contador}
        </div>
      </div>
      <label className={s.campo}>
        Notas de la reserva
        <textarea value={notas} maxLength={1000} onChange={(e) => setNotas(e.target.value)} />
      </label>
      <div className={s.aviso}>
        <p>Los invitados cambian cuando el cliente acepte. Las notas se guardan al momento.</p>
      </div>
      {cambiaInvitados && fuera && (
        <p className={s.error}>
          Este servicio acepta de {piso} a {tope} invitados.
        </p>
      )}
      {bloqueado && <p className={s.error}>Ya hay un cambio esperando la respuesta del cliente.</p>}
      {error && <p className={s.error}>{error}</p>}
    </>
  )
  const resumen = (
    <>
      <Par k="Invitados" v={cambiaInvitados ? `${r.invitados} → ${invitados}` : 'Sin cambio'} />
      <Par k="Notas" v={cambiaNotas ? 'Cambian' : 'Sin cambio'} />
      <Par k="Precio" v="Lo recalculamos al enviar" />
    </>
  )
  const boton = (
    <button
      type="button"
      className={s.botonOscuro}
      disabled={
        (!cambiaInvitados && !cambiaNotas) || (cambiaInvitados && fuera) || bloqueado || enviando
      }
      onClick={guardar}
    >
      {cambiaInvitados ? 'Enviar al cliente' : 'Guardar notas'}
    </button>
  )

  if (celular) {
    return (
      <div className={s.celular}>
        <NavCel atras={atras} titulo="Modificar reserva" />
        <p className={s.atenuado}>
          {tipoEvento(r.tipoEvento)} · {r.cliente.nombre} · {r.folio}
        </p>
        {campos}
        <span className={s.etiqueta}>Resumen</span>
        <div className={s.grupo}>{resumen}</div>
        <div className={s.barraFija}>{boton}</div>
      </div>
    )
  }
  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Modificar reserva</h1>
          <p className={s.atenuado}>
            {tipoEvento(r.tipoEvento)} · {r.cliente.nombre} · {r.folio}
          </p>
        </div>
        <Link to={atras} className={s.boton}>
          Volver al detalle
        </Link>
      </header>
      <div className={s.dos}>
        <section className={s.tarjeta}>
          <h2>¿Qué quieres cambiar?</h2>
          {campos}
          {boton}
        </section>
        <section className={s.tarjeta}>
          <h2>Resumen del cambio</h2>
          <div>{resumen}</div>
        </section>
      </div>
    </>
  )
}
