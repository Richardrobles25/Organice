import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { Estado, NavCel } from '../reservas/comun'
import { Hoja } from '../reservas/Hoja'
import { useEsCelular } from '../reservas/useEsCelular'
import s from '../reservas/ReservasProveedor.module.css'
import { crearReclamacion, leerReclamaciones, type PagoReserva, type Reclamacion } from './api'
import { PestanasFinanzas } from './comun'
import { useFinanzas } from './useFinanzas'
import { estadoReclamacion, leerMonto, nombreReserva, pesos } from './finanzas'
import f from './Finanzas.module.css'

// Bloque B5 · Reclamaciones de pago (RF-076, Figma 506:9101): si un pago no llegó o llegó incompleto,
// el proveedor lo reporta y Finanzas responde en 24 horas hábiles. Lo que le toca lo calcula la base.
// En celular el formulario va en una hoja.

export function ReclamacionesPage() {
  return <MarcoProveedor seccion="finanzas">{() => <Reclamaciones />}</MarcoProveedor>
}

function Reclamaciones() {
  const { client } = useAuth()
  const celular = useEsCelular()
  const [params, setParams] = useSearchParams()
  const { datos, recargar } = useFinanzas()
  const [lista, setLista] = useState<Reclamacion[] | null>()
  const [version, setVersion] = useState(0)
  const [folio, setFolio] = useState<string>()
  const [hoja, setHoja] = useState(() => params.has('reserva'))

  useEffect(() => {
    let vigente = true
    leerReclamaciones(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setLista(null),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  if (datos === undefined || lista === undefined)
    return <div className={s.cargando} aria-busy="true" />
  if (datos === null || lista === null)
    return <p className={s.vacio}>No pudimos cargar tus reclamaciones. Intenta de nuevo.</p>

  const opciones = datos.reservas.filter((r) => r.reclamable).reverse()
  const pedida = params.get('reserva')
  const formulario = (
    <Formulario
      key={version}
      opciones={opciones}
      inicial={opciones.some((o) => o.id === pedida) ? pedida! : ''}
      alEnviar={(nuevo) => {
        setFolio(nuevo)
        setHoja(false)
        setParams({}, { replace: true })
        setVersion((n) => n + 1)
        recargar()
      }}
    />
  )
  const aviso = folio && (
    <Alert
      type="success"
      title={`Recibimos tu reclamación ${folio}. Te respondemos en 24 horas hábiles.`}
    />
  )

  if (celular)
    return (
      <div className={s.celular}>
        <NavCel atras="/proveedor/finanzas" titulo="Reclamaciones" />
        <PestanasFinanzas activa="reclamaciones" />
        {aviso}
        <p className={s.atenuado}>Si un pago no llegó o no coincide, repórtalo aquí.</p>
        <button type="button" className={s.botonOscuro} onClick={() => setHoja(true)}>
          Nueva reclamación
        </button>
        <Historial lista={lista} />
        <Hoja abierta={hoja} titulo="Nueva reclamación" onCerrar={() => setHoja(false)}>
          {formulario}
        </Hoja>
      </div>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Reclamaciones</h1>
          <p className={s.atenuado}>Si un pago no llegó o no coincide, repórtalo aquí.</p>
        </div>
      </header>
      <PestanasFinanzas activa="reclamaciones" />
      {aviso}
      <div className={f.dos}>
        <section className={s.tarjeta} aria-labelledby="nueva-reclamacion">
          <h2 id="nueva-reclamacion">Nueva reclamación</h2>
          {formulario}
        </section>
        <Historial lista={lista} />
      </div>
    </>
  )
}

function Formulario({
  opciones,
  inicial,
  alEnviar,
}: {
  opciones: PagoReserva[]
  inicial: string
  alEnviar: (folio: string) => void
}) {
  const { client } = useAuth()
  const [reserva, setReserva] = useState(inicial)
  const [recibido, setRecibido] = useState('0')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()
  const elegida = opciones.find((o) => o.id === reserva)
  const monto = leerMonto(recibido)
  const completo = !!elegida && monto !== null && monto >= elegida.neto
  const listo = !!elegida && monto !== null && !completo && texto.trim().length >= 10 && !enviando

  if (opciones.length === 0)
    return (
      <p className={s.atenuado}>
        No tienes pagos que reclamar. Puedes hacerlo cuando pasen 48 horas del evento, que es lo que
        puede tardar la pasarela.
      </p>
    )

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!listo || monto === null) return
    setEnviando(true)
    setError(undefined)
    try {
      alEnviar(await crearReclamacion(client, reserva, monto, texto.trim()))
    } catch (err) {
      setError((err as Error).message)
      setEnviando(false)
    }
  }

  return (
    <form className={f.formulario} onSubmit={(e) => void enviar(e)}>
      <label className={s.campo}>
        Reserva
        <select value={reserva} onChange={(e) => setReserva(e.target.value)}>
          <option value="">Elige la reserva</option>
          {opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {nombreReserva(o)} · {formatDate(o.dia)} · {o.folio}
            </option>
          ))}
        </select>
      </label>
      <div className={f.montos}>
        <div className={s.campo}>
          Lo que te toca
          <output className={f.esperado}>
            {elegida ? pesos(elegida.neto) : 'Elige la reserva'}
          </output>
        </div>
        <label className={s.campo}>
          Lo que recibiste
          <input
            inputMode="decimal"
            value={recibido}
            maxLength={14}
            aria-invalid={monto === null || completo}
            onChange={(e) => setRecibido(e.target.value)}
          />
        </label>
      </div>
      {monto === null && (
        <p className={s.error}>Escribe el monto en pesos, por ejemplo 1250.50, o 0 si no llegó.</p>
      )}
      {completo && <p className={s.error}>Ya recibiste lo que te toca por esta reserva.</p>}
      <label className={s.campo}>
        ¿Qué pasó?
        <textarea
          value={texto}
          maxLength={1000}
          placeholder="Cuéntanos qué esperabas y qué recibiste"
          onChange={(e) => setTexto(e.target.value)}
        />
        <span className={s.contador}>{texto.trim().length} de 1000, mínimo 10</span>
      </label>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={s.botonOscuro} disabled={!listo}>
        {enviando ? 'Enviando…' : 'Enviar reclamación'}
      </button>
    </form>
  )
}

function Historial({ lista }: { lista: Reclamacion[] }) {
  return (
    <section className={s.tarjeta} aria-labelledby="tus-reclamaciones">
      <h2 id="tus-reclamaciones">Tus reclamaciones</h2>
      {lista.length === 0 ? (
        <p className={s.atenuado}>No has enviado ninguna.</p>
      ) : (
        <ul className={f.historial}>
          {lista.map((r) => (
            <li key={r.id}>
              <div className={f.cabPago}>
                <div>
                  <strong>{nombreReserva(r)}</strong>
                  <small>
                    {r.folio} · {r.reservaFolio} · {formatDate(r.creada)}
                  </small>
                </div>
                <Estado {...estadoReclamacion(r)} />
              </div>
              <p className={s.atenuado}>
                Te toca {pesos(r.esperado)} y recibiste {pesos(r.recibido)}.
              </p>
              <p className={f.texto}>{r.descripcion}</p>
              {r.respuesta ? (
                <p className={s.cita}>
                  <strong>Respuesta de ORGANICE: </strong>
                  {r.respuesta}
                </p>
              ) : (
                <p className={s.atenuado}>
                  Te respondemos antes del {formatDateTime(r.responder)}.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
