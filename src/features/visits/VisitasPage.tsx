import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AltoSuave } from '@/features/provider/calendar/AltoSuave'
import { AppHeader } from '@/shared/components'
import { cambiarHora, cancelarVisita, mensaje, misVisitas, vigente, type Visita } from './api'
import { ElegirHora } from './ElegirHora'
import { useHorasLibres } from './useHorasLibres'
import { diaDe, horaDe } from './textos'
import s from './visitas.module.css'

// RF-040 · Las visitas del cliente: las que vienen, para cambiarlas o cancelarlas, y las de antes.

const NAVEGACION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

export function VisitasPage() {
  const { client, session, loading } = useAuth()
  const [lista, setLista] = useState<Visita[]>()
  const [error, setError] = useState(false)
  const yo = session?.user.id

  useEffect(() => {
    if (!yo) return
    let activo = true
    misVisitas(client).then(
      (l) => activo && setLista(l),
      () => activo && setError(true),
    )
    return () => {
      activo = false
    }
  }, [client, yo])

  if (!loading && !session)
    return <Navigate to="/iniciar-sesion" replace state={{ desde: '/visitas' }} />

  const cambiar = (v: Visita) =>
    setLista((l) => l?.map((x) => (x.id === v.id ? { ...x, ...v } : x)))
  const proximas = lista?.filter(vigente) ?? []
  const anteriores = lista?.filter((v) => !vigente(v)) ?? []

  return (
    <div className={s.pagina}>
      <AppHeader links={NAVEGACION} celular={{ titulo: 'Mis visitas' }} />
      <main className={s.cuerpo}>
        <div>
          <h1>Mis visitas</h1>
          <p className={s.nota}>Los lugares que vas a conocer antes de apartar.</p>
        </div>
        {error && <p className={s.error}>No pudimos cargar tus visitas. Revisa tu internet.</p>}
        {!lista && !error && (
          <ul className={s.lista} aria-busy="true">
            <li className={s.cargando} />
            <li className={s.cargando} />
          </ul>
        )}
        {lista && proximas.length === 0 && (
          <div className={s.vacio}>
            <p>
              <strong>No tienes visitas agendadas.</strong> En la página de un salón puedes elegir
              un día para conocerlo.
            </p>
            <Link to="/buscar?categoria=salones" className={s.principal}>
              Buscar salones
            </Link>
          </div>
        )}
        {proximas.length > 0 && (
          <ul className={s.lista}>
            {proximas.map((v) => (
              <TarjetaVisita key={v.id} visita={v} onCambio={cambiar} />
            ))}
          </ul>
        )}
        {anteriores.length > 0 && (
          <section className={s.anteriores}>
            <h2>Anteriores</h2>
            <ul className={s.lista}>
              {anteriores.map((v) => (
                <TarjetaVisita key={v.id} visita={v} onCambio={cambiar} />
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}

function TarjetaVisita({ visita: v, onCambio }: { visita: Visita; onCambio: (v: Visita) => void }) {
  const { client } = useAuth()
  const [modo, setModo] = useState<'cambiar' | 'cancelar'>()
  const [inicio, setInicio] = useState<string>()
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()
  const { libres, error: sinRed } = useHorasLibres(
    modo === 'cambiar' ? (v.servicio?.id ?? undefined) : undefined,
    v.id,
  )

  async function hacer(accion: () => Promise<Visita>) {
    setGuardando(true)
    setError(undefined)
    try {
      onCambio(await accion())
      setModo(undefined)
      setInicio(undefined)
    } catch (e) {
      setError(mensaje(e))
    }
    setGuardando(false)
  }

  const estado =
    v.estado === 'cancelada'
      ? v.canceladaPor === 'proveedor'
        ? 'La canceló el negocio'
        : 'La cancelaste'
      : v.estado === 'realizada'
        ? 'Ya fuiste'
        : null

  return (
    <li className={s.visita} data-estado={v.estado}>
      <div className={s.fecha}>
        <strong>{horaDe(v.inicio)}</strong>
        <span>{diaDe(v.inicio)}</span>
      </div>
      <div className={s.datos}>
        <h3>
          <Link to={`/negocio/${v.negocio.slug}${v.servicio ? `?servicio=${v.servicio.id}` : ''}`}>
            {v.servicio?.nombre ?? v.negocio.nombre}
          </Link>
        </h3>
        <p className={s.nota}>
          {v.negocio.nombre} · {v.personas} {v.personas === 1 ? 'persona' : 'personas'}
        </p>
        {vigente(v) && v.direccion && (
          <p>
            {v.direccion}{' '}
            <a
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.direccion)}`}
              target="_blank"
              rel="noreferrer"
            >
              Cómo llegar
            </a>
          </p>
        )}
        {estado && (
          <p className={s.estado}>
            {estado}
            {v.motivo ? `: ${v.motivo}` : ''}
          </p>
        )}
      </div>
      {vigente(v) && (
        <div className={s.acciones}>
          <button
            type="button"
            className={s.secundario}
            aria-pressed={modo === 'cambiar'}
            onClick={() => setModo((m) => (m === 'cambiar' ? undefined : 'cambiar'))}
          >
            Cambiar hora
          </button>
          <button
            type="button"
            className={s.texto}
            aria-pressed={modo === 'cancelar'}
            onClick={() => setModo((m) => (m === 'cancelar' ? undefined : 'cancelar'))}
          >
            Cancelar
          </button>
        </div>
      )}
      <div className={s.abajo}>
        <AltoSuave>
          {modo === 'cambiar' ? (
            <div className={s.formulario}>
              <ElegirHora libres={libres} error={sinRed} elegida={inicio} onElegir={setInicio} />
              {libres === null && <p className={s.nota}>Este negocio ya no recibe visitas.</p>}
              {error && (
                <p className={s.error} role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className={s.principal}
                disabled={!inicio || guardando}
                onClick={() => inicio && void hacer(() => cambiarHora(client, v.id, inicio))}
              >
                {guardando ? 'Guardando…' : 'Cambiar a esta hora'}
              </button>
            </div>
          ) : modo === 'cancelar' ? (
            <div className={s.formulario}>
              <label className={s.campo}>
                <span>¿Por qué la cancelas? (opcional, le llega al negocio)</span>
                <textarea
                  value={motivo}
                  maxLength={200}
                  rows={2}
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </label>
              {error && (
                <p className={s.error} role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className={s.peligro}
                disabled={guardando}
                onClick={() => void hacer(() => cancelarVisita(client, v.id, motivo))}
              >
                {guardando ? 'Cancelando…' : 'Sí, cancelar la visita'}
              </button>
            </div>
          ) : null}
        </AltoSuave>
      </div>
    </li>
  )
}
