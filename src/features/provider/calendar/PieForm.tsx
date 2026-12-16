import { useState } from 'react'
import { AltoSuave } from './AltoSuave'
import s from './calendario.module.css'

/** Guardar y, si ya existe, eliminar preguntando antes. Siempre a la vista al pie de la ventana. */
export function PieForm({
  nombre,
  editando,
  guardando,
  pregunta,
  onEliminar,
}: {
  nombre: string
  editando: boolean
  guardando: boolean
  pregunta: string
  onEliminar: () => void
}) {
  const [eliminando, setEliminando] = useState(false)
  return (
    <div className={s.pie}>
      <AltoSuave>
        {eliminando ? (
          <div key="eliminar" className={`${s.grupo} ${s.entra}`} role="alert">
            <p>{pregunta}</p>
            <button type="button" className={s.oscuro} disabled={guardando} onClick={onEliminar}>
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
              {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : `Agregar ${nombre}`}
            </button>
            {editando && (
              <button
                type="button"
                className={s.claro}
                disabled={guardando}
                onClick={() => setEliminando(true)}
              >
                Eliminar {nombre}
              </button>
            )}
          </div>
        )}
      </AltoSuave>
    </div>
  )
}
