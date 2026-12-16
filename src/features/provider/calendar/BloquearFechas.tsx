import { useState } from 'react'
import { Alert, Calendar, type DayStatus, Select } from '@/shared/components'
import { formatDayMonth } from '@/shared/lib/formato'
import {
  DIAS,
  DIAS_CORTOS,
  fechasEntre,
  sumarMeses,
  type Agenda,
  type Bloqueo,
  type FechaAnual,
} from './agenda'
import type { DatosBloqueo, DatosSemanal } from './api'
import { CadaAnio } from './CadaAnio'
import { Ventana } from './Ventana'
import s from './calendario.module.css'

// RF-064 · Bloquear unas fechas (un día, vacaciones), ciertos días cada semana o los festivos y días
// propios de cada año.
export type ModoBloqueo = 'fechas' | 'semana' | 'anio'
const MODOS: { id: ModoBloqueo; texto: string }[] = [
  { id: 'fechas', texto: 'Unas fechas' },
  { id: 'semana', texto: 'Cada semana' },
  { id: 'anio', texto: 'Cada año' },
]

const LUNES_A_DOMINGO = [1, 2, 3, 4, 5, 6, 0]
const MAX_MOTIVO = 120

export function BloquearFechas({
  agenda,
  dia,
  servicio: servicioInicial,
  modo: modoInicial,
  onFechas,
  onSemanal,
  onAnuales,
  onEvento,
  onCerrar,
}: {
  agenda: Agenda
  /** Fecha con la que abre. */
  dia: string
  servicio: string | null
  modo: ModoBloqueo
  /** Guardan; si fallan, lanzan el error para mostrarlo aquí. */
  onFechas: (d: DatosBloqueo) => Promise<void>
  onSemanal: (d: DatosSemanal) => Promise<void>
  onAnuales: (fechas: FechaAnual[]) => Promise<void>
  /** Mejor anotarlo como evento, con los datos del cliente. */
  onEvento: (dia: string) => void
  onCerrar: () => void
}) {
  const { hoy, turnos, servicios } = agenda
  const limite = sumarMeses(hoy, 24)
  const inicial = dia < hoy ? hoy : dia
  const [modo, setModo] = useState(modoInicial)
  const [rango, setRango] = useState({ desde: inicial, hasta: inicial, abierto: false })
  const [mes, setMes] = useState(inicial.slice(0, 7))
  const [dias, setDias] = useState<number[]>([])
  const [hasta, setHasta] = useState('')
  const [turno, setTurno] = useState('')
  const [servicio, setServicio] = useState(servicioInicial ?? '')
  const [tipo, setTipo] = useState<Bloqueo['tipo']>('cerrado')
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<{ texto: string; intento: number }>()
  const [guardando, setGuardando] = useState(false)

  const fechas = fechasEntre(rango.desde, rango.hasta)
  const [anio, numMes] = mes.split('-').map(Number)
  const disponibles: Record<string, DayStatus> = {}
  for (const d of fechasEntre(`${mes}-01`, `${mes}-31`))
    if (d >= hoy && d <= limite) disponibles[d] = 'available'

  // Primer toque: desde. Segundo toque: hasta (o al revés, si es antes).
  const elegir = (d: string) =>
    setRango((r) =>
      r.abierto && d !== r.desde
        ? d < r.desde
          ? { desde: d, hasta: r.desde, abierto: false }
          : { desde: r.desde, hasta: d, abierto: false }
        : { desde: d, hasta: d, abierto: true },
    )

  const falla = (texto: string) => setError((e) => ({ texto, intento: (e?.intento ?? 0) + 1 }))

  async function guardar(cerrar: () => void) {
    const comun = { turno: turno || null, servicio: servicio || null, motivo }
    if (modo === 'semana') {
      if (!dias.length) return falla('Elige al menos un día de la semana.')
      if (hasta && hasta < hoy) return falla('La fecha final ya pasó.')
    } else if (fechas.length > 366) return falla('Puedes bloquear hasta un año a la vez.')
    setGuardando(true)
    try {
      if (modo === 'semana') await onSemanal({ ...comun, dias, hasta: hasta || null })
      else await onFechas({ ...comun, fechas, tipo })
      cerrar()
    } catch (e) {
      falla(e instanceof Error ? e.message : 'No pudimos guardar. Inténtalo de nuevo.')
      setGuardando(false)
    }
  }

  return (
    <Ventana titulo="Bloquear fechas" onCerrar={onCerrar}>
      {(cerrar) => (
        <>
          <div className={s.segmentos} role="group" aria-label="Qué quieres bloquear">
            {MODOS.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={modo === m.id}
                onClick={() => setModo(m.id)}
              >
                {m.texto}
              </button>
            ))}
          </div>
          {modo === 'anio' ? (
            <CadaAnio
              key="anio"
              hoy={hoy}
              lista={agenda.anuales}
              onGuardar={async (f) => {
                await onAnuales(f)
                cerrar()
              }}
            />
          ) : (
            <form
              className={s.formulario}
              onSubmit={(e) => {
                e.preventDefault()
                void guardar(cerrar)
              }}
            >
              {modo === 'fechas' ? (
                <div key="fechas" className={s.paso}>
                  <p className={s.elegidas} aria-live="polite">
                    {fechas.length === 1 ? (
                      <>
                        <strong>{formatDayMonth(rango.desde)}</strong>
                        {rango.abierto
                          ? ' · toca otra fecha para elegir varios días'
                          : ' · toca otra para cambiarla'}
                      </>
                    ) : (
                      <>
                        <strong>
                          {formatDayMonth(rango.desde)} al {formatDayMonth(rango.hasta)}
                        </strong>{' '}
                        · {fechas.length} días
                      </>
                    )}
                  </p>
                  <Calendar
                    year={anio}
                    month={numMes - 1}
                    days={disponibles}
                    selected={{ from: rango.desde, to: rango.hasta }}
                    onSelect={elegir}
                    onMonthChange={(a, m) => {
                      const nuevo = `${a}-${String(m + 1).padStart(2, '0')}`
                      if (nuevo >= hoy.slice(0, 7) && nuevo <= limite.slice(0, 7)) setMes(nuevo)
                    }}
                    showStatus={false}
                  />
                </div>
              ) : (
                <div key="semana" className={s.paso}>
                  <span className={s.etiqueta} id="dias-semana">
                    ¿Qué días cierras?
                  </span>
                  <div className={s.chips} role="group" aria-labelledby="dias-semana">
                    {LUNES_A_DOMINGO.map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-label={DIAS[d]}
                        aria-pressed={dias.includes(d)}
                        onClick={() =>
                          setDias((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]))
                        }
                      >
                        {DIAS_CORTOS[d]}
                      </button>
                    ))}
                  </div>
                  <label className={s.campo}>
                    Hasta (opcional)
                    <input
                      type="date"
                      min={hoy}
                      value={hasta}
                      onChange={(e) => setHasta(e.target.value)}
                    />
                  </label>
                </div>
              )}

              <label className={s.campo}>
                Horario
                <Select
                  value={turno}
                  options={[
                    { value: '', label: 'El día completo' },
                    ...turnos.map((t) => ({
                      value: t.id,
                      label: `${t.nombre} (${t.inicio} a ${t.fin})`,
                    })),
                  ]}
                  onChange={setTurno}
                />
              </label>
              {servicios.length > 1 && (
                <label className={s.campo}>
                  Servicio
                  <Select
                    value={servicio}
                    options={[
                      { value: '', label: 'Todos mis servicios' },
                      ...servicios.map((x) => ({ value: x.id, label: x.nombre })),
                    ]}
                    onChange={setServicio}
                  />
                </label>
              )}
              {modo === 'fechas' && (
                <div className={s.chips} role="group" aria-label="Por qué lo bloqueas">
                  <button
                    type="button"
                    aria-pressed={tipo === 'cerrado'}
                    onClick={() => setTipo('cerrado')}
                  >
                    No voy a atender
                  </button>
                  <button
                    type="button"
                    aria-pressed={tipo === 'vendido_fuera'}
                    onClick={() => setTipo('vendido_fuera')}
                  >
                    Lo vendí fuera de ORGANICE
                  </button>
                </div>
              )}
              {modo === 'fechas' && tipo === 'vendido_fuera' && (
                <div className={s.apertura}>
                  <p>¿Quieres guardar también el cliente, la hora y el precio?</p>
                  <button type="button" className={s.claro} onClick={() => onEvento(rango.desde)}>
                    Anotarlo como evento
                  </button>
                </div>
              )}
              <label className={s.campo}>
                Motivo (opcional, solo lo ves tú)
                <input
                  value={motivo}
                  maxLength={MAX_MOTIVO}
                  placeholder="Vacaciones, mantenimiento…"
                  onChange={(e) => setMotivo(e.target.value)}
                />
              </label>

              {error && (
                <Alert key={error.intento} type="error" title="No se guardó">
                  {error.texto}
                </Alert>
              )}
              <button type="submit" className={s.oscuro} disabled={guardando}>
                {guardando
                  ? 'Guardando…'
                  : modo === 'semana'
                    ? 'Guardar cierre'
                    : fechas.length === 1
                      ? 'Bloquear fecha'
                      : `Bloquear ${fechas.length} fechas`}
              </button>
            </form>
          )}
        </>
      )}
    </Ventana>
  )
}
