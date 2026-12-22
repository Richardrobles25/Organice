import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { AltoSuave } from '@/features/provider/calendar/AltoSuave'
import { agendarVisita, mensaje, misVisitas, vigente, type HorasLibres, type Visita } from './api'
import { ElegirHora } from './ElegirHora'
import { useHorasLibres } from './useHorasLibres'
import { cuando, duracion } from './textos'
import s from './visitas.module.css'

/**
 * RF-040 · En la ficha: conocer el lugar antes de apartar. Solo sale si el negocio recibe visitas.
 * Sin sesión, elegir la hora lleva a iniciar sesión y regresa aquí.
 */
export function AgendarVisita({
  servicio,
  negocio,
  className,
  horas,
  enVentana = false,
}: {
  servicio: string
  negocio: string
  className?: string
  /** Las horas libres, si ya las leyó la página; si no, la tarjeta las lee. */
  horas?: { libres: HorasLibres | null | undefined; error: boolean }
  /** Dentro de la ventana que abre "Agendar una visita": sin título y con la hora a la vista. */
  enVentana?: boolean
}) {
  const { client, session } = useAuth()
  const navegar = useNavigate()
  const lugar = useLocation()
  const yo = session?.user.id
  const propias = useHorasLibres(horas ? undefined : servicio)
  const { libres, error: sinRed } = horas ?? propias
  const [mia, setMia] = useState<Visita | null>()
  const [abierto, setAbierto] = useState(enVentana)
  const [inicio, setInicio] = useState<string>()
  const [personas, setPersonas] = useState(2)
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    if (!yo) return
    let activo = true
    misVisitas(client).then(
      (l) => activo && setMia(l.find((v) => vigente(v) && v.negocio.id === negocio) ?? null),
      () => activo && setMia(null),
    )
    return () => {
      activo = false
    }
  }, [client, yo, negocio])

  async function agendar() {
    if (!inicio) return
    if (!yo)
      return void navegar('/iniciar-sesion', {
        state: { desde: `${lugar.pathname}${lugar.search}` },
      })
    setGuardando(true)
    setError(undefined)
    try {
      setMia(await agendarVisita(client, servicio, inicio, personas, nota))
      setAbierto(false)
    } catch (e) {
      setError(mensaje(e))
    }
    setGuardando(false)
  }

  // Mientras no sepamos si recibe visitas, no se reserva lugar en la columna.
  if (!libres && !mia) return null
  const cuerpo = (
    <AltoSuave>
      {mia ? (
        <div className={s.agendada} role="status">
          <p>
            <strong>Tu visita es el {cuando(mia.inicio)}.</strong> Te recordamos un día antes.
          </p>
          <Link to="/visitas">Ver o cambiar mi visita</Link>
        </div>
      ) : (
        <div>
          <p className={s.nota}>
            Conócelo antes de apartar. Es gratis y dura{' '}
            {libres ? duracion(libres.minutos) : '1 hora'}.
          </p>
          {!abierto ? (
            <button type="button" className={s.secundario} onClick={() => setAbierto(true)}>
              Elegir día y hora
            </button>
          ) : (
            <div className={s.formulario}>
              <ElegirHora libres={libres} error={sinRed} elegida={inicio} onElegir={setInicio} />
              <label className={s.campo}>
                <span>¿Cuántos van?</span>
                <span className={s.contador}>
                  <button
                    type="button"
                    aria-label="Menos personas"
                    disabled={personas <= 1}
                    onClick={() => setPersonas((n) => n - 1)}
                  >
                    −
                  </button>
                  <output>{personas}</output>
                  <button
                    type="button"
                    aria-label="Más personas"
                    disabled={personas >= 10}
                    onClick={() => setPersonas((n) => n + 1)}
                  >
                    +
                  </button>
                </span>
              </label>
              <label className={s.campo}>
                <span>¿Qué puntos te gustaría revisar en tu visita? (opcional)</span>
                <textarea
                  value={nota}
                  maxLength={300}
                  rows={2}
                  placeholder="Por ejemplo: el salón montado para 200, la cocina, los baños y el estacionamiento"
                  onChange={(e) => setNota(e.target.value)}
                />
              </label>
              {error && (
                <p className={s.error} role="alert">
                  {error}
                </p>
              )}
              <button
                type="button"
                className={s.principal}
                disabled={!inicio || guardando}
                onClick={() => void agendar()}
              >
                {guardando
                  ? 'Agendando…'
                  : inicio
                    ? `Agendar a las ${inicio.slice(11, 16)}`
                    : 'Elige una hora'}
              </button>
            </div>
          )}
        </div>
      )}
    </AltoSuave>
  )
  if (enVentana) return cuerpo
  return (
    <section className={`${className ?? ''} ${s.tarjeta}`}>
      <h2>Visita el lugar</h2>
      {cuerpo}
    </section>
  )
}
