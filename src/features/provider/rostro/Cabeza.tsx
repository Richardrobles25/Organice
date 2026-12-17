import { useEffect, useRef, type RefObject } from 'react'
import { CIRCULO, GIRO, type Movimiento } from './guia'
import { mallaCabeza, type Malla } from './modelo-cabeza'

// Bloque B1 · RF-057 · La guía del video, al estilo de Face ID: una cabeza 3D de líneas que hace el
// movimiento para que la persona la copie, y alrededor un círculo de rayitas que se pinta de verde
// conforme voltea de verdad. Se mueve como un espejo, hacia el mismo lado que su imagen. El texto lo
// dice la indicación de arriba, así que aquí todo es dibujo.

export type Gesto = Movimiento | 'frente' | 'muestra'

const RAYAS = 96
const GRUPOS = 8
const VERDE = '70, 224, 136'
const BLANCO = '255, 255, 255'
/** Cuánto voltea la cabeza que enseña (unos 40 grados). */
const VOLTEA = 0.7
/** Lo que tarda en ir, quedarse un momento y regresar (milisegundos). */
const CICLO = 2400

let malla: Malla | undefined

const suave = (t: number) => t * t * (3 - 2 * t)
const ida = (t: number) => (t < 0.35 ? suave(t / 0.35) : t < 0.7 ? 1 : 1 - suave((t - 0.7) / 0.3))

type Estado = { gesto: Gesto; hechos: Movimiento[]; bien: boolean }

