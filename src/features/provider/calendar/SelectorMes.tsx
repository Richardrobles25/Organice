import { useEffect, useRef, useState } from 'react'
import { MESES } from './agenda'
import s from './calendario.module.css'

const ANIOS = 5 // cuántos años atrás y adelante se puede ir

/** El nombre del mes es un botón: abre el año y los 12 meses para saltar directo a otro. */
export function SelectorMes({
  mes,
  hoy,
  texto,
  onElegir,
}: {
  /** AAAA-MM */
  mes: string
  hoy: string
  texto: string
  onElegir: (mes: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [anio, setAnio] = useState(Number(mes.slice(0, 4)))
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const actual = Number(hoy.slice(0, 4))

  // Se cierra con Esc o tocando afuera.
  useEffect(() => {
    if (!abierto) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      boton.current?.focus()
    }
    const afuera = (e: PointerEvent) =>
      !caja.current?.contains(e.target as Node) && setAbierto(false)
    document.addEventListener('keydown', tecla)
    document.addEventListener('pointerdown', afuera)
    return () => {
      document.removeEventListener('keydown', tecla)
      document.removeEventListener('pointerdown', afuera)
    }
  }, [abierto])

  return (
    <div className={s.selectorMes} ref={caja}>
      <h2 aria-live="polite">
        <button
          ref={boton}
          type="button"
          aria-expanded={abierto}
          aria-haspopup="dialog"
          title="Elegir mes y año"
          onClick={() => {
            setAnio(Number(mes.slice(0, 4)))
            setAbierto((x) => !x)
          }}
        >
          <span key={texto}>{texto}</span>
          <i aria-hidden="true" />
        </button>
      </h2>
      {abierto && (
        <div className={s.panelMes} role="dialog" aria-label="Elegir mes y año">
          <div className={s.panelAnio}>
            <button
              type="button"
              className={s.redondo}
              aria-label="Año anterior"
              disabled={anio <= actual - ANIOS}
              onClick={() => setAnio(anio - 1)}
            >
              ‹
            </button>
            <strong key={anio} aria-live="polite">
              {anio}
            </strong>
            <button
              type="button"
              className={s.redondo}
              aria-label="Año siguiente"
              disabled={anio >= actual + ANIOS}
              onClick={() => setAnio(anio + 1)}
            >
              ›
            </button>
          </div>
          <div className={s.panelMeses}>
            {MESES.map((m, i) => {
              const clave = `${anio}-${String(i + 1).padStart(2, '0')}`
              return (
                <button
                  key={m}
                  type="button"
                  aria-label={`${m} ${anio}`}
                  aria-pressed={clave === mes}
                  aria-current={clave === hoy.slice(0, 7) ? 'date' : undefined}
                  onClick={() => {
                    setAbierto(false)
                    boton.current?.focus()
                    onElegir(clave)
                  }}
                >
                  {m.slice(0, 3)}
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
