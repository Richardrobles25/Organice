import { CONSEJO, type Problema } from './revisar'

// Bloque B1 · RF-056 y RF-062 · Cuándo vale la pena leer el cuadro para tomar la foto sola. Sin
// cámara ni pantalla, para poder probarlo: recibe lo que se midió en cada cuadro y dice qué mostrar y
// si ya se puede leer. La foto se toma solo si al leerlo se reconoce el documento (`reconocer.ts`):
// nunca por tiempo, ni borrosa.

/** En su lugar, nítida y quieta este tiempo: se lee. */
const QUIETO = 300
/** Sin distinguir las orillas, pero con texto nítido dentro del recuadro. */
const SIN_ORILLAS = 1000
/** Un cuadro suelto que falle no reinicia la cuenta. */
const PERDON = 400

export type Cuadro = {
  /** Orillas del documento que coinciden con el recuadro (0 a 4). */
  orillas: number
  /** Hay texto o dibujo dentro del recuadro. */
  lleno: boolean
  problemas: Problema[]
  quieta: boolean
}

export type Disparo = {
  /** Nulo = la indicación de siempre. */
  texto: string | null
  /** Este cuadro se puede leer. */
  leer: boolean
  llenoDesde?: number
  lugarHasta?: number
  quietaDesde?: number
}

export const DISPARO_INICIAL: Disparo = { texto: null, leer: false }

/** El siguiente estado (`t` en milisegundos). */
export function disparo(d: Disparo, c: Cuadro, t: number): Disparo {
  const [mala] = c.problemas
  const llenoDesde = c.lleno && !mala ? (d.llenoDesde ?? t) : undefined
  const ve = c.orillas >= 2 || (llenoDesde !== undefined && t - llenoDesde >= SIN_ORILLAS)
  const lugarHasta = ve ? t : d.lugarHasta
  if (lugarHasta === undefined || t - lugarHasta > PERDON) return { ...DISPARO_INICIAL, llenoDesde }

  const quietaDesde = ve && !mala && c.quieta ? (d.quietaDesde ?? t) : undefined
  return {
    llenoDesde,
    lugarHasta,
    quietaDesde,
    texto: mala ? CONSEJO[mala] : null,
    leer: quietaDesde !== undefined && t - quietaDesde >= QUIETO,
  }
}
