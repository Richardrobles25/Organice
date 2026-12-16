import { CONSEJO, type Problema } from './revisar'

// Bloque B1 · RF-056 y RF-062 · Cuándo se toma la foto sola. Sin cámara ni pantalla, para poder
// probarlo: recibe lo que se midió en cada cuadro y dice qué mostrar y si ya se toma.

/** Verde y quieto este tiempo: se toma. */
const QUIETO = 400
/** Verde este tiempo aunque tiemble la mano: se toma el mejor cuadro. */
const CON_TEMBLOR = 1200
/** En su lugar pero con algo que corregir: se avisa un rato y luego se toma el mejor cuadro. */
const AVISANDO = 3000
/** Sin distinguir las orillas, pero con texto nítido dentro del recuadro. */
const SIN_ORILLAS = 1500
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
  texto: string | null
  verde: boolean
  tomar: boolean
  llenoDesde?: number
  lugarDesde?: number
  lugarHasta?: number
  verdeDesde?: number
  verdeHasta?: number
  quietaDesde?: number
}

export const DISPARO_INICIAL: Disparo = { texto: null, verde: false, tomar: false }

/** El siguiente estado (`t` en milisegundos). `texto` nulo = la indicación de siempre. */
export function disparo(d: Disparo, c: Cuadro, t: number): Disparo {
  const llenoDesde = c.lleno && !c.problemas.length ? (d.llenoDesde ?? t) : undefined
  const ve = c.orillas >= 2 || (llenoDesde !== undefined && t - llenoDesde >= SIN_ORILLAS)
  const lugarHasta = ve ? t : d.lugarHasta
  if (lugarHasta === undefined || t - lugarHasta > PERDON) return { ...DISPARO_INICIAL, llenoDesde }

  const lugarDesde = d.lugarDesde ?? t
  const [mala] = c.problemas
  const bien = ve && !mala
  const verdeHasta = bien ? t : d.verdeHasta
  const verde = verdeHasta !== undefined && t - verdeHasta <= PERDON
  const verdeDesde = verde ? (d.verdeDesde ?? t) : undefined
  const quietaDesde = verde && c.quieta ? (d.quietaDesde ?? t) : undefined
  return {
    llenoDesde,
    lugarDesde,
    lugarHasta,
    verdeDesde,
    verdeHasta: verde ? verdeHasta : undefined,
    quietaDesde,
    verde,
    texto: verde ? 'Así, no lo muevas' : mala ? CONSEJO[mala] : null,
    tomar:
      (quietaDesde !== undefined && t - quietaDesde >= QUIETO) ||
      (verdeDesde !== undefined && t - verdeDesde >= CON_TEMBLOR) ||
      // A oscuras no tiene caso: ahí sí se espera a que haya luz.
      (mala !== undefined && mala !== 'oscura' && t - lugarDesde >= AVISANDO),
  }
}
