// Bloque B1 · RF-057 · Qué se le pide a la persona en cada momento del video. Sin cámara ni pantalla,
// para poder probarlo: recibe lo que se ve en cada cuadro y dice qué sigue.

export type Movimiento = 'izquierda' | 'derecha'

export type Cara = {
  x: number
  y: number
  /** De las cejas a la barba, respecto a lo que se ve. */
  alto: number
  /** De -1 a 1; positivo = voltea a su izquierda. */
  giro: number
  /** Qué tan abierta está la boca. */
  boca: number
}

export const MOVIMIENTOS: Record<Movimiento, { pide: string; nombre: string }> = {
  izquierda: { pide: 'Voltea a tu izquierda', nombre: 'Voltear a la izquierda' },
  derecha: { pide: 'Voltea a tu derecha', nombre: 'Voltear a la derecha' },
}

/**
 * Solo se pide voltear a los dos lados (decisión de Ricardo, 16/12/2026). La base todavía sortea
 * también "boca" y "acercate": de ahí solo se toma el orden, y el lado que falte va al final. El
 * teléfono y la revisión del equipo hacen la misma cuenta.
 */
export function soloVoltear(sorteo: string[]): Movimiento[] {
  const lados = sorteo.filter((m): m is Movimiento => m === 'izquierda' || m === 'derecha')
  return [...new Set<Movimiento>([...lados, 'izquierda', 'derecha'])]
}

/** Centro del círculo en pantalla. */
export const CENTRO = { x: 0.5, y: 0.52 }

/** Qué tanto hay que voltear. */
export const GIRO = 0.3

/** ¿Hace el movimiento? */
export function cumple(m: Movimiento, c: Cara): boolean {
  return m === 'izquierda' ? c.giro > GIRO : c.giro < -GIRO
}

/** Círculo donde va la cara, sobre una vista de 300 por 400. */
export const CIRCULO = { x: 300 * CENTRO.x, y: 400 * CENTRO.y, r: 126 }

/** Qué corregir para quedar de frente dentro del círculo, o `null` si ya está. */
export function acomodo(c: Cara): string | null {
  if (c.alto < 0.26) return 'Acércate un poco'
  // Más cerca, el detector deja de ver la cara completa cuando se le pide acercarse.
  if (c.alto > 0.42) return 'Aléjate un poco'
  if (Math.abs(c.x - CENTRO.x) > 0.13 || Math.abs(c.y - CENTRO.y - 0.04) > 0.14)
    return 'Pon tu cara dentro del círculo'
  if (Math.abs(c.giro) > 0.18) return 'Mira de frente'
  return null
}

export type Guia = {
  fase: 'acomodar' | 'mover' | 'centro' | 'fin'
  /** Movimientos hechos. */
  hechos: number
  texto: string
  /** La cabeza se pinta de verde. */
  bien: boolean
  /** Desde cuándo cumple lo que se le pide, y desde cuándo algo anda mal. */
  desde?: number
  malDesde?: number
  grabaDesde?: number
  /** Por qué volvió a empezar. */
  motivo?: string
}

export const GUIA_INICIAL: Guia = {
  fase: 'acomodar',
  hechos: 0,
  texto: 'Pon tu cara dentro del círculo',
  bien: false,
}

/** Cuánto se sostiene cada cosa para darla por buena (milisegundos). */
const SOSTENER = { acomodar: 900, mover: 250, centro: 450 }
const PARPADEO = 400
const SIN_CARA = 1500
const OTRA_CARA = 700
/** Con todo y pausas; después se vuelve a empezar para que el video no pese de más. */
export const LIMITE = 45_000

/** El siguiente paso con lo que se ve ahora (`ahora` en milisegundos). */
export function avanzar(g: Guia, caras: Cara[], movimientos: Movimiento[], ahora: number): Guia {
  if (g.fase === 'fin') return g
  const grabando = g.fase !== 'acomodar'
  const empezarDeNuevo = (motivo: string): Guia => ({ ...GUIA_INICIAL, motivo })

  if (grabando && ahora - (g.grabaDesde ?? ahora) > LIMITE)
    return empezarDeNuevo('Se acabó el tiempo. Vamos otra vez.')

  if (caras.length !== 1) {
    const malDesde = g.malDesde ?? ahora
    // Al voltear de más la cámara pierde la cara: lo que ya llevaba del movimiento sigue contando.
    const desde = caras.length ? undefined : g.desde
    const texto = caras.length
      ? 'Solo debe verse una persona'
      : g.fase === 'mover' && desde !== undefined
        ? 'Volteaste de más, regresa un poco'
        : 'No vemos tu cara'
    if (grabando && ahora - malDesde > (caras.length ? OTRA_CARA : SIN_CARA))
      return empezarDeNuevo(
        caras.length
          ? 'Se vio a otra persona. Vamos otra vez.'
          : 'Dejamos de ver tu cara. Vamos otra vez.',
      )
    // Un cuadro suelto sin cara no cambia la indicación: parpadearía.
    if (grabando && ahora - malDesde < PARPADEO) return { ...g, malDesde, desde }
    return { ...g, malDesde, desde, bien: false, texto }
  }

  const cara = caras[0]
  const limpia = { ...g, malDesde: undefined }

  if (g.fase === 'mover') {
    const m = movimientos[g.hechos]
    const { pide } = MOVIMIENTOS[m]
    const bien = cumple(m, cara)
    const desde = bien ? (g.desde ?? ahora) : undefined
    if (bien && ahora - desde! >= SOSTENER.mover)
      return {
        ...limpia,
        fase: 'centro',
        hechos: g.hechos + 1,
        desde: undefined,
        bien: true,
        texto: 'Bien, vuelve a mirar de frente',
      }
    return { ...limpia, desde, bien, texto: pide }
  }

  const corregir = acomodo(cara)
  const desde = corregir ? undefined : (g.desde ?? ahora)
  const listo = desde !== undefined && ahora - desde >= SOSTENER[g.fase]

  if (g.fase === 'acomodar') {
    if (listo) {
      const { pide } = MOVIMIENTOS[movimientos[0]]
      return {
        fase: 'mover',
        hechos: 0,
        texto: pide,
        bien: false,
        grabaDesde: ahora,
      }
    }
    return { ...limpia, desde, bien: !corregir, texto: corregir ?? 'Así, no te muevas' }
  }

  if (listo) {
    if (g.hechos >= movimientos.length)
      return {
        ...limpia,
        fase: 'fin',
        bien: true,
        desde: undefined,
        texto: 'Listo',
      }
    const { pide } = MOVIMIENTOS[movimientos[g.hechos]]
    return { ...limpia, fase: 'mover', desde: undefined, bien: false, texto: pide }
  }
  return {
    ...limpia,
    desde,
    bien: !corregir,
    texto: 'Bien, vuelve a mirar de frente',
  }
}

/**
 * Los movimientos que de verdad se ven en un video ya grabado, en el orden que se pidieron. El
 * teléfono de quien graba no es prueba: el equipo lo vuelve a revisar con esto.
 */
export function movimientosVistos(cuadros: Cara[], movimientos: Movimiento[]): boolean[] {
  const deFrente = cuadros.some((c) => Math.abs(c.giro) < 0.18)
  let i = 0
  return movimientos.map((m) => {
    if (!deFrente) return false
    const en = cuadros.findIndex((c, n) => n >= i && cumple(m, c))
    if (en < 0) return false
    i = en + 1
    return true
  })
}
