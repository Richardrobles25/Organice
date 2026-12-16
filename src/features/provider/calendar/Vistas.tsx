import { Link } from 'react-router'
import { formatDateLong, formatDayMonth } from '@/shared/lib/formato'
import { dinero, tipoEvento } from '../reservas/reservas'
import {
  bloqueosDe,
  DIAS_CORTOS,
  diaSemana,
  estaAbierta,
  estadoCelda,
  esperanDia,
  fechasEntre,
  juntar,
  NOMBRE_ESTADO,
  reservasDe,
  resumenDia,
  semanaDe,
  sinPago,
  textoBloqueo,
  type Agenda,
  type Bloqueo,
  type Celda,
  type Estado,
  type ReservaAgenda,
} from './agenda'
import s from './calendario.module.css'

// RF-064 · Vistas de mes, semana y día (Figma · "Calendario · vista mensual, semanal y diaria").

const titulo = (r: ReservaAgenda) => `${tipoEvento(r.tipoEvento)} · ${r.cliente}`
const nombreTurno = (a: Agenda, id: string | null) => a.turnos.find((t) => t.id === id)?.nombre

export function Etiqueta({ estado }: { estado: Estado }) {
  return (
    <span className={s.estado} data-estado={estado}>
      {NOMBRE_ESTADO[estado]}
    </span>
  )
}

/** "Sin abrir" solo se explica cuando hay fechas así a la vista. */
export function Leyenda({ sinAbrir }: { sinAbrir: boolean }) {
  return (
    <ul className={s.leyenda}>
      {(Object.keys(NOMBRE_ESTADO) as Estado[])
        .filter((e) => e !== 'sin_abrir' || sinAbrir)
        .map((e) => (
          <li key={e} data-estado={e}>
            {NOMBRE_ESTADO[e]}
          </li>
        ))}
    </ul>
  )
}

