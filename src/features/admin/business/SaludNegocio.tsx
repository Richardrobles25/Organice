import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import s from './Admin.module.css'

// Pieza 1.11 · Salud del negocio: los números con que se ordena a un proveedor en la búsqueda
// (cancelaciones, tiempo de respuesta, calificación, quejas y multas). Nunca se publican. Si pasa
// un límite de Configuración · Límites, sale en beige con lo que significa.

type Salud = {
  reservas: number
  canceladas: number
  tasa_cancelacion: number | null
  calificacion: number | null
  resenas: number
  respuesta_horas: number | null
  quejas: number
  multas: number
  limite_cancelacion: number | null
  limite_respuesta_horas: number | null
}

const porciento = (x: number) => `${Math.round(x * 1000) / 10} %`
const horas = (h: number) =>
  h < 1 ? `${Math.max(1, Math.round(h * 60))} min` : `${Math.round(h * 10) / 10} h`

export function SaludNegocio({ negocio }: { negocio: string }) {
  const { client } = useAuth()
  const [salud, setSalud] = useState<Salud | null>()

  useEffect(() => {
    let vigente = true
    client.rpc('negocio_salud', { p_negocio: negocio }).then(({ data, error }) => {
      if (!vigente) return
      setSalud(error ? null : (data as Salud))
    })
    return () => {
      vigente = false
    }
  }, [client, negocio])

  if (salud === null) return null

  const cancelaDeMas =
    !!salud &&
    salud.tasa_cancelacion !== null &&
    salud.limite_cancelacion !== null &&
    salud.tasa_cancelacion > salud.limite_cancelacion
  const tardaDeMas =
    !!salud &&
    salud.respuesta_horas !== null &&
    salud.limite_respuesta_horas !== null &&
    salud.respuesta_horas > salud.limite_respuesta_horas

  return (
    <section className={s.tarjeta} aria-labelledby="salud-negocio">
      <h2 id="salud-negocio">Salud del negocio</h2>
      <p className={s.atenuado}>Solo para el equipo y el orden en la búsqueda. No se publica.</p>
      {!salud ? (
        <div className={s.cargando} aria-busy="true" />
      ) : (
        <>
          <dl className={s.salud}>
            <div>
              <dt>Tasa de cancelación</dt>
              <dd>
                {salud.tasa_cancelacion === null
                  ? 'Sin reservas todavía'
                  : `${porciento(salud.tasa_cancelacion)} · ${salud.canceladas} de ${salud.reservas} reservas`}
              </dd>
            </div>
            <div>
              <dt>Tiempo de respuesta</dt>
              <dd>
                {salud.respuesta_horas === null
                  ? 'Sin mensajes todavía'
                  : `${horas(salud.respuesta_horas)} en promedio`}
              </dd>
            </div>
            <div>
              <dt>Calificación</dt>
              <dd>
                {salud.calificacion === null
                  ? 'Sin reseñas todavía'
                  : `${salud.calificacion} de 5 · ${salud.resenas} ${salud.resenas === 1 ? 'reseña' : 'reseñas'}`}
              </dd>
            </div>
            <div>
              <dt>Quejas y multas</dt>
              <dd>
                {salud.quejas} {salud.quejas === 1 ? 'queja' : 'quejas'} · {salud.multas}{' '}
                {salud.multas === 1 ? 'multa' : 'multas'}
              </dd>
            </div>
          </dl>
          {cancelaDeMas && (
            <div className={s.avisoSalud} role="note">
              <strong>Cancela más que el límite</strong>
              <span>
                El límite es {porciento(salud.limite_cancelacion!)}. Mientras siga arriba, baja en
                la búsqueda. Conviene hablar con el proveedor.
              </span>
            </div>
          )}
          {tardaDeMas && (
            <div className={s.avisoSalud} role="note">
              <strong>Tarda en contestar</strong>
              <span>
                El límite es {salud.limite_respuesta_horas} h. Mientras siga arriba, baja en la
                búsqueda.
              </span>
            </div>
          )}
        </>
      )}
    </section>
  )
}
