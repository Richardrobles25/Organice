import { useState } from 'react'
import { useAuth } from '@/features/auth'
import { formatDateTime } from '@/shared/lib/formato'
import { responderResena } from '../reservas/api'
import s from '../reservas/ReservasProveedor.module.css'

const DIA = 24 * 3_600_000

/**
 * RF-044 · La respuesta del proveedor a una reseña: una sola, y la puede corregir durante 24 horas.
 * La usan el detalle de la reserva y la pantalla de reseñas.
 */
export function Responder({
  id,
  respuesta,
  respondida,
  zona,
  alResponder,
}: {
  id: string
  respuesta: string | null
  respondida: string | null
  zona?: string
  alResponder: (respuesta: string, respondida: string) => void
}) {
  const { client } = useAuth()
  const [ahora] = useState(() => Date.now())
  const [abierta, setAbierta] = useState(false)
  const [texto, setTexto] = useState(respuesta ?? '')
  const [error, setError] = useState('')
  const [enviando, setEnviando] = useState(false)
  const hasta = respondida ? new Date(respondida).getTime() + DIA : null
  const editable = !hasta || hasta > ahora

  const enviar = async () => {
    setEnviando(true)
    setError('')
    try {
      const r = await responderResena(client, id, texto.trim())
      setAbierta(false)
      alResponder(r?.respuesta ?? texto.trim(), r?.respondida ?? new Date().toISOString())
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  if (!abierta)
    return respuesta ? (
      <div className={s.cita}>
        <strong>Tu respuesta</strong>
        <p>{respuesta}</p>
        {editable && hasta && (
          <p className={s.atenuado}>
            La puedes corregir hasta el {formatDateTime(new Date(hasta), { timeZone: zona })}.{' '}
            <button type="button" onClick={() => setAbierta(true)}>
              Editar
            </button>
          </p>
        )}
      </div>
    ) : (
      <button
        type="button"
        className={s.boton}
        style={{ alignSelf: 'flex-start' }}
        onClick={() => setAbierta(true)}
      >
        Responder
      </button>
    )

  return (
    <>
      <label className={s.campo}>
        Tu respuesta (una sola; la puedes corregir durante 24 horas)
        <textarea
          autoFocus
          value={texto}
          maxLength={500}
          onChange={(e) => setTexto(e.target.value)}
        />
        <span className={s.contador}>{texto.length} de 500</span>
      </label>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <span style={{ display: 'flex', gap: 10 }}>
        <button
          type="button"
          className={s.botonOscuro}
          disabled={!texto.trim() || enviando}
          onClick={() => void enviar()}
        >
          {respuesta ? 'Guardar cambios' : 'Publicar respuesta'}
        </button>
        <button
          type="button"
          className={s.boton}
          disabled={enviando}
          onClick={() => {
            setTexto(respuesta ?? '')
            setError('')
            setAbierta(false)
          }}
        >
          Cancelar
        </button>
      </span>
    </>
  )
}
