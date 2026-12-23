import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, formatDateTime, formatMoney, todayIn, formatDays } from '@/shared/lib/formato'
import {
  activa,
  diasHasta,
  estadoReserva,
  faltaAnticipo,
  faltan,
  leerReservas,
  pagaTodo,
  porPagar,
  type Reserva,
} from './api'
import { Flecha, Marco } from './Marco'
import s from './Reservas.module.css'
import { MisReservasCelular } from './MisReservasCelular'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { faltaCalificar, useMisResenas } from './useMisResenas'

// Bloque A2 · RF-046 · Mis reservas (Figma · "1 · Mis reservas" y "1b · un evento abierto").
// Primero se ven solo los eventos, con cuántas reservas tienen y cuánto falta pagar; la flecha
// despliega sus reservas. Pestañas Activas, Pasadas y Canceladas, y el historial se descarga.

type Pestana = 'activas' | 'pasadas' | 'canceladas'

const dinero = (n: number) => formatMoney(n, { cents: false })

function pestanaDe(r: Reserva, ahora: number): Pestana {
  if (r.status === 'cancelada' || r.status === 'expirada') return 'canceladas'
  if (r.status === 'completada' || new Date(r.fin).getTime() < ahora) return 'pasadas'
  return 'activas'
}

/** Lo que dice la segunda línea de una reserva. */
function detalleDe(r: Reserva) {
  const turno =
    r.dias > 1
      ? `${formatDays(r.dia, r.dias)} (${r.dias} días)`
      : r.turno
        ? `Turno ${r.turno.toLowerCase()}`
        : formatDate(r.dia)
  if (faltaAnticipo(r) && r.anticipo_vence)
    return `${turno} · paga antes del ${formatDateTime(r.anticipo_vence, { timeZone: r.zona })} o la fecha se libera`
  if (r.proveedor_cancela_hasta && new Date(r.proveedor_cancela_hasta).getTime() > Date.now())
    return `${turno} · el proveedor puede cancelar sin costo hasta el ${formatDateTime(r.proveedor_cancela_hasta, { timeZone: r.zona })}`
  if (r.cambio_pendiente?.pedidoPor === 'proveedor')
    return `${turno} · el proveedor propone ${r.cambio_pendiente.invitados} invitados; respóndele`
  if (r.cambio_pendiente?.fecha)
    return `${turno} · pediste cambiar al ${formatDays(r.cambio_pendiente.fecha, r.dias)}`
  if (r.status === 'cancelada')
    return `${turno} · cancelada por ${r.cancelo === 'proveedor' ? 'el proveedor' : 'ti'}`
  return `${turno} · ${r.invitados ?? 0} invitados`
}

function montosDe(r: Reserva) {
  if (r.status === 'pagada' || r.status === 'completada')
    return `Pagado completo · ${dinero(r.total)}`
  if (r.pagado > 0) return `Anticipo ${dinero(r.pagado)} pagado · Saldo ${dinero(porPagar(r))}`
  if (activa(r) && pagaTodo(r)) return `Total a pagar: ${dinero(r.total)}`
  if (activa(r)) return `Anticipo a pagar: ${dinero(r.anticipo)}`
  return `Total ${dinero(r.total)}`
}

function descargarHistorial(reservas: Reserva[]) {
  const filas = [
    ['Folio', 'Evento', 'Proveedor', 'Servicio', 'Fecha', 'Turno', 'Estado', 'Total', 'Pagado'],
    ...reservas.map((r) => [
      r.folio,
      r.evento ?? '',
      r.proveedor,
      r.servicio,
      formatDays(r.dia, r.dias),
      r.turno ?? '',
      estadoReserva(r).texto,
      r.total.toFixed(2),
      r.pagado.toFixed(2),
    ]),
  ]
  const csv = filas
    .map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
    .join('\n')
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'mis-reservas.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export function MisReservasPage() {
  return (
    <Marco activo="/reservas" titulo="Mis reservas" pestana movil>
      <MisReservas />
    </Marco>
  )
}

