// Bloque B1 · RF-056 y RF-062 · Revisa una foto de un documento en el mismo aparato: si sus orillas
// coinciden con el recuadro, si se ve borrosa, oscura o con reflejo. Solo cuentas sobre los puntos de
// la imagen, sin librerías y sin mandar nada. Ayuda a tomarla bien; no dice si el documento es real.

export type Pixeles = { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
export type Gris = { v: Float32Array; ancho: number; alto: number }
/** Posición y tamaño de 0 a 1 sobre la imagen. */
export type Rect = { x: number; y: number; w: number; h: number }

export function aGris({ data, width, height }: Pixeles): Gris {
  const v = new Float32Array(width * height)
  for (let i = 0, p = 0; i < v.length; i++, p += 4)
    v[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]
  return { v, ancho: width, alto: height }
}

/**
 * Qué tan borrosa está, de 0 (nítida) a 1. Se desenfoca un poco más a propósito: si casi no cambia,
 * es que ya estaba borrosa. Así no depende de cuánto texto tenga el documento.
 */
export function borrosidad({ v, ancho, alto }: Gris): number {
  const medir = (paso: number, largo: number, filas: number, salto: number) => {
    let total = 0
    let perdido = 0
    for (let f = 0; f < filas; f++) {
      const base = f * salto
      let suma = 0
      for (let i = 0; i < 9; i++) suma += v[base + i * paso]
      let antes = suma / 9
      for (let i = 5; i < largo - 4; i++) {
        suma += v[base + (i + 4) * paso] - v[base + (i - 5) * paso]
        const ahora = suma / 9
        const original = Math.abs(v[base + i * paso] - v[base + (i - 1) * paso])
        total += original
        perdido += Math.max(0, original - Math.abs(ahora - antes))
        antes = ahora
      }
    }
    return total ? (total - perdido) / total : 1
  }
  return Math.max(medir(1, ancho, alto, ancho), medir(ancho, alto, ancho, 1))
}

export function luz({ v }: Gris): number {
  let suma = 0
  for (const x of v) suma += x
  return suma / v.length
}

/**
 * Parte de la imagen que está quemada en bloque (un reflejo), no puntos blancos sueltos. La INE es
 * casi blanca: solo cuenta lo que brilla bastante más que el resto de la credencial.
 */
export function reflejo({ v, ancho, alto }: Gris): number {
  const [COLS, FILAS] = [16, 10]
  let quemados = 0
  const cuenta = new Uint32Array(256)
  for (const x of v) cuenta[Math.min(255, Math.round(x))]++
  let [papel, suma] = [0, 0]
  while (papel < 255 && (suma += cuenta[papel]) < v.length * 0.6) papel++
  if (papel > 205) return 0
  for (let f = 0; f < FILAS; f++)
    for (let c = 0; c < COLS; c++) {
      const [x0, x1] = [Math.floor((c * ancho) / COLS), Math.floor(((c + 1) * ancho) / COLS)]
      const [y0, y1] = [Math.floor((f * alto) / FILAS), Math.floor(((f + 1) * alto) / FILAS)]
      let blancos = 0
      for (let y = y0; y < y1; y++)
        for (let x = x0; x < x1; x++) if (v[y * ancho + x] >= 250) blancos++
      if (blancos > (x1 - x0) * (y1 - y0) * 0.7) quemados++
    }
  return quemados / (COLS * FILAS)
}

/** Qué tanto debe cambiar el tono para contar como orilla. */
const CONTRASTE = 12
const MUESTRAS = 40

/**
 * Cuántas de las 4 orillas del recuadro tienen una línea recta encima o muy cerca (el borde del
 * documento). Acepta que esté un poco chueca.
 */
export function orillas(g: Gris, marco: Rect): number {
  const { v, ancho, alto } = g
  const margen = Math.round(marco.w * ancho * 0.1)
  const lado = (horizontal: boolean, centro: number, desde: number, hasta: number) => {
    const tope = horizontal ? alto : ancho
    const punto = (a: number, b: number) => (horizontal ? v[b * ancho + a] : v[a * ancho + b])
    // Por cada muestra a lo largo de la orilla, dónde cambia el tono.
    const cambia: boolean[][] = []
    for (let m = 0; m < MUESTRAS; m++) {
      const a = Math.round(desde + (hasta - desde) * (0.08 + (0.84 * m) / (MUESTRAS - 1)))
      const fila: boolean[] = []
      for (let d = -margen; d <= margen; d++) {
        const b = Math.round(centro) + d
        fila.push(
          b >= 3 &&
            b < tope - 3 &&
            Math.abs(
              punto(a, b + 1) +
                punto(a, b + 2) +
                punto(a, b + 3) -
                punto(a, b - 1) -
                punto(a, b - 2) -
                punto(a, b - 3),
            ) >
              CONTRASTE * 3,
        )
      }
      cambia.push(fila)
    }
    const largo = hasta - desde
    let mejor = 0
    for (let inclina = -0.1; inclina <= 0.101; inclina += 0.02)
      for (let d = 0; d <= margen * 2; d++) {
        let cuantas = 0
        for (let m = 0; m < MUESTRAS; m++) {
          const p = Math.round(d + inclina * largo * (m / (MUESTRAS - 1) - 0.5))
          if (cambia[m][p] || cambia[m][p - 1] || cambia[m][p + 1]) cuantas++
        }
        mejor = Math.max(mejor, cuantas / MUESTRAS)
      }
    return mejor >= 0.6
  }
  const [x0, x1] = [marco.x * ancho, (marco.x + marco.w) * ancho]
  const [y0, y1] = [marco.y * alto, (marco.y + marco.h) * alto]
  return [
    lado(true, y0, x0, x1),
    lado(true, y1, x0, x1),
    lado(false, x0, y0, y1),
    lado(false, x1, y0, y1),
  ].filter(Boolean).length
}

/**
 * ¿El recuadro está lleno de lado a lado? Busca texto o dibujo en sus dos orillas. Sirve cuando el
 * borde no se distingue (una credencial clara sobre una mesa clara) y descarta la que está lejos.
 */
export function lleno({ v, ancho, alto }: Gris, marco: Rect): boolean {
  const [y0, y1] = [Math.round(marco.y * alto), Math.round((marco.y + marco.h) * alto)]
  const franja = (desde: number, hasta: number) => {
    const [x0, x1] = [desde, hasta].map((f) => Math.round((marco.x + marco.w * f) * ancho))
    let cuantos = 0
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++)
        if (Math.abs(v[y * ancho + x] - v[y * ancho + x - 2]) > 24) cuantos++
    return cuantos / ((x1 - x0) * (y1 - y0))
  }
  return Math.min(franja(0.03, 0.2), franja(0.8, 0.97)) > LIMITES.lleno
}

