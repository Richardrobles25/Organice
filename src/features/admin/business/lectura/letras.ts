// Bloque B1 · RF-085 · Las cuentas del lector de texto: dónde está cada renglón y qué letras son.

/** Un renglón de texto: centro, medidas e inclinación (radianes). */
export type Caja = { x: number; y: number; ancho: number; alto: number; angulo: number }
export type Renglon = { texto: string; confianza: number; caja: Caja }

/** Junta los puntos donde el modelo ve texto en cajas inclinadas como el renglón, de arriba a abajo. */
export function cajasDe(mapa: Float32Array, w: number, h: number): Caja[] {
  const visto = new Uint8Array(w * h)
  const cajas: Caja[] = []
  for (let i = 0; i < mapa.length; i++) {
    if (visto[i] || mapa[i] < 0.3) continue
    const grupo = [i]
    visto[i] = 1
    let [sx, sy, mejor] = [0, 0, 0]
    for (let k = 0; k < grupo.length; k++) {
      const p = grupo[k]
      const x = p % w
      sx += x
      sy += (p - x) / w
      mejor = Math.max(mejor, mapa[p])
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w])
        if (q >= 0 && q < mapa.length && !visto[q] && mapa[q] >= 0.3) {
          visto[q] = 1
          grupo.push(q)
        }
    }
    if (grupo.length < 30 || mejor < 0.6) continue
    const [cx, cy] = [sx / grupo.length, sy / grupo.length]
    let [xx, yy, xy] = [0, 0, 0]
    for (const p of grupo) {
      const [dx, dy] = [(p % w) - cx, Math.floor(p / w) - cy]
      xx += dx * dx
      yy += dy * dy
      xy += dx * dy
    }
    // En un texto muy corto la inclinación no se distingue: se toma derecho.
    const angulo = xx > yy * 4 ? Math.atan2(2 * xy, xx - yy) / 2 : 0
    const [c, s] = [Math.cos(angulo), Math.sin(angulo)]
    let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const p of grupo) {
      const [dx, dy] = [(p % w) - cx, Math.floor(p / w) - cy]
      const [u, v] = [dx * c + dy * s, dy * c - dx * s]
      u0 = Math.min(u0, u)
      u1 = Math.max(u1, u)
      v0 = Math.min(v0, v)
      v1 = Math.max(v1, v)
    }
    const alto = v1 - v0 + 1
    const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2]
    cajas.push({
      x: cx + u * c - v * s,
      y: cy + u * s + v * c,
      // El modelo marca solo el centro de las letras: se agranda para tomarlas completas.
      ancho: u1 - u0 + 1 + alto * 0.9,
      alto: alto * 1.9,
      angulo,
    })
  }
  return cajas.sort((a, b) => a.y - b.y)
}

/**
 * Lo que dice un renglón. El modelo da, en cada paso, qué tan probable es cada letra; la primera es
 * "nada", las repetidas seguidas son la misma y después de la última va el espacio.
 */
export function descifrar(datos: Float32Array, pasos: number, opciones: number, letras: string[]) {
  let [texto, suma, cuantas, antes] = ['', 0, 0, 0]
  for (let t = 0; t < pasos; t++) {
    let mejor = 0
    for (let k = 1; k < opciones; k++)
      if (datos[t * opciones + k] > datos[t * opciones + mejor]) mejor = k
    if (mejor && mejor !== antes) {
      texto += letras[mejor - 1] ?? ' '
      suma += datos[t * opciones + mejor]
      cuantas++
    }
    antes = mejor
  }
  return { texto: texto.trim(), confianza: cuantas ? suma / cuantas : 0 }
}
