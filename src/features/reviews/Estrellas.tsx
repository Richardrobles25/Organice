import { useRef, type KeyboardEvent } from 'react'
import s from './Resenas.module.css'

const UNO_A_CINCO = [1, 2, 3, 4, 5]

/** Estrellas de 1 a 5 para elegir (con el dedo, el mouse o las flechas del teclado). */
export function Estrellas({
  valor,
  onCambio,
  etiqueta,
  grande,
}: {
  valor: number
  onCambio: (n: number) => void
  etiqueta: string
  grande?: boolean
}) {
  const grupo = useRef<HTMLSpanElement>(null)
  const teclas = (e: KeyboardEvent) => {
    const paso = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (!paso) return
    e.preventDefault()
    const n = Math.min(5, Math.max(1, valor + paso))
    onCambio(n)
    grupo.current?.querySelectorAll('button')[n - 1]?.focus()
  }
  return (
    <span
      ref={grupo}
      className={s.elegir}
      role="radiogroup"
      aria-label={etiqueta}
      data-grande={grande || undefined}
      onKeyDown={teclas}
    >
      {UNO_A_CINCO.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          tabIndex={n === (valor || 1) ? 0 : -1}
          aria-checked={n === valor}
          aria-label={`${n} ${n === 1 ? 'estrella' : 'estrellas'}`}
          data-llena={n <= valor}
          onClick={() => onCambio(n)}
        >
          ★
        </button>
      ))}
    </span>
  )
}

/** Las estrellas que ya se pusieron. */
export function EstrellasFijas({ valor }: { valor: number }) {
  return (
    <span className={s.fijas} role="img" aria-label={`${valor} de 5 estrellas`}>
      {UNO_A_CINCO.map((n) => (
        <span key={n} data-llena={n <= Math.round(valor)}>
          ★
        </span>
      ))}
    </span>
  )
}