// ------------------------------------------------------------ Mes
export function VistaMes({
  agenda,
  mes,
  desde,
  hasta,
  elegido,
  onElegir,
}: {
  /** Sin datos todavía: se dibujan los días vacíos. */
  agenda: Agenda | undefined
  mes: string
  desde: string
  hasta: string
  elegido: string
  onElegir: (dia: string) => void
}) {
  const fechas = fechasEntre(desde, hasta)
  const semanas = Array.from({ length: fechas.length / 7 }, (_, i) =>
    fechas.slice(i * 7, i * 7 + 7),
  )
  return (
    <table className={s.mes} aria-busy={!agenda}>
      <thead>
        <tr>
          {semanas[0].map((d) => (
            <th key={diaSemana(d)} scope="col">
              {DIAS_CORTOS[diaSemana(d)]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {/* Los cuadros se quedan en su lugar al cambiar de mes; solo entra lo que dicen. */}
        {semanas.map((semana, fila) => (
          <tr key={fila}>
            {semana.map((d, col) => {
              if (!d.startsWith(mes)) return <td key={col} />
              const info = agenda?.dias.find((x) => x.dia === d)
              const r = agenda && info && resumenDia(agenda, info)
              const esperan = agenda ? esperanDia(agenda.ventana, d) : 0
              // Lo que se lee dentro del cuadro (en celular solo queda el color).
              const texto = !r
                ? ''
                : r.reservas.length
                  ? titulo(r.reservas[0]) +
                    (r.reservas.length > 1 ? ` +${r.reservas.length - 1}` : '')
                  : r.estado === 'bloqueado'
                    ? r.bloqueos[0]
                      ? textoBloqueo(r.bloqueos[0])
                      : 'Cerrado'
                    : r.estado === 'sin_abrir'
                      ? esperan > 0
                        ? `${esperan} ${esperan === 1 ? 'espera' : 'esperan'}`
                        : ''
                      : r.parcial
                        ? 'Bloqueado en parte'
                        : ''
              return (
                <td key={col}>
                  <button
                    type="button"
                    className={s.dia}
                    data-estado={r?.estado ?? 'cargando'}
                    data-parcial={r?.parcial || undefined}
                    data-pasado={r?.pasado || undefined}
                    data-hoy={d === agenda?.hoy || undefined}
                    aria-pressed={d === elegido}
                    aria-label={[formatDateLong(d), r && NOMBRE_ESTADO[r.estado], texto]
                      .filter(Boolean)
                      .join(', ')}
                    onClick={() => onElegir(d)}
                  >
                    <strong key={d}>{Number(d.slice(8))}</strong>
                    <span key={`${d}|${texto}`}>{texto}</span>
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

// ------------------------------------------------------------ Semana
function ContenidoCelda({ agenda, dia, celda }: { agenda: Agenda; dia: string; celda: Celda }) {
  const reservas = reservasDe(agenda, celda.reservas)
  const bloqueos = bloqueosDe(agenda, celda.bloqueos)
  const estado = estadoCelda(agenda, dia, celda)
  const resto = celda.total > 1 && celda.libres > 0 && celda.libres < celda.total
  if (reservas.length)
    return (
      <>
        <strong>{titulo(reservas[0])}</strong>
        <small>
          {reservas.length > 1
            ? `y ${reservas.length - 1} más`
            : `${reservas[0].invitados} invitados${sinPago(reservas[0]) ? ' · sin pago' : ''}`}
        </small>
      </>
    )
  if (estado === 'bloqueado')
    return (
      <>
        <strong>Bloqueado</strong>
        {bloqueos[0] && <small>{textoBloqueo(bloqueos[0])}</small>}
      </>
    )
  if (estado === 'sin_abrir') return <small>Sin abrir</small>
  return (
    <>
      <span className={s.libre}>Libre</span>
      {resto && (
        <small>
          {celda.libres} de {celda.total}
        </small>
      )}
    </>
  )
}

export function VistaSemana({
  agenda,
  dia,
  celular,
  onElegir,
}: {
  agenda: Agenda
  dia: string
  celular: boolean
  onElegir: (dia: string) => void
}) {
  const dias = semanaDe(dia).flatMap((d) => agenda.dias.filter((x) => x.dia === d))
  // Celular: un día debajo de otro, cada uno con sus horarios.
  if (celular)
    return (
      <div className={s.semanaCel}>
        {dias.map((d) => (
          <section key={d.dia} aria-label={formatDateLong(d.dia)}>
            <h3 data-hoy={d.dia === agenda.hoy || undefined}>
              <small>{DIAS_CORTOS[diaSemana(d.dia)]}</small>
              {Number(d.dia.slice(8))}
            </h3>
            <div>
              {d.turnos.map((c) => (
                <button
                  key={c.turno}
                  type="button"
                  className={s.celda}
                  data-estado={estadoCelda(agenda, d.dia, c)}
                  data-pasado={c.pasado || undefined}
                  onClick={() => onElegir(d.dia)}
                >
                  <small className={s.turnoCel}>{nombreTurno(agenda, c.turno)}</small>
                  <ContenidoCelda agenda={agenda} dia={d.dia} celda={c} />
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    )
  return (
    <table className={s.semana}>
      <thead>
        <tr>
          <td />
          {dias.map((d) => (
            <th key={d.dia} scope="col" data-hoy={d.dia === agenda.hoy || undefined}>
              <small>{DIAS_CORTOS[diaSemana(d.dia)]}</small>
              {Number(d.dia.slice(8))}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {agenda.turnos.map((t) => (
          <tr key={t.id}>
            <th scope="row">
              {t.nombre}
              <small>
                {t.inicio}–{t.fin}
              </small>
            </th>
            {dias.map((d) => {
              const c = d.turnos.find((x) => x.turno === t.id)
              if (!c) return <td key={d.dia} />
              return (
                <td key={d.dia}>
                  <button
                    type="button"
                    className={s.celda}
                    data-estado={estadoCelda(agenda, d.dia, c)}
                    data-pasado={c.pasado || undefined}
                    onClick={() => onElegir(d.dia)}
                  >
                    <ContenidoCelda agenda={agenda} dia={d.dia} celda={c} />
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

// ------------------------------------------------------------ Día
export function VistaDia({
  agenda,
  dia,
  ocupado,
  onBloquear,
  onQuitar,
  onAbrir,
}: {
  agenda: Agenda
  dia: string
  /** Guardando algo: los botones esperan. */
  ocupado: boolean
  onBloquear: (turno: string, tipo: Bloqueo['tipo']) => void
  onQuitar: (b: Bloqueo) => void
  onAbrir: (fechas: string[], abrir: boolean) => void
}) {
  const celdas = agenda.dias.find((d) => d.dia === dia)?.turnos ?? []
  return (
    <div className={s.horarios}>
      <Apertura agenda={agenda} dia={dia} ocupado={ocupado} onAbrir={onAbrir} />
      {celdas.map((c) => {
        const t = agenda.turnos.find((x) => x.id === c.turno)
        if (!t) return null
        const estado = estadoCelda(agenda, dia, c)
        const reservas = reservasDe(agenda, c.reservas)
        const bloqueos = bloqueosDe(agenda, c.bloqueos)
        return (
          <section key={c.turno} className={s.tarjeta} aria-label={t.nombre}>
            <div className={s.filaTitulo}>
              <div>
                <h3>{t.nombre}</h3>
                <small>
                  {t.inicio}–{t.fin}
                  {c.total > 1 && ` · ${c.libres} de ${c.total} espacios libres`}
                </small>
              </div>
              <Etiqueta estado={estado} />
            </div>
            {reservas.map((r) => (
              <div key={r.id} className={s.filaReserva}>
                <div>
                  <strong>{titulo(r)}</strong>
                  <small>
                    {juntar([
                      `${r.invitados} invitados`,
                      sinPago(r) ? 'sin pago todavía' : `${dinero(r.pagado)} pagados`,
                    ])}
                    {` · ${r.inicio} a ${r.fin}`}
                  </small>
                </div>
                <Link className={s.oscuro} to={`/proveedor/reservas/${r.id}`}>
                  Ver reserva
                </Link>
              </div>
            ))}
            {!c.pasado && reservas.length > 0 && c.libres > 0 && agenda.servicios.length > 1 && (
              <p className={s.atenuado}>
                Para bloquear el espacio que queda, elige arriba un solo servicio.
              </p>
            )}
            {bloqueos.map((b) => (
              <FilaBloqueo key={b.id} agenda={agenda} b={b} ocupado={ocupado} onQuitar={onQuitar} />
            ))}
            {!c.pasado && estado === 'libre' && c.libres > 0 && reservas.length === 0 && (
              <div className={s.botones}>
                <button
                  type="button"
                  className={s.contorno}
                  disabled={ocupado}
                  onClick={() => onBloquear(c.turno, 'cerrado')}
                >
                  Bloquear este horario
                </button>
                <button
                  type="button"
                  className={s.claro}
                  disabled={ocupado}
                  onClick={() => onBloquear(c.turno, 'vendido_fuera')}
                >
                  Lo vendí fuera de ORGANICE
                </button>
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

export function FilaBloqueo({
  agenda,
  b,
  ocupado,
  onQuitar,
}: {
  agenda: Agenda
  b: Bloqueo
  ocupado: boolean
  onQuitar: (b: Bloqueo) => void
}) {
  const detalle = [
    b.semanal
      ? 'se repite cada semana'
      : b.anual
        ? 'de tus fechas de cada año'
        : b.juntos > 1 && `parte de ${b.juntos} fechas`,
    nombreTurno(agenda, b.turno) ?? 'día completo',
    b.servicio,
  ].filter(Boolean)
  return (
    <div className={s.filaReserva}>
      <div>
        <strong>{textoBloqueo(b)}</strong>
        <small>{detalle.join(' · ')}</small>
      </div>
      <button
        type="button"
        className={s.contorno}
        disabled={ocupado}
        aria-label={`Quitar bloqueo: ${textoBloqueo(b)}`}
        onClick={() => onQuitar(b)}
      >
        Quitar bloqueo
      </button>
    </div>
  )
}

/** En una fecha más allá del límite: abrirla, o volver a cerrar la que se abrió a mano. */
export function Apertura({
  agenda,
  dia,
  ocupado,
  onAbrir,
}: {
  agenda: Agenda
  dia: string
  ocupado: boolean
  onAbrir: (fechas: string[], abrir: boolean) => void
}) {
  const { ventana } = agenda
  if (dia <= ventana.hasta) return null
  const abierta = estaAbierta(ventana, dia)
  const esperan = esperanDia(ventana, dia)
  return (
    <div className={s.apertura}>
      <p>
        {esperan > 0 && (
          <strong>
            {esperan === 1 ? '1 persona espera' : `${esperan} personas esperan`} esta fecha.{' '}
          </strong>
        )}
        {abierta
          ? 'Abriste esta fecha a mano. Ya se puede apartar.'
          : `Todavía no la abres: hoy recibes reservas hasta el ${formatDayMonth(ventana.hasta)} de ${ventana.hasta.slice(0, 4)}.`}
      </p>
      <button
        type="button"
        className={abierta ? s.claro : s.oscuro}
        disabled={ocupado}
        onClick={() => onAbrir([dia], !abierta)}
      >
        {abierta ? 'Volver a cerrarla' : 'Abrir esta fecha'}
      </button>
    </div>
  )
}