export function Cabeza({
  gesto,
  hechos = [],
  bien = false,
  giro,
  className,
}: Partial<Estado> & {
  gesto: Gesto
  /** Hacia dónde voltea la persona en este momento (ver `Cara.giro`). */
  giro?: RefObject<number>
  className?: string
}) {
  const lienzo = useRef<HTMLCanvasElement>(null)
  const estado = useRef<Estado>({ gesto, hechos, bien })
  useEffect(() => {
    estado.current = { gesto, hechos, bien }
  })

  useEffect(() => {
    const c = lienzo.current
    const ctx = c?.getContext('2d')
    if (!c || !ctx) return
    malla ??= mallaCabeza()
    const { puntos, piel, rasgos, orejasYCuello, cuadros } = malla
    const total = puntos.length / 6
    const [px, py, deFrente, luz] = [0, 1, 2, 3].map(() => new Float32Array(total))
    const quieta = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const pintadas = new Float32Array(RAYAS)
    let [gira, verde, sombra, desde, anterior, cuadro] = [0, 0, 0, 0, 0, 0]
    let antes: Gesto | undefined

    function dibujar(ahora: number) {
      cuadro = requestAnimationFrame(dibujar)
      // A 30 cuadros por segundo: el teléfono también está buscando la cara.
      if (ahora - anterior < 30) return
      const paso = Math.min(1, (ahora - anterior) / 1000)
      anterior = ahora
      const e = estado.current
      const deMuestra = e.gesto === 'muestra'
      const ajuste = window.devicePixelRatio > 1 ? 2 : 1
      const [w, h] = [c!.clientWidth * ajuste, c!.clientHeight * ajuste]
      if (!w) return
      if (c!.width !== w || c!.height !== h) [c!.width, c!.height] = [w, h]
      const escala = w / 300
      ctx!.setTransform(escala, 0, 0, escala, 0, 0)
      ctx!.clearRect(0, 0, 300, 400)
      const cy = deMuestra ? h / escala / 2 : CIRCULO.y

      // ---- hacia dónde voltea la cabeza
      if (antes !== e.gesto) [antes, desde] = [e.gesto, ahora]
      const t = (ahora - desde) / CICLO
      const vuelta = Math.floor(t)
      const lado = deMuestra
        ? vuelta % 2
          ? 1
          : -1
        : e.gesto === 'izquierda'
          ? -1
          : e.gesto === 'derecha'
            ? 1
            : 0
      const meta = lado * VOLTEA * (quieta ? 1 : ida(t - vuelta))
      gira += (meta - gira) * (quieta ? 1 : Math.min(1, paso * 14))
      // Al acomodarse casi no tapa la cara; al enseñar el movimiento, sí.
      const oscuro = deMuestra ? 0 : lado ? 0.55 : 0.12
      sombra += (oscuro - sombra) * Math.min(1, paso * 6)
      const inclina = quieta ? 0 : Math.sin(ahora / 1400) * 0.035
      verde += ((e.gesto === 'frente' && !e.bien ? 0 : 1) - verde) * Math.min(1, paso * 8)

      // ---- la cabeza
      const [sg, cg] = [Math.sin(gira), Math.cos(gira)]
      const [si, ci] = [Math.sin(inclina), Math.cos(inclina)]
      const alto = CIRCULO.r * 0.78
      for (let i = 0; i < total; i++) {
        const k = i * 6
        const x = puntos[k] * cg + puntos[k + 2] * sg
        const z0 = puntos[k + 2] * cg - puntos[k] * sg
        const y = puntos[k + 1] * ci - z0 * si
        const z = z0 * ci + puntos[k + 1] * si
        const cerca = 4.6 / (4.6 - z)
        px[i] = CIRCULO.x + x * cerca * alto
        py[i] = cy - y * cerca * alto
        const n0 = puntos[k + 5] * cg - puntos[k + 3] * sg
        deFrente[i] = n0 * ci + puntos[k + 4] * si
        // La luz viene de arriba a la izquierda: da el volumen de la nariz, los ojos y la barba.
        const nx = puntos[k + 3] * cg + puntos[k + 5] * sg
        luz[i] = Math.max(0, deFrente[i] * 0.62 - nx * 0.42 + puntos[k + 4] * 0.5)
      }
      const color = mezclar(verde)
      ctx!.lineCap = 'round'
      ctx!.lineJoin = 'round'
      trazar(orejasYCuello, 0.8, 0.12, 0.5)
      // La cara tapa lo que queda detrás: se borra su silueta y encima va la malla.
      const silueta = new Path2D()
      for (let i = 0; i < cuadros.length; i += 4) {
        const [q, r, s, u] = [cuadros[i], cuadros[i + 1], cuadros[i + 2], cuadros[i + 3]]
        if (deFrente[q] + deFrente[s] < -0.1) continue
        silueta.moveTo(px[q], py[q])
        silueta.lineTo(px[r], py[r])
        silueta.lineTo(px[s], py[s])
        silueta.lineTo(px[u], py[u])
        silueta.closePath()
      }
      ctx!.globalCompositeOperation = 'destination-out'
      ctx!.fill(silueta)
      ctx!.globalCompositeOperation = 'source-over'
      // Un velo oscuro para que las líneas se vean sobre ropa o paredes claras.
      ctx!.fillStyle = `rgba(23, 24, 26, ${sombra.toFixed(2)})`
      ctx!.fill(silueta)
      trazar(piel, 0.6, 0.1, 0.62)
      trazar(rasgos, 1.5, 0.75, 1)

      /** Dibuja las líneas que miran hacia enfrente, por grupos de luz para que sea rápido. */
      function trazar(lineas: Uint16Array, grueso: number, poca: number, mucha: number) {
        const trazos = Array.from({ length: GRUPOS }, () => new Path2D())
        for (let i = 0; i < lineas.length; i += 2) {
          const [p, q] = [lineas[i], lineas[i + 1]]
          if (deFrente[p] + deFrente[q] <= 0.06) continue
          const l = Math.min(0.999, (luz[p] + luz[q]) / 2)
          const trazo = trazos[Math.floor(l * GRUPOS)]
          trazo.moveTo(px[p], py[p])
          trazo.lineTo(px[q], py[q])
        }
        ctx!.lineWidth = grueso
        trazos.forEach((trazo, g) => {
          const fuerza = poca + ((mucha - poca) * g) / (GRUPOS - 1)
          ctx!.strokeStyle = `rgba(${color}, ${fuerza.toFixed(2)})`
          ctx!.stroke(trazo)
        })
      }

      // ---- el círculo de rayitas
      const de = giro?.current ?? 0
      for (let i = 0; i < RAYAS; i++) {
        const a = (i / RAYAS) * Math.PI * 2
        const [s, co] = [Math.sin(a), -Math.cos(a)]
        const mio: Movimiento = s < 0 ? 'izquierda' : 'derecha'
        let llena = 0
        if (deMuestra) {
          // La muestra llena el lado hacia el que va volteando.
          llena = Math.sign(s) === Math.sign(gira) ? avance(Math.abs(gira) / VOLTEA, co) : 0
        } else if (e.hechos.includes(mio)) llena = 1
        else if (e.gesto === mio) llena = avance((de * (mio === 'izquierda' ? 1 : -1)) / GIRO, co)
        pintadas[i] += (llena - pintadas[i]) * Math.min(1, paso * 12)
        const p = pintadas[i]
        const [r0, r1] = [CIRCULO.r + 3, CIRCULO.r + 10 + 5 * p]
        ctx!.beginPath()
        ctx!.moveTo(CIRCULO.x + s * r0, cy + co * r0)
        ctx!.lineTo(CIRCULO.x + s * r1, cy + co * r1)
        ctx!.lineWidth = 2 + 0.8 * p
        ctx!.strokeStyle = `rgba(${mezclar(p)}, ${(0.5 + 0.5 * p).toFixed(2)})`
        ctx!.stroke()
      }
    }
    cuadro = requestAnimationFrame(dibujar)
    return () => cancelAnimationFrame(cuadro)
  }, [giro])

  return <canvas ref={lienzo} className={className} aria-hidden="true" />
}

/** Las rayitas se llenan desde el centro del lado hacia arriba y abajo. `co` = qué tan arriba están. */
function avance(cuanto: number, co: number): number {
  const lejos = Math.asin(Math.min(1, Math.abs(co))) / (Math.PI / 2)
  return Math.max(0, Math.min(1, (cuanto * 1.15 - lejos) * 8))
}

function mezclar(verde: number): string {
  if (verde < 0.02) return BLANCO
  if (verde > 0.98) return VERDE
  const [a, b] = [BLANCO, VERDE].map((c) => c.split(',').map(Number))
  return a.map((x, i) => Math.round(x + (b[i] - x) * verde)).join(', ')
}
