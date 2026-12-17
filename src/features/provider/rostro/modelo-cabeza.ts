// Bloque B1 · RF-057 · La cabeza 3D de líneas, hecha con cuentas: anillos horizontales y líneas de
// arriba a abajo sobre una forma con frente, ojos, nariz, boca y barba. Sin librerías ni archivos.
// Medidas: x a la derecha, y hacia arriba, z hacia quien mira; la cara va de -1 (barba) a 1.

/** Curva suave que pasa por esos puntos (`[y, valor]`, de arriba a abajo). */
function curva(puntos: [number, number][]) {
  return (y: number) => {
    const i = Math.max(
      0,
      Math.min(
        puntos.length - 2,
        puntos.findIndex(([,], n) => y >= (puntos[n + 1]?.[0] ?? -Infinity)),
      ),
    )
    const [[y0, a], [y1, b]] = [puntos[i], puntos[i + 1]]
    const antes = puntos[i - 1] ?? puntos[i]
    const luego = puntos[i + 2] ?? puntos[i + 1]
    const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)))
    const [m0, m1] = [
      ((b - antes[1]) / (y1 - antes[0])) * (y1 - y0),
      ((luego[1] - a) / (luego[0] - y0)) * (y1 - y0),
    ]
    const [t2, t3] = [t * t, t * t * t]
    return (
      (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * b + (t3 - t2) * m1
    )
  }
}

const ancho = curva([
  [1, 0],
  [0.97, 0.2],
  [0.88, 0.41],
  [0.7, 0.59],
  [0.45, 0.68],
  [0.15, 0.69],
  [-0.15, 0.65],
  [-0.4, 0.585],
  [-0.62, 0.49],
  [-0.8, 0.36],
  [-0.93, 0.22],
  [-1, 0.06],
])
const frente = curva([
  [1, 0],
  [0.97, 0.24],
  [0.88, 0.46],
  [0.7, 0.65],
  [0.45, 0.76],
  [0.25, 0.78],
  [0.1, 0.73],
  [-0.15, 0.76],
  [-0.4, 0.77],
  [-0.62, 0.72],
  [-0.8, 0.71],
  [-0.93, 0.55],
  [-1, 0.3],
])
const atras = curva([
  [1, 0],
  [0.97, 0.26],
  [0.88, 0.52],
  [0.7, 0.75],
  [0.45, 0.88],
  [0.15, 0.86],
  [-0.15, 0.68],
  [-0.4, 0.48],
  [-0.62, 0.34],
  [-0.8, 0.22],
  [-1, 0.05],
])

const campana = (d: number, ancho: number) => Math.exp(-((d / ancho) ** 2))

/** Lo que sale o se hunde de la cara en ese punto. */
function relieve(x: number, y: number): number {
  const lado = Math.abs(x)
  const puente = y > -0.19 ? Math.max(0, Math.min(1, (0.27 - y) / 0.44)) : campana(y + 0.19, 0.06)
  return (
    0.27 * puente * campana(x, 0.07 + 0.07 * puente) +
    0.05 * campana(lado - 0.12, 0.06) * campana(y + 0.17, 0.07) -
    0.12 * campana(lado - 0.27, 0.14) * campana(y - 0.13, 0.1) +
    0.05 * campana(lado - 0.27, 0.17) * campana(y - 0.29, 0.07) +
    0.05 * campana(lado - 0.36, 0.16) * campana(y + 0.1, 0.16) +
    0.07 * campana(x, 0.2) * campana(y + 0.38, 0.045) +
    0.07 * campana(x, 0.17) * campana(y + 0.5, 0.05) -
    0.04 * campana(x, 0.22) * campana(y + 0.44, 0.022) +
    0.05 * campana(x, 0.16) * campana(y + 0.8, 0.1)
  )
}

/** Un punto de la superficie: `a` da la vuelta a la cabeza (0 = enfrente). */
function punto(a: number, y: number): Punto {
  const [s, c] = [Math.sin(a), Math.cos(a)]
  const x = ancho(y) * Math.sign(s) * Math.abs(s) ** 0.9
  const z = c > 0 ? frente(y) * c ** 0.8 + relieve(x, y) * Math.min(1, c * 2) : atras(y) * c
  return [x, y, z]
}

type Punto = [number, number, number]

/** El punto de la cara que está enfrente de `x`, `y`. */
function enCara(x: number, y: number): Punto {
  const s = Math.min(1, Math.abs(x) / ancho(y)) ** (1 / 0.9)
  return punto(Math.sign(x) * Math.asin(s), y)
}

export type Malla = {
  /** Seis números por punto: x, y, z y hacia dónde mira la superficie ahí. */
  puntos: Float32Array
  /** Pares de puntos que une cada línea, por parte. */
  piel: Uint16Array
  /** Ojos, cejas, nariz y boca: se dibujan más fuerte. */
  rasgos: Uint16Array
  /** Van detrás de la cara: lo que ella tape no se ve. */
  orejasYCuello: Uint16Array
  /** Cuadros de la superficie, de cuatro puntos, para tapar lo de atrás. */
  cuadros: Uint16Array
}

const ANILLOS = 30
const VUELTA = 44

/** Pasa una línea suave por esos puntos. */
function suavizar(p: [number, number][]): [number, number][] {
  const sale: [number, number][] = []
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]]
    for (let k = 0; k < 6; k++) {
      const t = k / 6
      const en = (j: 0 | 1) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)
      sale.push([en(0), en(1)])
    }
  }
  return [...sale, p[p.length - 1]]
}

