import { useState } from 'react'
import { Alert, Select } from '@/shared/components'
import { formatDayMonth } from '@/shared/lib/formato'
import { AltoSuave } from './AltoSuave'
import { esDia, horarioLibre, type Agenda, type EventoPropio } from './agenda'
import type { DatosEvento } from './api'
import { Ventana } from './Ventana'
import s from './calendario.module.css'

// RF-064 · Anotar (o cambiar) un evento que el proveedor vendió fuera de ORGANICE.

export type EventoAbierto = { evento?: EventoPropio; dia: string; turno?: string }

const COMUNES = ['Boda', 'XV años', 'Cumpleaños', 'Bautizo', 'Graduación']
const COMPLETO = 'completo'
const OTRAS = 'otras'

export function EventoForm({
  agenda,
  abierto: { evento, dia, turno },
  servicio,
  onGuardar,
  onEliminar,
  onCerrar,
}: {
  agenda: Agenda
  abierto: EventoAbierto
  /** El que está elegido en el calendario. */
  servicio: string | null
  /** Si fallan, lanzan el error para mostrarlo aquí. */
  onGuardar: (d: DatosEvento) => Promise<void>
  onEliminar: (id: string) => Promise<void>
  onCerrar: () => void
}) {
  const { hoy, turnos, servicios } = agenda
  const inicial = dia < hoy && !evento ? hoy : dia
  const [d, setD] = useState({
    titulo: evento?.titulo ?? '',
    cliente: evento?.cliente ?? '',
    telefono: evento?.telefono ?? '',
    dia: inicial,
    horario: evento
      ? (evento.turnoId ?? (evento.completo ? COMPLETO : OTRAS))
      : (turno ?? horarioLibre(agenda, inicial) ?? COMPLETO),
    inicio: evento?.inicio ?? '',
    fin: evento?.fin ?? '',
    servicio: evento?.servicioId ?? servicio ?? (servicios.length === 1 ? servicios[0].id : ''),
    lugar: evento?.lugar ?? '',
    invitados: evento?.invitados?.toString() ?? '',
    precio: evento?.precio?.toString() ?? '',
    notas: evento?.notas ?? '',
  })
  const [error, setError] = useState<{ texto: string; intento: number }>()
  const [guardando, setGuardando] = useState(false)
  const [eliminando, setEliminando] = useState(false)

  const poner = (cambio: Partial<typeof d>) => setD((x) => ({ ...x, ...cambio }))
  const falla = (texto: string) => setError((e) => ({ texto, intento: (e?.intento ?? 0) + 1 }))

  async function intentar(accion: () => Promise<void>, cerrar: () => void) {
    setGuardando(true)
    try {
      await accion()
      cerrar()
    } catch (e) {
      falla(e instanceof Error ? e.message : 'No pudimos guardar. Inténtalo de nuevo.')
      setGuardando(false)
    }
  }

  function guardar(cerrar: () => void) {
    if (!d.titulo.trim()) return falla('Escribe qué evento es.')
    if (!d.cliente.trim()) return falla('Escribe el nombre del cliente.')
    if (!esDia(d.dia)) return falla('Elige la fecha.')
    if (d.horario === OTRAS && (!d.inicio || !d.fin))
      return falla('Pon la hora en que empieza y en que termina.')
    if (!d.servicio) return falla('Elige para cuál de tus servicios es.')
    setError(undefined)
    void intentar(
      () =>
        onGuardar({
          id: evento?.id ?? null,
          titulo: d.titulo.trim(),
          cliente: d.cliente.trim(),
          telefono: d.telefono.trim() || null,
          dia: d.dia,
          servicio: d.servicio,
          turno: d.horario === COMPLETO || d.horario === OTRAS ? null : d.horario,
          inicio: d.horario === OTRAS ? d.inicio : null,
          fin: d.horario === OTRAS ? d.fin : null,
          lugar: d.lugar.trim() || null,
          invitados: d.invitados ? Number(d.invitados) : null,
          precio: d.precio ? Number(d.precio) : null,
          notas: d.notas.trim() || null,
        }),
      cerrar,
    )
  }

  return (
    <Ventana
      titulo={evento ? 'Editar evento' : 'Agregar evento'}
      // Para no perder lo escrito por un toque afuera.
      tocarAfuera={false}
      onCerrar={onCerrar}
    >
      {(cerrar) => (
        <form
          className={s.formulario}
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            guardar(cerrar)
          }}
        >
          <p className={s.atenuado}>
            Lo que vendiste por tu cuenta. Aparta ese horario para que no se encime con otra
            reserva. Solo tú ves estos datos.
          </p>
          <div className={s.grupo}>
            <label className={s.campo}>
              Qué evento es
              <input
                value={d.titulo}
                maxLength={80}
                placeholder="Boda, XV años…"
                onChange={(e) => poner({ titulo: e.target.value })}
              />
            </label>
            <div className={s.chips} role="group" aria-label="Eventos comunes">
              {COMUNES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={d.titulo === c}
                  onClick={() => poner({ titulo: c })}
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className={s.dos}>
            <label className={s.campo}>
              Cliente
              <input
                value={d.cliente}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => poner({ cliente: e.target.value })}
              />
            </label>
            <label className={s.campo}>
              Teléfono (opcional)
              <input
                type="tel"
                value={d.telefono}
                maxLength={20}
                autoComplete="off"
                onChange={(e) => poner({ telefono: e.target.value })}
              />
            </label>
          </div>
          <AltoSuave>
            <div className={s.grupo}>
              <div className={s.dos}>
                <label className={s.campo}>
                  Fecha
                  <input
                    type="date"
                    min={evento ? undefined : hoy}
                    value={d.dia}
                    onChange={(e) => poner({ dia: e.target.value })}
                  />
                </label>
                <label className={s.campo}>
                  Horario
                  <Select
                    value={d.horario}
                    options={[
                      { value: COMPLETO, label: 'El día completo' },
                      ...turnos.map((t) => ({
                        value: t.id,
                        label: `${t.nombre} (${t.inicio} a ${t.fin})`,
                      })),
                      { value: OTRAS, label: 'Otras horas' },
                    ]}
                    onChange={(horario) => poner({ horario })}
                  />
                </label>
              </div>
              {d.horario === OTRAS && (
                <div className={`${s.dos} ${s.entra}`}>
                  <label className={s.campo}>
                    Empieza
                    <input
                      type="time"
                      value={d.inicio}
                      onChange={(e) => poner({ inicio: e.target.value })}
                    />
                  </label>
                  <label className={s.campo}>
                    Termina
                    <input
                      type="time"
                      value={d.fin}
                      onChange={(e) => poner({ fin: e.target.value })}
                    />
                  </label>
                  {d.inicio && d.fin && d.fin < d.inicio && (
                    <small className={s.todo}>Termina al día siguiente.</small>
                  )}
                </div>
              )}
            </div>
          </AltoSuave>
          {(servicios.length > 1 || !d.servicio) && (
            <label className={s.campo}>
              Servicio
              <Select
                value={d.servicio}
                placeholder="Elige uno"
                options={[
                  // El de un evento ya guardado puede no estar publicado hoy.
                  ...(evento?.servicioId && !servicios.some((x) => x.id === evento.servicioId)
                    ? [{ value: evento.servicioId, label: evento.servicio ?? 'Servicio' }]
                    : []),
                  ...servicios.map((x) => ({ value: x.id, label: x.nombre })),
                ]}
                onChange={(servicio) => poner({ servicio })}
              />
            </label>
          )}
          <label className={s.campo}>
            Lugar (opcional)
            <input
              value={d.lugar}
              maxLength={160}
              placeholder="Dirección o nombre del salón"
              onChange={(e) => poner({ lugar: e.target.value })}
            />
          </label>
          <div className={s.dos}>
            <label className={s.campo}>
              Invitados (opcional)
              <input
                inputMode="numeric"
                value={d.invitados}
                onChange={(e) =>
                  poner({ invitados: e.target.value.replace(/\D/g, '').slice(0, 6) })
                }
              />
            </label>
            <label className={s.campo}>
              Precio acordado (opcional)
              <input
                inputMode="decimal"
                value={d.precio}
                placeholder="$"
                onChange={(e) => {
                  const v = e.target.value.replace(/[$,\s]/g, '')
                  if (/^\d{0,8}(\.\d{0,2})?$/.test(v)) poner({ precio: v })
                }}
              />
            </label>
          </div>
          <label className={s.campo}>
            Notas (opcional)
            <textarea
              rows={3}
              maxLength={1000}
              value={d.notas}
              placeholder="Menú, colores, a qué hora llegar…"
              onChange={(e) => poner({ notas: e.target.value })}
            />
          </label>

          {error && (
            <Alert key={error.intento} type="error" title="No se guardó">
              {error.texto}
            </Alert>
          )}
          <div className={s.pie}>
            <AltoSuave>
              {eliminando && evento ? (
                <div key="eliminar" className={`${s.grupo} ${s.entra}`} role="alert">
                  <p>
                    ¿Eliminar este evento? Se borran sus datos y el {formatDayMonth(evento.dia)} se
                    podrá apartar otra vez.
                  </p>
                  <button
                    type="button"
                    className={s.oscuro}
                    disabled={guardando}
                    onClick={() => void intentar(() => onEliminar(evento.id), cerrar)}
                  >
                    {guardando ? 'Eliminando…' : 'Sí, eliminar'}
                  </button>
                  <button
                    type="button"
                    className={s.claro}
                    disabled={guardando}
                    onClick={() => setEliminando(false)}
                  >
                    No, conservarlo
                  </button>
                </div>
              ) : (
                <div key="guardar" className={`${s.grupo} ${s.entra}`}>
                  <button type="submit" className={s.oscuro} disabled={guardando}>
                    {guardando ? 'Guardando…' : evento ? 'Guardar cambios' : 'Agregar evento'}
                  </button>
                  {evento && (
                    <button
                      type="button"
                      className={s.claro}
                      disabled={guardando}
                      onClick={() => setEliminando(true)}
                    >
                      Eliminar evento
                    </button>
                  )}
                </div>
              )}
            </AltoSuave>
          </div>
        </form>
      )}
    </Ventana>
  )
}
