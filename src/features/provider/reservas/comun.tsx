import type { ReactNode } from 'react'
import { Link } from 'react-router'
import s from './ReservasProveedor.module.css'

// Piezas que usan las pantallas del B3 (escritorio y celular).

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Cuadro de fecha: "14 / feb" (el día viene en AAAA-MM-DD, en la hora del negocio). */
export function Fecha({ dia }: { dia: string }) {
  const [, m, d] = dia.split('-')
  return (
    <span className={s.fecha} aria-hidden="true">
      <strong>{d}</strong>
      <small>{MESES[Number(m) - 1]}</small>
    </span>
  )
}

export function Estado({ texto, tono }: { texto: string; tono?: 'pendiente' | 'parado' }) {
  return (
    <span className={s.estado} data-tono={tono}>
      {texto}
    </span>
  )
}

export function Chevron({ hacia = 'derecha' }: { hacia?: 'derecha' | 'izquierda' }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <path
        d={hacia === 'derecha' ? 'M7 4l5 5-5 5' : 'M11 4L6 9l5 5'}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function Iniciales({ nombre, grande }: { nombre: string; grande?: boolean }) {
  const ini = nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('')
  return (
    <span className={s.avatar} data-grande={grande || undefined} aria-hidden="true">
      {ini || 'C'}
    </span>
  )
}

/** Barra de navegación de las pantallas internas en celular: atrás + título. */
export function NavCel({ atras, titulo }: { atras: string; titulo: string }) {
  return (
    <div className={s.navCel}>
      <Link to={atras} className={s.botonRedondo} aria-label="Regresar">
        <Chevron hacia="izquierda" />
      </Link>
      <h1>{titulo}</h1>
      <span />
    </div>
  )
}

export function Par({ k, v, fuerte }: { k: string; v: ReactNode; fuerte?: boolean }) {
  return (
    <div className={s.par}>
      <span>{k}</span>
      <strong style={fuerte ? { fontWeight: 600 } : undefined}>{v}</strong>
    </div>
  )
}

/** Estrellas de 1 a 5 (toca una para elegir). */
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
  return (
    <span
      className={s.estrellas}
      role="radiogroup"
      aria-label={etiqueta}
      data-grande={grande || undefined}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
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