/** Del lado derecho de la imagen; el otro sale en espejo. */
const RASGOS: [number, number][][] = [
  // Ojo: párpado de arriba, pliegue, párpado de abajo.
  [
    [0.135, 0.095],
    [0.19, 0.15],
    [0.27, 0.17],
    [0.35, 0.145],
    [0.41, 0.1],
  ],
  [
    [0.15, 0.15],
    [0.21, 0.195],
    [0.29, 0.205],
    [0.38, 0.17],
  ],
  [
    [0.135, 0.095],
    [0.2, 0.07],
    [0.28, 0.06],
    [0.36, 0.075],
    [0.41, 0.1],
  ],
  // Iris.
  [
    [0.215, 0.15],
    [0.225, 0.095],
    [0.27, 0.07],
    [0.315, 0.095],
    [0.325, 0.15],
  ],
  // Ceja.
  [
    [0.1, 0.265],
    [0.19, 0.305],
    [0.31, 0.32],
    [0.45, 0.255],
  ],
  [
    [0.1, 0.265],
    [0.19, 0.275],
    [0.31, 0.29],
    [0.45, 0.255],
  ],
  // Nariz: un lado, el ala y la base.
  [
    [0.085, 0.2],
    [0.055, 0.08],
    [0.07, -0.05],
    [0.12, -0.13],
    [0.135, -0.185],
    [0.09, -0.215],
  ],
  [
    [0.09, -0.215],
    [0.055, -0.195],
    [0, -0.225],
  ],
  // Labios: el de arriba, la línea de en medio y el de abajo.
  [
    [0, -0.378],
    [0.045, -0.36],
    [0.12, -0.385],
    [0.215, -0.435],
  ],
  [
    [0, -0.432],
    [0.06, -0.425],
    [0.13, -0.432],
    [0.215, -0.435],
  ],
  [
    [0, -0.52],
    [0.08, -0.512],
    [0.15, -0.48],
    [0.215, -0.435],
  ],
]

export function mallaCabeza(): Malla {
  const datos: number[] = []
  const agregar = (p: Punto, n: Punto) => {
    const largo = Math.hypot(...n) || 1
    datos.push(...p, n[0] / largo, n[1] / largo, n[2] / largo)
    return datos.length / 6 - 1
  }
  const enSuperficie = (a: number, y: number) => {
    const p = punto(a, y)
    const [q, r] = [punto(a + 0.02, y), punto(a, Math.max(-0.999, y - 0.02))]
    const u = q.map((k, i) => k - p[i])
    const w = r.map((k, i) => k - p[i])
    const n: Punto = [
      w[1] * u[2] - w[2] * u[1],
      w[2] * u[0] - w[0] * u[2],
      w[0] * u[1] - w[1] * u[0],
    ]
    const signo = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] < 0 ? -1 : 1
    return agregar(p, [n[0] * signo, n[1] * signo, n[2] * signo])
  }

  const piel: number[] = []
  const cuadros: number[] = []
  for (let f = 0; f <= ANILLOS; f++) {
    const y = Math.cos((Math.PI * (f + 0.35)) / (ANILLOS + 0.7))
    for (let v = 0; v < VUELTA; v++) {
      // Más líneas en la cara que en la nuca.
      const t = (v / VUELTA) * 2 - 1
      const i = enSuperficie(Math.PI * (0.62 * t + 0.38 * t ** 3), y)
      const sigue = f * VUELTA + ((v + 1) % VUELTA)
      piel.push(i, sigue)
      if (f === ANILLOS) continue
      // Una diagonal, alternada, para que se vea como malla de triángulos.
      piel.push(i, i + VUELTA)
      if ((f + v) % 2) piel.push(i, sigue + VUELTA)
      else piel.push(sigue, i + VUELTA)
      cuadros.push(i, sigue, sigue + VUELTA, i + VUELTA)
    }
  }

  const unir = (lista: number[], indices: number[]) =>
    indices.forEach((i, k) => k && lista.push(indices[k - 1], i))

  const rasgos: number[] = []
  for (const linea of RASGOS)
    for (const lado of [1, -1])
      unir(
        rasgos,
        suavizar(linea).map(([x, y]) => {
          const [px, py, pz] = enCara(x * lado, y)
          // Un poco por encima de la piel.
          return agregar([px, py, pz + 0.012], [px * 1.9, 0, 0.9])
        }),
      )

  const orejasYCuello: number[] = []
  for (const lado of [1, -1])
    for (const [tamano, sale] of [
      [1, 0.12],
      [0.62, 0.085],
    ])
      unir(
        orejasYCuello,
        Array.from({ length: 15 }, (_, k) => {
          const t = (Math.PI * k) / 14
          const s = Math.sin(t)
          const y = 0.05 + (0.2 + 0.04 * Math.cos(t)) * tamano * Math.cos(t)
          return agregar([lado * (0.655 + sale * s), y, -0.04 - 0.16 * s * tamano], [lado, 0, 0.55])
        }),
      )
  const ANCHO_CUELLO = 28
  const primero = datos.length / 6
  for (let f = 0; f < 6; f++)
    for (let v = 0; v < ANCHO_CUELLO; v++) {
      const a = (v / ANCHO_CUELLO) * Math.PI * 2
      const r = 0.37 + 0.012 * f * f * 0.5
      const i = agregar(
        [r * Math.sin(a), -0.72 - f * 0.085, 0.36 * Math.cos(a) - 0.02 - 0.02 * f],
        [Math.sin(a), 0, Math.cos(a)],
      )
      orejasYCuello.push(i, primero + f * ANCHO_CUELLO + ((v + 1) % ANCHO_CUELLO))
      if (f < 5) orejasYCuello.push(i, i + ANCHO_CUELLO)
    }

  return {
    puntos: new Float32Array(datos),
    piel: new Uint16Array(piel),
    rasgos: new Uint16Array(rasgos),
    orejasYCuello: new Uint16Array(orejasYCuello),
    cuadros: new Uint16Array(cuadros),
  }
}
