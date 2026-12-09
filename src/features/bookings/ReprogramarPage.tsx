import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, Calendar, toIsoDay } from '@/shared/components'
import type { DayStatus } from '@/shared/components'
import { formatDate, formatDayMonth, todayIn } from '@/shared/lib/formato'
import { calendarioServicio, leerReservas, pedirCambio, type Reserva, type TurnoDia } from './api'
import { Marco } from './Marco'
import s from './Reservas.module.css'

// Bloque A2 · RF-038 · Reprogramar (Figma · "10 · Reprogramar reserva"). El calendario es el del
// sistema, con los puntos de disponibilidad. Solo se eligen turnos libres; la reserva conserva su
// estado y el cambio queda pedido hasta que el proveedor responde.

const mesDe = (dia: string) => {
  const [anio, mes] = dia.split('-').map(Number)
  return { anio, mes: mes - 1 }
}

function estadoPorDia(turnos: TurnoDia[]): Record<string, DayStatus> {
  const porDia = new Map<string, TurnoDia['state'][]>()
  for (const t of turnos) porDia.set(t.day, [...(porDia.get(t.day) ?? []), t.state])
  const dias: Record<string, DayStatus> = {}
  for (const [dia, estados] of porDia) {
    const libres = estados.filter((e) => e === 'libre').length
    dias[dia] =
      libres === estados.length
        ? 'available'
        : libres > 0
          ? 'partial'
          : estados.includes('ocupado')
            ? 'busy'
            : 'unavailable'
  }
  return dias
}

export function ReprogramarPage() {
  return (
    <Marco activo="/reservas" titulo="Cambiar fecha">
      <Reprogramar />
    </Marco>
  )
}

function Reprogramar() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const navigate = useNavigate()
  const [r, setR] = useState<Reserva | null>()
  const [mes, setMes] = useState(() => mesDe(todayIn()))
  const [turnos, setTurnos] = useState<{ clave: string; lista: TurnoDia[] }>()
  const [dia, setDia] = useState('')
  const [turno, setTurno] = useState('')
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let vigente = true
    leerReservas(client).then(
      (l) => {
        if (!vigente) return
        const x = l.find((y) => y.id === id) ?? null
        setR(x)
        if (x) setMes(mesDe(x.dia))
      },
      () => vigente && setR(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  const servicio = r?.servicio_id
  const desde = `${mes.anio}-${String(mes.mes + 1).padStart(2, '0')}-01`
  const hasta = toIsoDay(new Date(mes.anio, mes.mes + 1, 0))
  const clave = `${servicio}|${desde}`
  useEffect(() => {
    if (!servicio) return
    let vigente = true
    calendarioServicio(client, servicio, desde, hasta).then(
      (lista) => vigente && setTurnos({ clave, lista }),
      () => vigente && setTurnos({ clave, lista: [] }),
    )
    return () => {
      vigente = false
    }
  }, [client, servicio, desde, hasta, clave])

  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (
    r === null ||
    !['confirmada', 'anticipo_pagado', 'pagada'].includes(r.status) ||
    r.cambio_pendiente
  )
    return <p className={s.vacio}>Esta reserva no se puede reprogramar ahora.</p>

  const lista = turnos?.clave === clave ? turnos.lista : []
  const libresDelDia = lista.filter((t) => t.day === dia && t.state === 'libre')
  const elegido = libresDelDia.find((t) => t.shift_id === turno)
  const hoy = mesDe(todayIn())

  async function enviar() {
    setEnviando(true)
    setError(undefined)
    try {
      await pedirCambio(client, r!.id, dia, turno, motivo.trim() || undefined)
      navigate(`/reservas/${r!.id}`, {
        replace: true,
        state: {
          aviso: 'Enviamos tu solicitud de cambio. Te avisamos cuando el proveedor responda.',
        },
      })
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Reprogramar reserva</h1>
          <p className={s.atenuado}>
            {r.proveedor} · elige otra fecha libre y el proveedor la acepta.
          </p>
        </div>
        <Link to={`/reservas/${r.id}`} className={s.boton}>
          Volver al detalle
        </Link>
      </header>
      {error && <Alert type="error" title={error} />}

      <div className={s.dos}>
        <div className={s.columna}>
          <section className={s.tarjeta} aria-label="Elige tu nueva fecha" aria-busy={!turnos}>
            <h2>Elige tu nueva fecha</h2>
            <Calendar
              year={mes.anio}
              month={mes.mes}
              days={estadoPorDia(lista)}
              selected={dia ? { from: dia, to: dia } : undefined}
              onSelect={(d) => {
                setDia(d)
                setTurno('')
              }}
              onMonthChange={(anio, m) => {
                if (anio * 12 + m >= hoy.anio * 12 + hoy.mes) setMes({ anio, mes: m })
              }}
            />
          </section>
          <section className={s.tarjeta} aria-labelledby="turno-nuevo">
            <h2 id="turno-nuevo">Turno</h2>
            {!dia ? (
              <p className={s.nota}>Primero elige un día en el calendario.</p>
            ) : libresDelDia.length === 0 ? (
              <p className={s.nota}>
                El {formatDayMonth(dia)} no tiene turnos libres. Elige otro día.
              </p>
            ) : (
              <div className={s.chips} role="group" aria-label="Turnos libres">
                {libresDelDia.map((t) => (
                  <button
                    key={t.shift_id}
                    type="button"
                    aria-pressed={turno === t.shift_id}
                    onClick={() => setTurno(t.shift_id)}
                  >
                    {t.shift_name} · {t.start_time.slice(0, 5)} a {t.end_time.slice(0, 5)}
                  </button>
                ))}
              </div>
            )}
            <label className={s.campo}>
              Motivo del cambio (opcional)
              <input value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} />
            </label>
          </section>
        </div>

        <aside className={s.columna}>
          <section className={s.tarjeta} aria-labelledby="resumen-cambio">
            <h2 id="resumen-cambio">Resumen del cambio</h2>
            <dl className={s.filas}>
              <div>
                <dt>Fecha actual</dt>
                <dd>
                  {formatDate(r.dia)}
                  {r.turno ? ` · ${r.turno.toLowerCase()}` : ''}
                </dd>
              </div>
              <div>
                <dt>Fecha nueva</dt>
                <dd>{dia ? formatDate(dia) : 'Sin elegir'}</dd>
              </div>
              <div>
                <dt>Turno</dt>
                <dd>{elegido ? elegido.shift_name : 'Sin elegir'}</dd>
              </div>
              <div>
                <dt>Cargo por reprogramar</dt>
                <dd>$0</dd>
              </div>
            </dl>
            <p className={s.nota}>
              Este proveedor no cobra por cambiar la fecha. Si lo hiciera, el cargo aparece aquí
              antes de enviar.
            </p>
            <Button disabled={!elegido} loading={enviando} onClick={() => void enviar()}>
              Enviar solicitud de cambio
            </Button>
          </section>
          <div className={s.aviso}>
            <strong>Mientras el proveedor responde</strong>
            <span>
              Tu fecha actual sigue apartada y tu reserva no cambia de estado. Si no puede, la
              conservas sin costo.
            </span>
          </div>
        </aside>
      </div>
    </>
  )
}