function MisReservas() {
  const { client } = useAuth()
  const aviso = (useLocation().state as { aviso?: string } | null)?.aviso
  const [lista, setLista] = useState<Reserva[]>()
  const [error, setError] = useState(false)
  const [pestana, setPestana] = useState<Pestana>('activas')
  const [abiertos, setAbiertos] = useState<Set<string>>(new Set())
  const [ahora] = useState(() => Date.now())
  const celular = useEsCelular()
  const mias = useMisResenas()
  const porCalificar = (lista ?? []).filter((r) => faltaCalificar(mias.get(r.id)))

  useEffect(() => {
    let vigente = true
    leerReservas(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const enPestana = (p: Pestana) => (lista ?? []).filter((r) => pestanaDe(r, ahora) === p)
  const visibles = enPestana(pestana)
  const eventos = useMemo(() => {
    const grupos = new Map<string, Reserva[]>()
    for (const r of visibles) grupos.set(r.evento_id, [...(grupos.get(r.evento_id) ?? []), r])
    return [...grupos.values()]
  }, [visibles])

  // Lo más urgente: el anticipo que vence primero.
  const urgente = (lista ?? [])
    .filter((r) => activa(r) && faltaAnticipo(r) && r.anticipo_vence)
    .sort((a, b) => a.anticipo_vence!.localeCompare(b.anticipo_vence!))[0]

  const alternar = (id: string) =>
    setAbiertos((a) => {
      const n = new Set(a)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  if (celular)
    return (
      <MisReservasCelular
        lista={lista}
        error={error}
        aviso={aviso}
        pestana={pestana}
        onPestana={setPestana}
        enPestana={enPestana}
        porCalificar={porCalificar}
      />
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Mis reservas</h1>
          <p className={s.atenuado}>
            Todas tus reservas, agrupadas por evento. Las horas son las del lugar de cada evento.
          </p>
        </div>
        {lista && lista.length > 0 && (
          <button type="button" className={s.boton} onClick={() => descargarHistorial(lista)}>
            Descargar historial
          </button>
        )}
      </header>
      {aviso && <Alert type="success" title={aviso} duracion={5000} />}
      {error && <Alert type="error" title="No pudimos cargar tus reservas." />}

      <div className={s.pestanas} role="group" aria-label="Filtrar reservas">
        {(
          [
            ['activas', 'Activas'],
            ['pasadas', 'Pasadas'],
            ['canceladas', 'Canceladas'],
          ] as const
        ).map(([k, tx]) => (
          <button key={k} type="button" aria-pressed={pestana === k} onClick={() => setPestana(k)}>
            {tx}
            <small>{enPestana(k).length}</small>
          </button>
        ))}
      </div>

      {!lista && !error ? (
        <div className={s.cargando} aria-busy="true" />
      ) : (
        <div className={s.dos}>
          <div className={s.columna}>
            {eventos.length === 0 && (
              <p className={s.vacio}>
                {pestana === 'activas'
                  ? 'Todavía no tienes reservas. Busca un salón o un servicio y aparta tu fecha.'
                  : 'No hay reservas aquí.'}
              </p>
            )}
            {eventos.map((rs) => {
              const e = rs[0]
              const abierto = abiertos.has(e.evento_id)
              const deuda = rs.reduce((t, r) => t + porPagar(r), 0)
              const sinAnticipo = rs.find((r) => activa(r) && faltaAnticipo(r))
              const dias = e.evento_fecha
                ? diasHasta(e.evento_fecha, todayIn({ timeZone: e.zona }))
                : null
              return (
                <section key={e.evento_id} className={s.evento} aria-label={e.evento ?? 'Evento'}>
                  <div className={s.eventoCab}>
                    <div>
                      <h2>{e.evento ?? 'Mi evento'}</h2>
                      <p>
                        {e.evento_fecha ? formatDate(e.evento_fecha) : formatDate(e.dia)}
                        {e.evento_invitados ? ` · ${e.evento_invitados} invitados` : ''}
                      </p>
                      <p>
                        {rs.length} {rs.length === 1 ? 'reserva' : 'reservas'}
                        {sinAnticipo
                          ? ` · falta ${pagaTodo(sinAnticipo) ? 'el pago' : 'el anticipo'} de ${dinero(sinAnticipo.anticipo)}`
                          : deuda > 0
                            ? ` · por pagar ${dinero(deuda)} en saldos`
                            : ''}
                      </p>
                    </div>
                    {pestana === 'activas' && dias !== null && dias >= 0 && (
                      <span className={s.estado}>{faltan(dias)}</span>
                    )}
                    {abierto && (
                      <Link to={`/eventos/${e.evento_id}`} className={s.enlace}>
                        Ver evento
                      </Link>
                    )}
                    <button
                      type="button"
                      className={s.flecha}
                      aria-expanded={abierto}
                      aria-label={`${abierto ? 'Plegar' : 'Desplegar'} las reservas de ${e.evento ?? 'este evento'}`}
                      onClick={() => alternar(e.evento_id)}
                    >
                      <Flecha />
                    </button>
                  </div>
                  {abierto && (
                    <ul className={s.reservas}>
                      {rs.map((r) => {
                        const est = estadoReserva(r)
                        return (
                          <li key={r.id} className={s.reserva}>
                            {r.foto ? (
                              <img
                                className={s.foto}
                                src={fotoChica(r.foto)}
                                alt=""
                                loading="lazy"
                              />
                            ) : (
                              <span className={s.foto} />
                            )}
                            <div className={s.reservaTexto}>
                              <span className={s.titulo}>
                                <strong>{r.proveedor}</strong>
                                <span className={s.estado} data-tono={est.tono}>
                                  {est.texto}
                                </span>
                              </span>
                              <span>{detalleDe(r)}</span>
                              <b>{montosDe(r)}</b>
                            </div>
                            <div className={s.acciones}>
                              {porCalificar.includes(r) && (
                                <Link
                                  to={`/reservas/${r.id}/calificar`}
                                  className={s.boton}
                                  data-tipo="oscuro"
                                >
                                  Calificar
                                </Link>
                              )}
                              <Link
                                to={`/reservas/${r.id}`}
                                className={s.boton}
                                data-tipo={faltaAnticipo(r) && activa(r) ? 'oscuro' : undefined}
                              >
                                {faltaAnticipo(r) && activa(r)
                                  ? pagaTodo(r)
                                    ? 'Pagar total'
                                    : 'Pagar anticipo'
                                  : 'Ver detalle'}
                              </Link>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>

          <aside className={s.columna}>
            {urgente && (
              <section className={s.tarjeta} aria-labelledby="proximo-pago">
                <span id="proximo-pago" className={s.etiqueta}>
                  PRÓXIMO PAGO
                </span>
                <strong className={s.grande}>{dinero(urgente.anticipo)}</strong>
                <p className={s.nota}>
                  {pagaTodo(urgente) ? 'Pago total' : 'Anticipo'} de {urgente.proveedor}. Tu fecha
                  está apartada hasta el{' '}
                  {formatDateTime(urgente.anticipo_vence!, { timeZone: urgente.zona })}; si no
                  pagas, se libera.
                </p>
                <Link to={`/reservas/${urgente.id}`} className={s.boton} data-tipo="oscuro">
                  Pagar ahora
                </Link>
              </section>
            )}
            {porCalificar[0] && (
              <section className={s.tarjeta} aria-labelledby="por-calificar">
                <h2 id="por-calificar">¿Cómo te fue con {porCalificar[0].proveedor}?</h2>
                <p className={s.nota}>
                  Tienes hasta el{' '}
                  {formatDate(mias.get(porCalificar[0].id)!.hasta, {
                    timeZone: porCalificar[0].zona,
                  })}{' '}
                  para calificar.
                  {porCalificar.length > 1 && ` Te faltan ${porCalificar.length} por calificar.`}
                </p>
                <Link
                  to={`/reservas/${porCalificar[0].id}/calificar`}
                  className={s.boton}
                  data-tipo="oscuro"
                >
                  Escribir reseña
                </Link>
              </section>
            )}
            <div className={s.aviso}>
              <strong>Cancelación con reembolso</strong>
              <span>
                Si cancelas dentro de los 7 días siguientes a pagar el anticipo, te lo devolvemos
                completo.
              </span>
            </div>
          </aside>
        </div>
      )}
    </>
  )
}