/** Cuánto cambió la imagen desde el cuadro anterior (miniaturas del mismo tamaño). */
export function movimiento(a: Gris, b: Gris): number {
  let suma = 0
  for (let i = 0; i < a.v.length; i++) suma += Math.abs(a.v[i] - b.v[i])
  return suma / a.v.length
}

// ============================================================ Qué decirle a la persona
export const LIMITES = { borrosa: 0.55, oscura: 65, reflejo: 0.025, quieta: 10, lleno: 0.02 }

export type Problema = 'oscura' | 'reflejo' | 'borrosa'

/** Lo que tiene mal la foto, de lo más importante a lo menos. Las hojas blancas no cuentan como reflejo. */
export function problemas(g: Gris, esTarjeta: boolean): Problema[] {
  const lista: Problema[] = []
  if (luz(g) < LIMITES.oscura) lista.push('oscura')
  if (esTarjeta && reflejo(g) > LIMITES.reflejo) lista.push('reflejo')
  if (borrosidad(g) > LIMITES.borrosa) lista.push('borrosa')
  return lista
}

export const CONSEJO: Record<Problema, string> = {
  oscura: 'Falta luz. Acércate a una ventana o prende un foco.',
  reflejo: 'Hay un reflejo. Inclínala un poco o cámbiate de lugar.',
  borrosa: 'Se ve borrosa. Aleja un poco el teléfono y no lo muevas.',
}

export const DEFECTO: Record<Problema, string> = {
  oscura: 'La foto salió oscura.',
  reflejo: 'La foto tiene un reflejo que tapa datos.',
  borrosa: 'La foto salió borrosa.',
}
