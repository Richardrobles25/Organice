import type { Movimiento } from './guia'
import s from './Cabeza.module.css'

// Bloque B1 · RF-057 · La cabeza animada que enseña qué hacer, encima de la cámara, para no tener que
// leer. Se mueve como un espejo: hacia el mismo lado que la imagen de la persona. El texto lo dice
// la indicación de arriba, así que aquí todo es dibujo.

export type Gesto = Movimiento | 'frente'

export function Cabeza({ gesto }: { gesto: Gesto }) {
  return (
    <div className={s.guia} data-gesto={gesto} aria-hidden="true">
      {(gesto === 'izquierda' || gesto === 'derecha') && (
        <svg className={s.flechas} viewBox="0 0 64 40">
          {[4, 22, 40].map((x) => (
            <path key={x} d={`M${x} 6l14 14-14 14`} />
          ))}
        </svg>
      )}
      <svg className={s.cabeza} viewBox="0 0 100 110">
        <g className={s.todo}>
          <path className={s.cuello} d="M38 84h24v20H38z" />
          <ellipse className={s.oreja} data-lado="i" cx="15" cy="56" rx="7" ry="11" />
          <ellipse className={s.oreja} data-lado="d" cx="85" cy="56" rx="7" ry="11" />
          <ellipse className={s.piel} cx="50" cy="54" rx="35" ry="40" />
          <path
            className={s.pelo}
            d="M14 50C10 22 28 8 50 8s40 14 36 42c-6-14-16-20-36-20S20 36 14 50z"
          />
          <g className={s.cara}>
            <circle cx="37" cy="54" r="4" />
            <circle cx="63" cy="54" r="4" />
            <path className={s.nariz} d="M50 56v10h5" />
            <path className={s.sonrisa} d="M39 76q11 8 22 0" />
            <ellipse className={s.boca} cx="50" cy="77" rx="9" ry="10" />
          </g>
        </g>
      </svg>
    </div>
  )
}
