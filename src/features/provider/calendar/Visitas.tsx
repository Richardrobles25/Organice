import { useState } from 'react'
import type { DiaVisitas, Rango, Visita } from '@/features/visits/api'
import { siguienteRango, textoRangos } from '@/features/visits/horas'
import { Rangos } from '@/features/visits/Rangos'
import { formatDateLong } from '@/shared/lib/formato'
import { AltoSuave } from './AltoSuave'
import { DIAS_CORTOS, diaSemana, fechasEntre, resumenDia, type Agenda } from './agenda'
import s from './calendario.module.css'

// RF-040 · El calendario de visitas: qué días se reciben, a qué horas, y las que ya están agendadas.
// El horario de siempre va por día de la semana; cada fecha se puede abrir, cambiar o cerrar sola.

const mayuscula = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

type EstadoVisitas = 'visitas' | 'sin_visitas' | 'bloqueado'

const NOMBRES: Record<EstadoVisitas, string> = {
  visitas: 'Recibe visitas',
  sin_visitas: 'Sin visitas',
  bloqueado: 'Día cerrado',
}

/** Las visitas agendadas de un día. */
const visitasDe = (agenda: Agenda | undefined, dia: string) =>
  (agenda?.tareas ?? []).flatMap((t) => (t.visita && t.dia === dia ? [t.visita] : []))

/** El día cerrado en Reservas tampoco recibe visitas. */
function estadoDe(agenda: Agenda | undefined, info: DiaVisitas | undefined, dia: string) {
  const d = agenda?.dias.find((x) => x.dia === dia)
  if (agenda && d && resumenDia(agenda, d).estado === 'bloqueado') return 'bloqueado'
  return info?.horarios.length ? 'visitas' : 'sin_visitas'
}

export function LeyendaVisitas() {
  return (
    <ul className={s.leyenda}>
      {(Object.keys(NOMBRES) as EstadoVisitas[]).map((e) => (
        <li key={e} data-estado={e}>
          {NOMBRES[e]}
        </li>
      ))}
      <li data-especial="">Solo ese día</li>
      <li data-tareas="">Visitas agendadas</li>
    </ul>
  )
}

