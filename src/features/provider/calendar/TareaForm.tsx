import { useState } from 'react'
import { Alert } from '@/shared/components'
import { tipoEvento } from '../reservas/reservas'
import { esDia, eventosDe, juntar, type Agenda, type Tarea } from './agenda'
import type { DatosTarea } from './api'
import { PieForm } from './PieForm'
import { useGuardar } from './useGuardar'
import s from './calendario.module.css'

// RF-064 · Anotar (o cambiar) una cita o un pendiente. No ocupan la fecha.

const COMUNES = {
  cita: ['Visita', 'Degustación', 'Firma de contrato', 'Llamada'],
  pendiente: ['Cobrar saldo', 'Confirmar con el cliente', 'Comprar material', 'Mandar cotización'],
}

export function TareaForm({
  agenda,
  tipo,
  dia,
  tarea,
  onGuardar,
  onEliminar,
  cerrar,
}: {
  agenda: Agenda
  tipo: Tarea['tipo']
  dia: string
  tarea?: Tarea
  onGuardar: (d: DatosTarea) => Promise<void>
  onEliminar: (t: Tarea) => Promise<void>
  cerrar: () => void
}) {
  const { hoy } = agenda
  const cita = tipo === 'cita'
  const [d, setD] = useState({
    titulo: tarea?.titulo ?? '',
    dia: dia < hoy && !tarea ? hoy : dia,
    inicio: tarea?.inicio ?? '',
    fin: tarea?.fin ?? '',
    cliente: tarea?.cliente ?? '',
    telefono: tarea?.telefono ?? '',
    lugar: tarea?.lugar ?? '',
    notas: tarea?.notas ?? '',
  })
  const poner = (cambio: Partial<typeof d>) => setD((x) => ({ ...x, ...cambio }))
  const { error, guardando, falla, intentar } = useGuardar(cerrar)

  // Para que no agende una visita a media fiesta: se le dice, pero puede guardarla.
  const ocupado = [
    ...agenda.reservas
      .filter((r) => r.dia === d.dia)
      .map((r) => `${tipoEvento(r.tipoEvento)} de ${r.inicio} a ${r.fin}`),
    ...eventosDe(agenda, d.dia).map((e) => `${e.titulo} de ${e.inicio} a ${e.fin}`),
  ]

  function guardar() {
    if (!d.titulo.trim()) return falla(cita ? 'Escribe de qué es la cita.' : 'Escribe qué falta.')
    if (!esDia(d.dia)) return falla('Elige la fecha.')
    if (cita && !d.inicio) return falla('Pon la hora de la cita.')
    if (d.fin && d.fin <= d.inicio)
      return falla('La hora en que termina debe ser después de la de inicio.')
    void intentar(() =>
      onGuardar({
        id: tarea?.id ?? null,
        tipo,
        titulo: d.titulo.trim(),
        dia: d.dia,
        inicio: d.inicio || null,
        fin: d.fin || null,
        cliente: d.cliente.trim() || null,
        telefono: d.telefono.trim() || null,
        lugar: d.lugar.trim() || null,
        notas: d.notas.trim() || null,
      }),
    )
  }

  return (
    <form
      className={s.formulario}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        guardar()
      }}
    >
      <p className={s.atenuado}>
        {cita
          ? 'Una visita, una degustación, una llamada. No ocupa la fecha: se puede seguir apartando.'
          : 'Algo que tienes que hacer. Lo marcas cuando esté listo y, si se te pasa, te lo recordamos aquí.'}{' '}
        Solo tú lo ves.
      </p>
      <div className={s.grupo}>
        <label className={s.campo}>
          {cita ? 'De qué es la cita' : 'Qué tienes que hacer'}
          <input
            value={d.titulo}
            maxLength={80}
            onChange={(e) => poner({ titulo: e.target.value })}
          />
        </label>
        <div className={s.chips} role="group" aria-label="Más comunes">
          {COMUNES[tipo].map((c) => (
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
      <div className={cita ? s.grupo : s.dos}>
        <label className={s.campo}>
          Fecha
          <input
            type="date"
            min={tarea ? undefined : hoy}
            value={d.dia}
            onChange={(e) => poner({ dia: e.target.value })}
          />
        </label>
        {cita ? (
          <div className={s.dos}>
            <label className={s.campo}>
              Empieza
              <input
                type="time"
                value={d.inicio}
                onChange={(e) => poner({ inicio: e.target.value })}
              />
            </label>
            <label className={s.campo}>
              Termina (opcional)
              <input type="time" value={d.fin} onChange={(e) => poner({ fin: e.target.value })} />
            </label>
          </div>
        ) : (
          <label className={s.campo}>
            Hora (opcional)
            <input
              type="time"
              value={d.inicio}
              onChange={(e) => poner({ inicio: e.target.value })}
            />
          </label>
        )}
      </div>
      {cita && ocupado.length > 0 && (
        <p className={`${s.apertura} ${s.entra}`} role="status">
          Ese día ya tienes: {juntar(ocupado)}.
        </p>
      )}
      <div className={s.dos}>
        <label className={s.campo}>
          Cliente (opcional)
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
      {cita && (
        <label className={s.campo}>
          Lugar (opcional)
          <input
            value={d.lugar}
            maxLength={160}
            placeholder="Dirección o nombre del lugar"
            onChange={(e) => poner({ lugar: e.target.value })}
          />
        </label>
      )}
      <label className={s.campo}>
        Notas (opcional)
        <textarea
          rows={3}
          maxLength={1000}
          value={d.notas}
          onChange={(e) => poner({ notas: e.target.value })}
        />
      </label>
      {error && (
        <Alert key={error.intento} type="error" title="No se guardó">
          {error.texto}
        </Alert>
      )}
      <PieForm
        nombre={tipo}
        editando={!!tarea}
        guardando={guardando}
        pregunta={`¿Eliminar ${cita ? 'esta cita' : 'este pendiente'}? Se borran sus datos.`}
        onEliminar={() => tarea && void intentar(() => onEliminar(tarea))}
      />
    </form>
  )
}
