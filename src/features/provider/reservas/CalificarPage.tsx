import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { calificarCliente, type DetalleReservaProveedor } from './api'
import { Estrellas, TEMAS_CLIENTE } from '@/features/reviews'
import { Iniciales, NavCel } from './comun'
import { useReserva } from './useReserva'
import { ETIQUETA_ESTRELLAS, tipoEvento } from './reservas'
import { useEsCelular } from './useEsCelular'
import { formatDate } from '@/shared/lib/formato'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Calificar al cliente (RF-120): 1 a 5 estrellas y tres categorías, comentario de
// hasta 300 caracteres. Nunca es pública y se publica a ciegas (los dos o a los 14 días).

export function CalificarPage() {
  const celular = useEsCelular()
  return (
    <MarcoProveedor seccion="reservas" sinBarra={celular}>
      {() => <Calificar celular={celular} />}
    </MarcoProveedor>
  )
}

function Calificar({ celular }: { celular: boolean }) {
  const { id = '' } = useParams()
  const { r } = useReserva(id)
  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null) return <p className={s.vacio}>No encontramos esa reserva.</p>
  if (!r.puedeCalificar)
    return (
      <p className={s.vacio}>
        {r.miCalificacion
          ? 'Ya calificaste a este cliente.'
          : 'Solo se califica al cliente en los 14 días después de un evento completado.'}
      </p>
    )
  return <Formulario r={r} celular={celular} />
}

function Formulario({ r, celular }: { r: DetalleReservaProveedor; celular: boolean }) {
  const { client } = useAuth()
  const navegar = useNavigate()
  const [general, setGeneral] = useState(0)
  const [cats, setCats] = useState({ pagos: 0, trato: 0, acuerdos: 0 })
  const [comentario, setComentario] = useState('')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const atras = `/proveedor/reservas/${r.id}`
  const listo = general > 0 && cats.pagos > 0 && cats.trato > 0 && cats.acuerdos > 0 && !enviando

  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      await calificarCliente(client, r.id, { rating: general, ...cats, comentario })
      navegar(atras, {
        replace: true,
        state: {
          aviso:
            'Gracias. Tu calificación se publica a ciegas cuando el cliente califique o a los 14 días.',
        },
      })
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  const cuerpo = (
    <>
      <div className={s.centro}>
        <Iniciales nombre={r.cliente.nombre} grande />
        <strong style={{ fontSize: 20 }}>{r.cliente.nombreCompleto ?? r.cliente.nombre}</strong>
        <span className={s.atenuado}>
          {tipoEvento(r.tipoEvento)} · {formatDate(r.dia)}
        </span>
      </div>
      <section className={s.tarjeta} style={{ alignItems: 'center', textAlign: 'center' }}>
        <h2>¿Cómo fue este cliente?</h2>
        <Estrellas valor={general} onCambio={setGeneral} etiqueta="Calificación general" grande />
        <span className={s.atenuado}>{ETIQUETA_ESTRELLAS[general] || 'Toca una estrella'}</span>
      </section>
      <div className={s.grupo}>
        {TEMAS_CLIENTE.map(([k, etiqueta]) => (
          <div key={k} className={s.categoria}>
            {etiqueta}
            <Estrellas
              valor={cats[k]}
              onCambio={(n) => setCats((c) => ({ ...c, [k]: n }))}
              etiqueta={etiqueta}
            />
          </div>
        ))}
      </div>
      <label className={s.campo}>
        Comentario (opcional)
        <textarea
          value={comentario}
          maxLength={300}
          onChange={(e) => setComentario(e.target.value)}
        />
        <span className={s.contador}>{comentario.length} de 300</span>
      </label>
      <p className={s.atenuado}>
        Nunca es pública. Tu comentario lo leen otros proveedores a los que este cliente ya les pagó
        un anticipo, sin decir que lo escribiste tú, y ORGANICE. Se publica a ciegas cuando los dos
        califiquen o a los 14 días; el cliente solo ve su promedio.
      </p>
      {error && <p className={s.error}>{error}</p>}
    </>
  )
  const boton = (
    <button type="button" className={s.botonOscuro} disabled={!listo} onClick={enviar}>
      Enviar calificación
    </button>
  )

  if (celular) {
    return (
      <div className={s.celular}>
        <NavCel atras={atras} titulo="Calificar cliente" />
        {cuerpo}
        <div className={s.barraFija}>{boton}</div>
      </div>
    )
  }
  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Califica a {r.cliente.nombre}</h1>
          <p className={s.atenuado}>Nunca es pública.</p>
        </div>
        <Link to={atras} className={s.boton}>
          Volver a la reserva
        </Link>
      </header>
      <div className={s.columna} style={{ maxWidth: 640 }}>
        {cuerpo}
        {boton}
      </div>
    </>
  )
}
