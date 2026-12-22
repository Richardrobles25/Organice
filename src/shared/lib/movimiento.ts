// Cómo entra y sale un aviso: abre o cierra su lugar poco a poco, para que lo de abajo se deslice en
// vez de brincar. Lo que va fijo a la ventana no empuja nada: solo sube y aparece.

const SUAVE = 'cubic-bezier(0.2, 0, 0, 1)'
export const SALIDA_MS = 220

/** Quien pidió "Reducir movimiento" (y las pruebas, sin animaciones) ve el cambio directo. */
const sinMovimiento = (el: HTMLElement) =>
  typeof el.animate !== 'function' ||
  !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches

const flota = (el: HTMLElement) =>
  !!el.parentElement && getComputedStyle(el.parentElement).position === 'fixed'

/** Cerrado del todo, sin dejar tampoco el espacio que lo separa de lo demás. */
function cerrado(el: HTMLElement): Keyframe {
  const separacion = el.parentElement
    ? Number.parseFloat(getComputedStyle(el.parentElement).rowGap) || 0
    : 0
  return {
    height: '0px',
    minHeight: '0px',
    paddingTop: '0px',
    paddingBottom: '0px',
    marginBottom: `${-separacion}px`,
    overflow: 'hidden',
    opacity: 0,
  }
}

function abierto(el: HTMLElement): Keyframe {
  const c = getComputedStyle(el)
  return {
    height: `${el.offsetHeight}px`,
    minHeight: '0px',
    paddingTop: c.paddingTop,
    paddingBottom: c.paddingBottom,
    marginBottom: c.marginBottom,
    overflow: 'hidden',
    opacity: 1,
  }
}

export function entrar(el: HTMLElement) {
  if (sinMovimiento(el)) return
  el.animate(
    flota(el)
      ? [
          { opacity: 0, transform: 'translateY(16px)' },
          { opacity: 1, transform: 'none' },
        ]
      : [cerrado(el), abierto(el)],
    { duration: 280, easing: SUAVE },
  )
}

/** Otro aviso ocupa el lugar del anterior: cambia ahí mismo, sin volver a entrar. */
export function renovar(el: HTMLElement) {
  if (sinMovimiento(el)) return
  el.animate(
    [
      { opacity: 0.5, transform: 'scale(0.985)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 240, easing: SUAVE },
  )
}

/** Termina cuando ya se puede quitar el elemento. */
export async function salir(el: HTMLElement | null | undefined) {
  if (!el || sinMovimiento(el)) return
  const animacion = el.animate(
    flota(el)
      ? [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(8px)' },
        ]
      : [abierto(el), cerrado(el)],
    { duration: SALIDA_MS, easing: SUAVE, fill: 'forwards' },
  )
  await animacion.finished.catch(() => undefined)
}
