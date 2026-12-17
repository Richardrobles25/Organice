// Bloque B1 · RF-085 · Los rasgos de una cara en números, con SFace (OpenCV). Dos fotos de la misma
// persona dan números parecidos. Cómo se eligió y se midió: `lectura/modelos/LEEME.md`.
import type { Modelo } from './lectura/motor'
import rostroUrl from './lectura/modelos/rostro.onnx?url'
import { lienzo } from './hojas'

type Punto = { x: number; y: number }

/** Lado del recorte que espera el modelo y dónde deben quedar ojos, nariz y las orillas de la boca. */
const LADO = 112
const LUGAR = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
]

let modelo: Promise<Modelo> | undefined
export function cargarRasgos(): Promise<Modelo> {
  // Aparte: el motor pesa y solo hace falta al comparar, no al abrir el panel.
  modelo ??= import('./lectura/motor')
    .then((m) => m.abrirModelo(rostroUrl))
    .catch((e) => {
      modelo = undefined
      throw e
    })
  return modelo
}

const centro = (p: Punto[]): Punto => ({
  x: p.reduce((t, q) => t + q.x, 0) / p.length,
  y: p.reduce((t, q) => t + q.y, 0) / p.length,
})

/** Giro, tamaño y lugar que llevan los cinco puntos de una cara a donde los espera el modelo. */
export function acomodo(p: Punto[]) {
  const cinco = [centro(p.slice(36, 42)), centro(p.slice(42, 48)), p[30], p[48], p[54]]
  const de = centro(cinco)
  const a = centro(LUGAR.map(([x, y]) => ({ x, y })))
  let [coseno, seno, total] = [0, 0, 0]
  cinco.forEach((q, i) => {
    const [x, y] = [q.x - de.x, q.y - de.y]
    const [u, v] = [LUGAR[i][0] - a.x, LUGAR[i][1] - a.y]
    coseno += x * u + y * v
    seno += x * v - y * u
    total += x * x + y * y
  })
  const [c, s] = [coseno / total, seno / total]
  return [c, s, -s, c, a.x - c * de.x + s * de.y, a.y - s * de.x - c * de.y] as const
}

/**
 * Quita lo que no es de la cara: el color de la luz (un foco o una cortina roja) y lo lavado o
 * oscuro de la foto. `gris` además quita todo el color, como en una credencial desteñida.
 */
export function emparejar(d: Uint8ClampedArray, gris: boolean) {
  const n = d.length / 4
  const canales = [0, 1, 2].map((k) => {
    const cuenta = new Uint32Array(256)
    for (let i = k; i < d.length; i += 4) cuenta[d[i]]++
    const corte = (parte: number) => {
      let suma = 0
      for (let v = 0; v < 256; v++) if ((suma += cuenta[v]) >= n * parte) return v
      return 255
    }
    return [corte(0.02), corte(0.98)]
  })
  for (let i = 0; i < d.length; i += 4) {
    const v = canales.map(([min, max], k) =>
      Math.max(0, Math.min(255, ((d[i + k] - min) * 235) / Math.max(24, max - min) + 10)),
    )
    const luz = 0.3 * v[0] + 0.5 * v[1] + 0.2 * v[2]
    for (let k = 0; k < 3; k++) d[i + k] = gris ? luz : v[k]
  }
}

/** De tamaño 1, para que dos caras se comparen solo por su dirección. */
const unitario = (v: Float32Array) => {
  const largo = Math.hypot(...v) || 1
  return v.map((x) => x / largo)
}

/** Varias tomas de la misma cara en una sola: lo que cambia entre ellas se cancela. */
export const juntar = (todos: Float32Array[]): Float32Array =>
  unitario(todos[0].map((_, i) => todos.reduce((t, r) => t + r[i], 0)))

/** De -1 a 1: qué tanto se parecen dos caras. */
export const semejanza = (a: Float32Array, b: Float32Array): number =>
  a.reduce((t, v, i) => t + v * b[i], 0)

/** Los rasgos de una cara: junta verla derecha y en espejo, tal cual, sin el color de la luz y en gris. */
export async function rasgosDe(de: HTMLCanvasElement, puntos: Punto[]): Promise<Float32Array> {
  const correr = await cargarRasgos()
  const vistas: Float32Array[] = []
  for (const espejo of [false, true])
    for (const arreglo of ['nada', 'color', 'gris']) {
      const { ctx } = lienzo(LADO, LADO)
      ctx.imageSmoothingQuality = 'high'
      if (espejo) ctx.setTransform(-1, 0, 0, 1, LADO, 0)
      ctx.transform(...acomodo(puntos))
      ctx.drawImage(de, 0, 0)
      const d = ctx.getImageData(0, 0, LADO, LADO).data
      if (arreglo !== 'nada') emparejar(d, arreglo === 'gris')
      const n = LADO * LADO
      const entra = new Float32Array(n * 3)
      for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) entra[k * n + i] = d[i * 4 + k]
      const { data } = await correr(entra, [1, 3, LADO, LADO])
      vistas.push(unitario(data as Float32Array))
    }
  return juntar(vistas)
}
