import { useState } from 'react'
import { useAuth } from '@/features/auth'
import { cancelarVisita, mensaje, type Visita } from './api'
import { cuando } from './textos'
import s from './visitas.module.css'

/** RF-040 · Una visita, vista por el proveedor: sin datos de contacto del cliente. */
export function VisitaDelNegocio({
  visita: v,
  onCancelada,
}: {
  visita: Visita
  onCancelada: (v: Visita) => void
}) {
  const { client } = useAuth()
  const [cancelando, setCancelando] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()
  const pasada = v.estado !== 'confirmada'

  async function cancelar() {
    setGuardando(true)
    setError(undefined)
    try {
      onCancelada(await cancelarVisita(client, v.id, motivo))
    } catch (e) {
      setError(mensaje(e))
      setGuardando(false)
    }
  }

  return (
    <div className={s.formulario}>
      <dl className={s.detalle}>
        <dt>Cuándo</dt>
        <dd>{cuando(v.inicio)}</dd>
        <dt>Quién</dt>
        <dd>
          {v.cliente ?? 'Cliente'}, {v.personas} {v.personas === 1 ? 'persona' : 'personas'}
        </dd>
        {v.servicio && (
          <>
            <dt>Lugar</dt>
            <dd>{v.servicio.nombre}</dd>
          </>
        )}
        {v.nota && (
          <>
            <dt>Quiere revisar</dt>
            <dd>{v.nota}</dd>
          </>
        )}
      </dl>
      <p className={s.nota}>
        La agendó desde ORGANICE. Por privacidad, sus datos de contacto se ven hasta que aparte. Si
        la cancelas o cambia, les avisamos a los dos.
      </p>
      {!pasada &&
        (cancelando ? (
          <>
            <label className={s.campo}>
              <span>Dile por qué (le llega al cliente)</span>
              <textarea
                value={motivo}
                maxLength={200}
                rows={2}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </label>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className={s.peligro}
              disabled={guardando}
              onClick={() => void cancelar()}
            >
              {guardando ? 'Cancelando…' : 'Sí, cancelar la visita'}
            </button>
          </>
        ) : (
          <button type="button" className={s.texto} onClick={() => setCancelando(true)}>
            Cancelar esta visita
          </button>
        ))}
    </div>
  )
}
