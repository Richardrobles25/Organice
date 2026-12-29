import type { CSSProperties, MouseEvent, ReactNode } from 'react'
import { Link } from 'react-router'
import { formatDateLong } from '@/shared/lib/formato'
import {
  DIAS_CORTOS,
  diaSemana,
  resumenDia,
  semanaDe,
  sinPago,
  tareasDe,
  titulo,
  tituloEvento,
  type Agenda,
  type Bloqueo,
  type EventoPropio,
} from './agenda'
import { acomodar, aHora, aMinutos, bloquesDe, limites, textoReglas, type Bloque } from './porHoras'
import { Apertura, CeldaTareas, Etiqueta, FilaBloqueo, FilaExterno } from './Vistas'
import s from './calendario.module.css'

// RF-064, RF-067 · Día y semana de quien vende por hora: cada evento ocupa su tamaño en el tiempo.

const titulos = { reserva: titulo, evento: tituloEvento }
type Limites = { desde: number; hasta: number }

function Reglilla({ desde, hasta }: Limites) {
  const horas = Array.from({ length: (hasta - desde) / 60 + 1 }, (_, i) => desde + i * 60)
  return (
    <div className={s.reglilla} aria-hidden="true">
      {horas.map((h) => (
        <span key={h} style={{ '--en': (h - desde) / 60 } as CSSProperties}>
          {aHora(h)}
        </span>
      ))}
    </div>
  )
}

function Columna({
  bloques,
  lim,
  ahora,
  onHueco,
  children,
}: {
  bloques: Bloque[]
  lim: Limites
  /** Solo hoy: la hora que es, en minutos. */
  ahora?: number
  /** Tocar un hueco, con la hora. */
  onHueco?: (min: number) => void
  children: (b: Bloque) => ReactNode
}) {
  const horas = (lim.hasta - lim.desde) / 60
  const tocar = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return
    const caja = e.currentTarget.getBoundingClientRect()
    const min = lim.desde + ((e.clientY - caja.top) / caja.height) * horas * 60
    onHueco?.(Math.floor(min / 30) * 30)
  }
  return (
    <div
      className={s.columna}
      data-toca={!!onHueco || undefined}
      style={{ '--horas': horas } as CSSProperties}
      onClick={onHueco && tocar}
    >
      {acomodar(bloques).map((b) => {
        const de = Math.max(b.desde, lim.desde)
        const a = Math.min(b.hasta, lim.hasta)
        return (
          <div
            key={b.id}
            className={s.lugar}
            style={
              {
                '--en': (de - lim.desde) / 60,
                '--dura': (a - de) / 60,
                '--entre': b.entre / 60,
                '--carril': b.carril,
                '--carriles': b.carriles,
              } as CSSProperties
            }
          >
            {children(b)}
            {b.entre > 0 && (
              <span className={s.entreEventos} title="Tiempo entre eventos">
                {b.entre >= 45 && <small>Entre eventos</small>}
              </span>
            )}
          </div>
        )
      })}
      {ahora !== undefined && ahora >= lim.desde && ahora <= lim.hasta && (
        <i
          className={s.ahora}
          aria-hidden="true"
          style={{ '--en': (ahora - lim.desde) / 60 } as CSSProperties}
        />
      )}
    </div>
  )
}

const estadoDe = (b: Bloque) =>
  b.tipo === 'reserva'
    ? sinPago(b.reserva)
      ? 'sin_pago'
      : 'reservado'
    : b.tipo === 'propio'
      ? 'propio'
      : 'bloqueado'

function Contenido({ b }: { b: Bloque }) {
  return (
    <>
      <strong>{b.titulo}</strong>
      <small>
        {b.horas}
        {b.tipo === 'reserva' && sinPago(b.reserva) && ' · sin pago'}
      </small>
      {b.tipo === 'reserva' && <small>{b.reserva.invitados} invitados</small>}
      {b.tipo === 'propio' && b.evento.lugar && <small>{b.evento.lugar}</small>}
    </>
  )
}

