import { useState } from 'react'
import { AltoSuave } from './AltoSuave'
import type { Agenda, EventoPropio, Tarea } from './agenda'
import type { DatosEvento, DatosTarea } from './api'
import { EventoForm } from './EventoForm'
import { TareaForm } from './TareaForm'
import { Ventana } from './Ventana'
import s from './calendario.module.css'

// RF-064 · Una sola ventana para anotar un evento propio, una cita o un pendiente.

export type TipoNota = 'evento' | Tarea['tipo']
export type Nota = {
  tipo: TipoNota
  dia: string
  /** Horario con el que abre un evento nuevo. */
  turno?: string
  /** O con esta hora, si vende por hora ("16:00"). */
  inicio?: string
  /** Lo que se está cambiando; sin ninguno, es algo nuevo. */
  evento?: EventoPropio
  tarea?: Tarea
}

const TIPOS: { id: TipoNota; texto: string }[] = [
  { id: 'evento', texto: 'Evento' },
  { id: 'cita', texto: 'Cita' },
  { id: 'pendiente', texto: 'Pendiente' },
]

export function Agregar({
  agenda,
  nota,
  servicio,
  onEvento,
  onTarea,
  onEliminarEvento,
  onEliminarTarea,
  onCerrar,
}: {
  agenda: Agenda
  nota: Nota
  /** El que está elegido en el calendario. */
  servicio: string | null
  /** Si fallan, lanzan el error para mostrarlo en el formulario. */
  onEvento: (d: DatosEvento) => Promise<void>
  onTarea: (d: DatosTarea) => Promise<void>
  onEliminarEvento: (id: string) => Promise<void>
  onEliminarTarea: (t: Tarea) => Promise<void>
  onCerrar: () => void
}) {
  const [tipo, setTipo] = useState(nota.tipo)
  const editando = !!(nota.evento ?? nota.tarea)
  // Un evento ocupa el lugar de un servicio: sin ninguno publicado, no hay dónde anotarlo.
  const tipos = TIPOS.filter((t) => t.id !== 'evento' || agenda.servicios.length > 0)
  return (
    <Ventana
      titulo={`${editando ? 'Editar' : 'Agregar'} ${tipo}`}
      // Para no perder lo escrito por un toque afuera.
      tocarAfuera={false}
      onCerrar={onCerrar}
    >
      {(cerrar) => (
        <>
          {!editando && (
            <div className={s.segmentos} role="group" aria-label="Qué quieres agregar">
              {tipos.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={tipo === t.id}
                  onClick={() => setTipo(t.id)}
                >
                  {t.texto}
                </button>
              ))}
            </div>
          )}
          <AltoSuave>
            <div key={tipo} className={s.entra}>
              {tipo === 'evento' ? (
                <EventoForm
                  agenda={agenda}
                  abierto={nota}
                  servicio={servicio}
                  onGuardar={onEvento}
                  onEliminar={onEliminarEvento}
                  cerrar={cerrar}
                />
              ) : (
                <TareaForm
                  agenda={agenda}
                  tipo={tipo}
                  dia={nota.dia}
                  tarea={nota.tarea}
                  onGuardar={onTarea}
                  onEliminar={onEliminarTarea}
                  cerrar={cerrar}
                />
              )}
            </div>
          </AltoSuave>
        </>
      )}
    </Ventana>
  )
}
