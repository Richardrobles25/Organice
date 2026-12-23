import { useId, useState } from 'react'
import type { Tarifa } from '@/shared/lib/tarifas'
import { preciosPorFecha } from './cuentaFicha'
import s from './preciosPorFecha.module.css'

/** Con más de estos, los demás se ven al pedirlos. */
const A_LA_VISTA = 6

/**
 * RF-062 · Los precios del servicio en renglones: a la izquierda cuándo aplica, a la derecha cuánto.
 * Primero el normal, luego los de la semana y después las fechas, de la más próxima a la más lejana.
 */
export function PreciosPorFecha({
  tarifas,
  hoy,
  fecha,
}: {
  tarifas: Tarifa[]
  hoy: string
  /** La fecha elegida: su precio se marca y siempre queda a la vista. */
  fecha?: string
}) {
  const [todos, setTodos] = useState(false)
  const id = useId()
  const precios = preciosPorFecha(tarifas, hoy, fecha)
  if (precios.length === 0) return null
  const sobran = precios.length > A_LA_VISTA
  const visibles =
    todos || !sobran ? precios : precios.filter((p, i) => i < A_LA_VISTA || p.esLaTuya)
  return (
    <>
      <ul className={s.lista} id={id}>
        {visibles.map((p, i) => (
          <li key={i} data-tuya={p.esLaTuya || undefined}>
            <span className={s.cual}>
              <span className={s.nombre}>
                {p.nombre}
                {p.esLaTuya && <small className={s.tuya}>Tu fecha</small>}
              </span>
              {p.cuando && <small className={s.cuando}>{p.cuando}</small>}
            </span>
            <span className={s.monto}>{p.monto}</span>
          </li>
        ))}
      </ul>
      {sobran && (
        <button
          type="button"
          className={s.mas}
          aria-expanded={todos}
          aria-controls={id}
          onClick={() => setTodos((v) => !v)}
        >
          {todos ? 'Ver menos' : `Ver los ${precios.length} precios`}
        </button>
      )}
    </>
  )
}
