import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert, Calendar, toIsoDay } from '@/shared/components'
import { addDays, formatDayMonth, todayIn } from '@/shared/lib/formato'
import { calendario, type TurnoDia } from './api'
import { Avisame } from './Avisame'
import { avisoSinAbrir, diaSinAbrir, estadoPorDia } from './estados'
import s from './ficha.module.css'

type Props = {
  servicio: string
  fecha: string
  /** RF-126 · Días seguidos elegidos y cuántos permite el servicio. */
  dias: number
  diasMax: number
  turno: string
  onFecha: (fecha: string) => void
  onTurno: (turno: TurnoDia) => void
  /** Dice si el día elegido todavía no abre. */
  onSinAbrir: (sinAbrir: boolean) => void
}

const hora = (t: string) => t.slice(0, 5)
const mesDe = (dia: string) => {
  const [anio, mes] = dia.split('-').map(Number)
  return { anio, mes: mes - 1 }
}

/** RF-021 · Calendario del servicio y los turnos del día elegido. */
export function Disponibilidad({
  servicio,
  fecha,
  dias,
  diasMax,
  turno,
  onFecha,
  onTurno,
  onSinAbrir,
}: Props) {
  const { client } = useAuth()
  const [mes, setMes] = useState(() => mesDe(fecha || todayIn()))
  const [carga, setCarga] = useState<{ clave: string; turnos?: TurnoDia[] }>()
  const numero = String(mes.mes + 1).padStart(2, '0')
  // Dos meses a la vista (en celular, solo el primero).
  const siguiente = new Date(mes.anio, mes.mes + 1, 1)
  const desde = `${mes.anio}-${numero}-01`
  const hasta = toIsoDay(new Date(mes.anio, mes.mes + 2, 0))
  const clave = `${servicio}|${desde}`

  useEffect(() => {
    let activo = true
    calendario(client, servicio, desde, hasta).then(
      (turnos) => activo && setCarga({ clave, turnos }),
      () => activo && setCarga({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, servicio, desde, hasta, clave])

  const actual = carga?.clave === clave ? carga : undefined
  const delDia = actual?.turnos?.filter((t) => t.day === fecha) ?? []
  const esteMes = mesDe(todayIn())
  // Solo se sabe del día elegido mientras su mes está a la vista.
  const cerrado = diaSinAbrir(delDia, fecha)
  const sinAbrir = avisoSinAbrir(actual?.turnos ?? [])
  const visto = delDia.length > 0
  const ultimo = fecha && addDays(fecha, dias - 1)
  useEffect(() => {
    if (visto) onSinAbrir(cerrado)
  }, [visto, cerrado, onSinAbrir])

  return (
    <>
      {actual && !actual.turnos && (
        <Alert type="error" title="No pudimos cargar el calendario">
          Revisa tu internet y recarga la página.
        </Alert>
      )}
      <div className={s.meses} aria-busy={!actual}>
        <Calendar
          year={mes.anio}
          month={mes.mes}
          days={estadoPorDia(actual?.turnos ?? [])}
          selected={fecha ? { from: fecha, to: ultimo } : undefined}
          onSelect={onFecha}
          selectUnopened
          onMonthChange={(anio, m) => {
            // No se retrocede a meses que ya pasaron.
            if (anio * 12 + m >= esteMes.anio * 12 + esteMes.mes) setMes({ anio, mes: m })
          }}
        />
        <Calendar
          year={siguiente.getFullYear()}
          month={siguiente.getMonth()}
          days={estadoPorDia(actual?.turnos ?? [])}
          selected={fecha ? { from: fecha, to: ultimo } : undefined}
          onSelect={onFecha}
          selectUnopened
        />
      </div>
      {cerrado ? (
        <Avisame servicio={servicio} dia={fecha} />
      ) : (
        sinAbrir && (
          <p key={sinAbrir} className={s.sinAbrir} role="status">
            {sinAbrir} Toca una y te avisamos cuando la abra.
          </p>
        )
      )}
      {diasMax > 1 && fecha && visto && !cerrado && (
        <p className={s.rango} role="status">
          {dias > 1 ? (
            <>
              <strong>
                {dias} días: del {formatDayMonth(fecha)} al {formatDayMonth(ultimo)}.
              </strong>{' '}
              {turno ? 'Toca otra fecha para cambiarlos.' : 'Ahora elige el turno.'}
            </>
          ) : (
            <>
              <strong>¿Varios días?</strong> Toca también el último, hasta el{' '}
              {formatDayMonth(addDays(fecha, diasMax - 1))}. Si es uno solo, elige el turno.
            </>
          )}
        </p>
      )}
      {fecha && visto && !cerrado && (
        <fieldset className={s.turnos}>
          <legend>Turnos del {formatDayMonth(fecha)}</legend>
          {delDia.map((t) => (
            <button
              key={t.shift_id}
              type="button"
              aria-pressed={turno === t.shift_id}
              disabled={t.state !== 'libre'}
              onClick={() => onTurno(t)}
            >
              <strong>{t.shift_name}</strong>
              <span>
                {hora(t.start_time)} a {hora(t.end_time)}
              </span>
              <span>
                {t.state === 'libre'
                  ? 'Libre'
                  : t.state === 'ocupado'
                    ? 'Apartado'
                    : 'No disponible'}
              </span>
            </button>
          ))}
        </fieldset>
      )}
    </>
  )
}
