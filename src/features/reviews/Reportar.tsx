import { useState } from 'react'
import { Ventana } from '@/features/provider/calendar/Ventana'
import { MOTIVOS, type Motivo } from './api'
import s from './Resenas.module.css'

// RF-045 · Reportar una reseña (o la calificación que un proveedor le puso al cliente). La revisa el
// equipo; mientras tanto sigue igual.

export function Reportar({
  titulo,
  enviar,
  alCerrar,
  alReportar,
}: {
  titulo: string
  enviar: (motivo: Motivo, nota: string) => Promise<unknown>
  alCerrar: () => void
  alReportar: () => void
}) {
  const [motivo, setMotivo] = useState<Motivo>()
  const [nota, setNota] = useState('')
  const [estado, setEstado] = useState<'listo' | 'enviando' | 'enviado'>('listo')
  const [error, setError] = useState('')

  const mandar = async () => {
    setEstado('enviando')
    setError('')
    try {
      await enviar(motivo!, nota.trim())
      setEstado('enviado')
    } catch (e) {
      setError((e as Error).message)
      setEstado('listo')
    }
  }

  return (
    <Ventana titulo={titulo} onCerrar={estado === 'enviado' ? alReportar : alCerrar}>
      {(cerrar) =>
        estado === 'enviado' ? (
          <>
            <p role="status">
              Recibimos tu reporte. El equipo de ORGANICE lo revisa; mientras tanto no cambia nada.
            </p>
            <button type="button" className={s.oscuro} onClick={cerrar}>
              Entendido
            </button>
          </>
        ) : (
          <>
            <p className={s.apoyo}>
              No estar de acuerdo no es motivo para quitarla. Dinos qué regla rompe.
            </p>
            <fieldset className={s.motivos}>
              <legend className="solo-lectores">Motivo del reporte</legend>
              {MOTIVOS.map((m) => (
                <label key={m.valor} data-elegido={motivo === m.valor || undefined}>
                  <input
                    type="radio"
                    name="motivo"
                    checked={motivo === m.valor}
                    onChange={() => setMotivo(m.valor)}
                  />
                  <span>
                    <strong>{m.texto}</strong>
                    <small>{m.detalle}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className={s.campo}>
              Qué pasó (opcional)
              <textarea
                value={nota}
                maxLength={300}
                rows={3}
                onChange={(e) => setNota(e.target.value)}
              />
            </label>
            {error && (
              <p className={s.error} role="alert">
                {error}
              </p>
            )}
            <div className={s.botones}>
              <button
                type="button"
                className={s.oscuro}
                disabled={!motivo || estado === 'enviando'}
                onClick={() => void mandar()}
              >
                Enviar reporte
              </button>
              <button type="button" className={s.contorno} onClick={cerrar}>
                Cancelar
              </button>
            </div>
          </>
        )
      }
    </Ventana>
  )
}