export function VistaMesVisitas({
  agenda,
  dias,
  mes,
  desde,
  hasta,
  hoy,
  elegido,
  onElegir,
}: {
  agenda: Agenda | undefined
  /** Sin datos todavía: se dibujan los días vacíos. */
  dias: DiaVisitas[] | undefined
  mes: string
  desde: string
  hasta: string
  hoy: string
  elegido: string
  onElegir: (dia: string) => void
}) {
  const fechas = fechasEntre(desde, hasta)
  const semanas = Array.from({ length: fechas.length / 7 }, (_, i) =>
    fechas.slice(i * 7, i * 7 + 7),
  )
  return (
    <table className={s.mes} aria-busy={!dias}>
      <thead>
        <tr>
          {semanas[0]!.map((d) => (
            <th key={diaSemana(d)} scope="col">
              {DIAS_CORTOS[diaSemana(d)]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {semanas.map((semana, fila) => (
          <tr key={fila}>
            {semana.map((d, col) => {
              if (!d.startsWith(mes)) return <td key={col} />
              const info = dias?.find((x) => x.dia === d)
              const estado = info ? estadoDe(agenda, info, d) : undefined
              const agendadas = visitasDe(agenda, d).filter((v) => v.estado !== 'cancelada')
              const pasado = d < hoy
              const h = info?.horarios ?? []
              const texto =
                estado === 'bloqueado'
                  ? 'Cerrado'
                  : h.length
                    ? `${h[0]!.inicio}–${h[0]!.fin}${h.length > 1 ? ` +${h.length - 1}` : ''}`
                    : ''
              return (
                <td key={col}>
                  <button
                    type="button"
                    className={s.dia}
                    data-estado={estado ?? 'cargando'}
                    data-especial={(info?.especial && !pasado) || undefined}
                    data-pasado={pasado || undefined}
                    data-hoy={d === hoy || undefined}
                    aria-pressed={d === elegido}
                    aria-label={[
                      formatDateLong(d),
                      estado && NOMBRES[estado],
                      h.length && estado !== 'bloqueado' ? `de ${textoRangos(h)}` : '',
                      info?.especial ? 'solo ese día' : '',
                      agendadas.length
                        ? `${agendadas.length} ${agendadas.length === 1 ? 'visita' : 'visitas'}`
                        : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    onClick={() => onElegir(d)}
                  >
                    <strong key={d}>{Number(d.slice(8))}</strong>
                    <span key={`${d}|${texto}`}>{texto}</span>
                    {agendadas.length > 0 && (
                      <i key={`${d}v`} className={s.marca} aria-hidden="true">
                        {agendadas.length}
                      </i>
                    )}
                  </button>
                </td>
              )
            })}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** El día elegido: su horario de visitas, cómo cambiarlo solo ese día, y quién viene. */
export function PanelVisitas({
  agenda,
  info,
  hoy,
  ocupado,
  onGuardar,
  onVer,
}: {
  agenda: Agenda | undefined
  info: DiaVisitas
  hoy: string
  ocupado: boolean
  /** `null`: volver al horario de siempre; `[]`: sin visitas ese día. */
  onGuardar: (dia: string, horarios: Rango[] | null) => Promise<boolean>
  onVer: (v: Visita) => void
}) {
  const { dia } = info
  const [editando, setEditando] = useState<{ dia: string; rangos: Rango[] }>()
  const rangos = editando?.dia === dia ? editando.rangos : undefined
  const estado = estadoDe(agenda, info, dia)
  const pasado = dia < hoy
  const agendadas = visitasDe(agenda, dia)
  const puedeCambiar = !pasado && estado !== 'bloqueado'

  const guardar = async (horarios: Rango[] | null) => {
    if (await onGuardar(dia, horarios)) setEditando(undefined)
  }

  return (
    <section className={s.tarjeta} aria-labelledby="dia-visitas">
      <AltoSuave>
        <div key={dia} className={s.contenido}>
          <div className={s.filaTitulo}>
            <h3 id="dia-visitas">{mayuscula(formatDateLong(dia))}</h3>
            <span className={s.estado} data-estado={estado}>
              {NOMBRES[estado]}
            </span>
          </div>

          {estado === 'bloqueado' ? (
            <p className={s.atenuado}>
              Este día está cerrado en Reservas, así que tampoco hay visitas.
            </p>
          ) : rangos ? (
            <div className={s.editarVisitas}>
              <Rangos
                rangos={rangos}
                nombre="Este día"
                vacio="Sin visitas este día"
                nuevo={(r) => r}
                onCambio={(r) => setEditando({ dia, rangos: r })}
              />
              <div className={s.botones}>
                <button
                  type="button"
                  className={s.oscuro}
                  disabled={ocupado}
                  onClick={() => void guardar(rangos)}
                >
                  Guardar este día
                </button>
                <button
                  type="button"
                  className={s.claro}
                  disabled={ocupado}
                  onClick={() => setEditando(undefined)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <>
              <p>
                {info.horarios.length ? (
                  <>
                    De <strong>{textoRangos(info.horarios)}</strong>.
                  </>
                ) : (
                  'No recibes visitas este día.'
                )}{' '}
                <span className={s.atenuado}>
                  {info.especial ? 'Solo este día.' : 'Tu horario de siempre.'}
                </span>
              </p>
              {puedeCambiar && (
                <div className={s.botones}>
                  {info.horarios.length ? (
                    <>
                      <button
                        type="button"
                        className={s.contorno}
                        disabled={ocupado}
                        onClick={() => setEditando({ dia, rangos: info.horarios })}
                      >
                        Cambiar solo este día
                      </button>
                      <button
                        type="button"
                        className={s.claro}
                        disabled={ocupado}
                        onClick={() => void guardar([])}
                      >
                        Sin visitas este día
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className={s.oscuro}
                      disabled={ocupado}
                      onClick={() => setEditando({ dia, rangos: [siguienteRango(undefined)] })}
                    >
                      Abrir este día
                    </button>
                  )}
                  {info.especial && (
                    <button
                      type="button"
                      className={s.claro}
                      disabled={ocupado}
                      onClick={() => void guardar(null)}
                    >
                      Volver al horario de siempre
                    </button>
                  )}
                </div>
              )}
            </>
          )}

          {agendadas.length > 0 && (
            <div className={s.tareasDia}>
              <h4>
                {agendadas.length === 1 ? 'Viene 1 visita' : `Vienen ${agendadas.length} visitas`}
              </h4>
              <ul className={s.tareas}>
                {agendadas.map((v) => (
                  <li key={v.id} className={s.tarea} data-visita="">
                    <div>
                      <i aria-hidden="true" />
                      <span>
                        <strong>{v.cliente ?? 'Cliente'}</strong>
                        <small>
                          {[
                            `${v.inicio.slice(11, 16)} a ${v.fin.slice(11, 16)}`,
                            `${v.personas} ${v.personas === 1 ? 'persona' : 'personas'}`,
                            v.servicio?.nombre,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                    </div>
                    <button
                      type="button"
                      className={s.claro}
                      aria-label={`Ver la visita de ${v.cliente ?? 'un cliente'}`}
                      onClick={() => onVer(v)}
                    >
                      Ver
                    </button>
                  </li>
                ))}
              </ul>
              {rangos && (
                <p className={s.atenuado}>
                  Las visitas ya agendadas se quedan aunque cambies el horario. Si no puedes
                  atenderlas, cancélalas.
                </p>
              )}
            </div>
          )}
          {pasado && agendadas.length === 0 && <p className={s.atenuado}>Este día ya pasó.</p>}
          {dia === hoy && puedeCambiar && (
            <p className={s.atenuado}>
              Las visitas se agendan con al menos un día de anticipación: hoy ya no llegan nuevas.
            </p>
          )}
        </div>
      </AltoSuave>
    </section>
  )
}