/** Qué significa cada bloque: la muestra se ve igual que en la línea de tiempo. */
export function LeyendaHoras({
  agenda,
  celular = false,
  tareas = false,
}: {
  agenda: Agenda
  /** La semana en celular es una lista: no lleva el rayado. */
  celular?: boolean
  tareas?: boolean
}) {
  const h = agenda.porHoras
  const conEntre =
    !celular && !!h && (h.servicios.some((x) => x.entre > 0) || Object.keys(h.entre).length > 0)
  return (
    <ul className={s.leyenda} aria-label="Qué significa cada color">
      <li data-bloque="reservado">Reservado</li>
      <li data-bloque="sin_pago">Reservado, sin pago</li>
      <li data-bloque="propio">Evento tuyo</li>
      <li data-bloque="bloqueado">Bloqueado</li>
      {conEntre && <li data-bloque="entre">Tiempo entre eventos</li>}
      {tareas && <li data-tareas="">Citas y pendientes</li>}
    </ul>
  )
}

// ------------------------------------------------------------ Día
export function DiaHoras({
  agenda,
  dia,
  ahora,
  ocupado,
  onBloquear,
  onQuitar,
  onAbrir,
  onAgregar,
  onEditar,
  tareas,
}: {
  agenda: Agenda
  dia: string
  /** "16:30", en la zona del negocio. */
  ahora: string
  ocupado: boolean
  onBloquear: () => void
  onQuitar: (b: Bloqueo) => void
  onAbrir: (fechas: string[], abrir: boolean) => void
  /** Con la hora, si tocó un hueco. */
  onAgregar: (inicio?: string) => void
  onEditar: (e: EventoPropio) => void
  tareas: ReactNode
}) {
  const info = agenda.dias.find((d) => d.dia === dia)
  if (!info) return null
  const r = resumenDia(agenda, info)
  const { bloques, bloqueos, externos } = bloquesDe(agenda, dia, titulos)
  const lim = limites(agenda, bloques)
  const porVenir = dia >= agenda.hoy
  return (
    <div className={s.horarios}>
      <Apertura agenda={agenda} dia={dia} ocupado={ocupado} onAbrir={onAbrir} />
      <section className={s.tarjeta} aria-label="Horas del día">
        <div className={s.filaTitulo}>
          <div>
            <h3>Horas del día</h3>
            <small>{textoReglas(agenda)}</small>
          </div>
          <Etiqueta estado={r.estado} />
        </div>
        {bloqueos.map((b) => (
          <FilaBloqueo key={b.id} agenda={agenda} b={b} ocupado={ocupado} onQuitar={onQuitar} />
        ))}
        {externos.map((e) => (
          <FilaExterno key={e.id} e={e} />
        ))}
        <LeyendaHoras agenda={agenda} />
        <div className={s.linea}>
          <Reglilla {...lim} />
          <Columna
            bloques={bloques}
            lim={lim}
            ahora={dia === agenda.hoy ? aMinutos(ahora) : undefined}
            onHueco={porVenir && !ocupado ? (m) => onAgregar(aHora(m)) : undefined}
          >
            {(b) => {
              const comun = { className: s.bloque, 'data-estado': estadoDe(b) }
              if (b.tipo === 'reserva')
                return (
                  <Link {...comun} to={`/proveedor/reservas/${b.reserva.id}`}>
                    <Contenido b={b} />
                  </Link>
                )
              if (b.tipo === 'externo')
                return (
                  <div {...comun}>
                    <Contenido b={b} />
                  </div>
                )
              return (
                <button
                  {...comun}
                  type="button"
                  disabled={ocupado}
                  aria-label={
                    b.tipo === 'propio'
                      ? `Ver o editar: ${b.titulo}, ${b.horas}`
                      : `Quitar bloqueo: ${b.titulo}, ${b.horas}`
                  }
                  onClick={() => (b.tipo === 'propio' ? onEditar(b.evento) : onQuitar(b.bloqueo))}
                >
                  <Contenido b={b} />
                </button>
              )
            }}
          </Columna>
        </div>
        {porVenir && (
          <div className={s.botones}>
            <button
              type="button"
              className={s.contorno}
              disabled={ocupado}
              onClick={() => onAgregar()}
            >
              Agregar evento
            </button>
            {r.estado === 'libre' && info.turnos.length > 0 && (
              <button type="button" className={s.claro} disabled={ocupado} onClick={onBloquear}>
                Bloquear este día
              </button>
            )}
          </div>
        )}
      </section>
      {tareas}
    </div>
  )
}

