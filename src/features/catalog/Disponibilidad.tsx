import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert, Calendar, toIsoDay } from '@/shared/components'
import { addDays, formatDayMonth, todayIn } from '@/shared/lib/formato'
import { calendario, horasInicio, type HorasInicio, type TurnoDia } from './api'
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
  // RF-067 · Un servicio por horas tiene una sola fila por día, sin turno: se eligen las horas.
  const porHoras = delDia.length === 1 && !delDia[0].shift_id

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
      {fecha && visto && !cerrado && porHoras && (
        <HorasDelDia
          servicio={servicio}
          dia={fecha}
          fila={delDia[0]}
          elegida={turno}
          onElegir={onTurno}
        />
      )}
      {fecha && visto && !cerrado && !porHoras && (
        <fieldset className={s.turnos}>
          <legend>Turnos del {formatDayMonth(fecha)}</legend>
          {delDia.map((t) => (
            <button
              key={t.shift_id ?? t.day}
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

/** RF-067 · Las horas a las que puede empezar el evento ese día, las que ofrece el proveedor. */
function HorasDelDia({
  servicio,
  dia,
  fila,
  elegida,
  onElegir,
}: {
  servicio: string
  dia: string
  fila: TurnoDia
  elegida: string
  onElegir: (turno: TurnoDia) => void
}) {
  const { client } = useAuth()
  const clave = `${servicio}|${dia}`
  const [carga, setCarga] = useState<{ clave: string; horas?: HorasInicio | null }>()

  useEffect(() => {
    let activo = true
    horasInicio(client, servicio, dia).then(
      (horas) => activo && setCarga({ clave, horas }),
      () => activo && setCarga({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, servicio, dia, clave])

  // Mientras llega el día nuevo se quedan las horas del anterior, para que nada brinque.
  const datos = carga?.horas
  const libres = datos?.inicios.filter((i) => i.libre) ?? []
  const horas = datos ? `${datos.horas % 1 === 0 ? datos.horas : datos.horas.toFixed(1)} horas` : ''

  return (
    <fieldset className={s.turnos} aria-busy={carga?.clave !== clave}>
      <legend>¿A qué hora empieza tu evento el {formatDayMonth(dia)}?</legend>
      {carga && carga.horas === undefined && (
        <p className={s.nota} role="alert">
          No pudimos cargar las horas. Revisa tu internet e intenta de nuevo.
        </p>
      )}
      {datos && (
        <p className={s.nota}>
          Se renta por {horas}: la hora de fin se calcula sola.
          {datos.maximoAlDia === 1 && ' Solo se recibe un evento al día.'}
        </p>
      )}
      {datos && libres.length === 0 && (
        <p className={s.nota} role="status">
          Ese día ya no quedan horas libres. Elige otro día.
        </p>
      )}
      <div className={s.horas}>
        {libres.map((i) => (
          <button
            key={i.hora}
            type="button"
            aria-pressed={elegida === i.hora}
            aria-label={`De ${i.hora} a ${i.fin}`}
            onClick={() =>
              onElegir({
                ...fila,
                shift_name: `De ${i.hora} a ${i.fin}`,
                start_time: i.hora,
                end_time: i.fin,
                inicio: i.hora,
                horas: datos?.horas,
              })
            }
          >
            <strong>{i.hora}</strong>
            <span>a {i.fin}</span>
          </button>
        ))}
      </div>
    </fieldset>
  )
}