// ------------------------------------------------------------ Semana
export function SemanaHoras({
  agenda,
  dia,
  ahora,
  celular,
  onElegir,
}: {
  agenda: Agenda
  dia: string
  ahora: string
  celular: boolean
  onElegir: (dia: string) => void
}) {
  const dias = semanaDe(dia).flatMap((d) => {
    const info = agenda.dias.find((x) => x.dia === d)
    return info ? [{ dia: d, r: resumenDia(agenda, info), ...bloquesDe(agenda, d, titulos) }] : []
  })
  const completos = (d: (typeof dias)[number]) => [
    ...d.bloqueos.map((b) => b.motivo ?? 'Bloqueado'),
    ...d.externos.map((e) => `Ocupado en ${e.calendario}`),
  ]
  // Celular: un día debajo de otro, con lo suyo en orden de hora.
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
              {completos(d).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={s.celda}
                  data-estado="bloqueado"
                  data-pasado={d.dia < agenda.hoy || undefined}
                  onClick={() => onElegir(d.dia)}
                >
                  <small className={s.turnoCel}>Todo el día</small>
                  <strong>{t}</strong>
                </button>
              ))}
              {d.bloques.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  className={s.celda}
                  data-estado={estadoDe(b)}
                  data-pasado={d.dia < agenda.hoy || undefined}
                  onClick={() => onElegir(d.dia)}
                >
                  <small className={s.turnoCel}>{b.horas}</small>
                  <strong>{b.titulo}</strong>
                </button>
              ))}
              {(d.r.estado === 'libre' ||
                d.r.estado === 'con_espacio' ||
                d.r.estado === 'sin_abrir') && (
                <button
                  type="button"
                  className={s.celda}
                  data-estado={d.r.estado === 'sin_abrir' ? 'sin_abrir' : 'libre'}
                  data-pasado={d.dia < agenda.hoy || undefined}
                  onClick={() => onElegir(d.dia)}
                >
                  {d.r.estado === 'sin_abrir' ? (
                    <small>Sin abrir</small>
                  ) : (
                    <span className={s.libre}>
                      {d.r.estado === 'libre' && !d.bloques.length ? 'Libre' : 'Queda lugar'}
                    </span>
                  )}
                </button>
              )}
              <CeldaTareas agenda={agenda} dia={d.dia} onElegir={onElegir} />
            </div>
          </section>
        ))}
      </div>
    )
  const lim = limites(
    agenda,
    dias.flatMap((d) => d.bloques),
  )
  const conArriba = dias.some((d) => completos(d).length > 0 || d.r.estado === 'sin_abrir')
  const conTareas = dias.some((d) => tareasDe(agenda, d.dia).length > 0)
  return (
    <div className={s.semanaHoras}>
      <span />
      {dias.map((d) => (
        <button
          key={d.dia}
          type="button"
          className={s.diaHoras}
          data-hoy={d.dia === agenda.hoy || undefined}
          data-pasado={d.dia < agenda.hoy || undefined}
          aria-label={formatDateLong(d.dia)}
          onClick={() => onElegir(d.dia)}
        >
          <small>{DIAS_CORTOS[diaSemana(d.dia)]}</small>
          {Number(d.dia.slice(8))}
        </button>
      ))}
      {conArriba && (
        <>
          <small className={s.rotulo}>Todo el día</small>
          {dias.map((d) => (
            <div key={d.dia} className={s.arriba}>
              {completos(d).map((t) => (
                <small key={t}>{t}</small>
              ))}
              {d.r.estado === 'sin_abrir' && <small data-sin-abrir="">Sin abrir</small>}
            </div>
          ))}
        </>
      )}
      <Reglilla {...lim} />
      {dias.map((d) => (
        <div key={d.dia} data-pasado={d.dia < agenda.hoy || undefined} className={s.carrilDia}>
          <Columna
            bloques={d.bloques}
            lim={lim}
            ahora={d.dia === agenda.hoy ? aMinutos(ahora) : undefined}
            onHueco={() => onElegir(d.dia)}
          >
            {(b) => (
              <button
                type="button"
                className={s.bloque}
                data-estado={estadoDe(b)}
                title={`${b.titulo} · ${b.horas}`}
                onClick={() => onElegir(d.dia)}
              >
                <Contenido b={b} />
              </button>
            )}
          </Columna>
        </div>
      ))}
      {conTareas && (
        <>
          <small className={s.rotulo}>Citas y pendientes</small>
          {dias.map((d) => (
            <div key={d.dia}>
              <CeldaTareas agenda={agenda} dia={d.dia} onElegir={onElegir} />
            </div>
          ))}
        </>
      )}
    </div>
  )
}
