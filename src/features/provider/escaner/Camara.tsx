import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/shared/components'
import { porQueNo } from '../rostro/camara'
import { acercamiento, agrandar, enVideo, recuadro, type Marco } from './marcos'
import {
  aGris,
  CONSEJO,
  LIMITES,
  movimiento,
  orillas,
  problemas,
  type Gris,
  type Problema,
  type Rect,
} from './revisar'
import s from './Escaner.module.css'

// Bloque B1 · RF-056 y RF-062 · La cámara con el recuadro: se pone verde cuando el documento queda
// en su lugar, nítido y con luz, y entonces toma la foto sola. Siempre se puede tomar a mano.

/** Lo que se espera quieto y en verde antes de tomar la foto. */
const QUIETO = 700
/** Si en este tiempo no se pone verde, se explica qué hacer. */
const PACIENCIA = 9000
const TODO: Rect = { x: 0, y: 0, w: 1, h: 1 }
/** Lo que se mira alrededor del recuadro para encontrar las orillas. */
const ALREDEDOR = 0.08

type Lectura = { texto: string; verde: boolean }

/** Dibuja una parte del video a ese ancho y la regresa en grises. */
function pintar(lienzo: HTMLCanvasElement, v: CanvasImageSource, r: Rect, ancho: number): Gris {
  lienzo.width = ancho
  lienzo.height = Math.round((ancho * r.h) / r.w)
  const ctx = lienzo.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(v, r.x, r.y, r.w, r.h, 0, 0, lienzo.width, lienzo.height)
  return aGris(ctx.getImageData(0, 0, lienzo.width, lienzo.height))
}

/** Copia una parte de la imagen a su tamaño real, con el lado mayor limitado. */
function recortar(de: CanvasImageSource, r: Rect): HTMLCanvasElement {
  const escala = Math.min(1, 2000 / Math.max(r.w, r.h))
  const c = document.createElement('canvas')
  c.width = Math.round(r.w * escala)
  c.height = Math.round(r.h * escala)
  c.getContext('2d')!.drawImage(de, r.x, r.y, r.w, r.h, 0, 0, c.width, c.height)
  return c
}

export type Foto = { lienzo: HTMLCanvasElement; problemas: Problema[] }

export function Camara({
  marco,
  indicacion,
  alTomar,
  children,
}: {
  marco: Marco
  /** Qué poner en el recuadro ("Pon el frente de tu INE en el recuadro"). */
  indicacion: string
  alTomar: (foto: Foto) => void
  /** Acciones extra debajo de la cámara. */
  children?: ReactNode
}) {
  const video = useRef<HTMLVideoElement>(null)
  const tomar = useRef<() => void>(null)
  const avisar = useRef(alTomar)
  const entrada = useRef<HTMLInputElement>(null)
  const [intento, setIntento] = useState(0)
  const [lista, setLista] = useState(false)
  const [falla, setFalla] = useState<string>()
  const [zoom, setZoom] = useState(1)
  const [espejo, setEspejo] = useState(false)
  const [lectura, setLectura] = useState<Lectura>({ texto: indicacion, verde: false })
  const [tarda, setTarda] = useState(false)
  const caja = recuadro(marco)

  useEffect(() => {
    avisar.current = alTomar
  })

  useEffect(() => {
    let vigente = true
    let camara: MediaStream | undefined
    let espera: ReturnType<typeof setTimeout> | undefined
    const r = recuadro(marco)

    async function seguir() {
      camara = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } },
      })
      const v = video.current
      if (!vigente || !v) return camara.getTracks().forEach((t) => t.stop())
      const pista = camara.getVideoTracks()[0]
      const trasera = pista.getSettings?.().facingMode === 'environment'
      setEspejo(!trasera && !window.matchMedia?.('(pointer: coarse)').matches)
      v.srcObject = camara
      await v.play()
      // Donde se puede, que enfoque todo el tiempo; si no, se queda como esté.
      await pista
        .applyConstraints?.({
          advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
        })
        .catch(() => {})
      if (!vigente) return
      setLista(true)

      const chico = document.createElement('canvas')
      const fino = document.createElement('canvas')
      const mini = document.createElement('canvas')
      const inicio = performance.now()
      let anterior: Gris | undefined
      let verdeDesde: number | undefined

      const foto = () => {
        if (!vigente) return
        vigente = false
        const z = acercamiento(marco, v.videoWidth, v.videoHeight, trasera)
        const dentro = enVideo(marco, z, v.videoWidth, v.videoHeight, r)
        const lienzo = recortar(
          v,
          enVideo(marco, z, v.videoWidth, v.videoHeight, agrandar(r, 0.03)),
        )
        const malas = problemas(
          pintar(fino, v, dentro, Math.min(1000, Math.round(dentro.w))),
          marco.tarjeta,
        )
        camara?.getTracks().forEach((t) => t.stop())
        avisar.current({ lienzo, problemas: malas })
      }
      tomar.current = foto

      while (vigente) {
        const [ancho, alto] = [v.videoWidth, v.videoHeight]
        const z = acercamiento(marco, ancho, alto, trasera)
        setZoom(z)
        const alrededor = enVideo(marco, z, ancho, alto, agrandar(r, ALREDEDOR))
        const dentro = enVideo(marco, z, ancho, alto, r)
        const cerca = pintar(chico, v, alrededor, 480)
        const enMarco = {
          x: (dentro.x - alrededor.x) / alrededor.w,
          y: (dentro.y - alrededor.y) / alrededor.h,
          w: dentro.w / alrededor.w,
          h: dentro.h / alrededor.h,
        }
        const ahora = pintar(mini, v, dentro, 48)
        const quieta = !!anterior && movimiento(ahora, anterior) < LIMITES.quieta
        anterior = ahora

        let nueva: Lectura = { texto: indicacion, verde: false }
        if (orillas(cerca, enMarco) >= (marco.tarjeta ? 3 : 2)) {
          const [mala] = problemas(
            pintar(fino, v, dentro, Math.min(1000, Math.round(dentro.w))),
            marco.tarjeta,
          )
          nueva = mala
            ? { texto: CONSEJO[mala], verde: false }
            : { texto: 'Así, no lo muevas', verde: true }
        }
        const t = performance.now()
        // Un temblor no quita el verde, pero la foto espera a que esté quieto.
        if (!nueva.verde) verdeDesde = undefined
        else if (!quieta || verdeDesde === undefined) verdeDesde = t
        setLectura((antes) =>
          antes.texto === nueva.texto && antes.verde === nueva.verde ? antes : nueva,
        )
        if (verdeDesde !== undefined && t - verdeDesde > QUIETO) return foto()
        setTarda(!nueva.verde && t - inicio > PACIENCIA)
        await new Promise((listo) => (espera = setTimeout(listo, 130)))
      }
    }

    seguir().catch((e) => vigente && setFalla(porQueNo(e)))
    return () => {
      vigente = false
      clearTimeout(espera)
      tomar.current = null
      camara?.getTracks().forEach((t) => t.stop())
    }
  }, [marco, indicacion, intento])

  /** La cámara propia del teléfono, o una foto que ya tenía. Se revisa igual. */
  async function elegida(archivo: File | undefined) {
    if (!archivo) return
    try {
      const imagen = await createImageBitmap(archivo)
      const lienzo = recortar(imagen, { x: 0, y: 0, w: imagen.width, h: imagen.height })
      imagen.close()
      const g = pintar(
        document.createElement('canvas'),
        lienzo,
        enVideo(
          { ...marco, vista: lienzo.width / lienzo.height },
          1,
          lienzo.width,
          lienzo.height,
          TODO,
        ),
        Math.min(1000, lienzo.width),
      )
      alTomar({ lienzo, problemas: problemas(g, marco.tarjeta) })
    } catch {
      setFalla('No pudimos leer esa foto. Elige otra en JPG o PNG.')
    }
  }

  if (falla)
    return (
      <div className={s.escaner}>
        <p role="alert" className={s.falla}>
          {falla}
        </p>
        <div className={s.botones}>
          <Button
            fullWidth
            onClick={() => {
              setFalla(undefined)
              setLista(false)
              setIntento((n) => n + 1)
            }}
          >
            Intentar de nuevo
          </Button>
          <Button variant="secondary" fullWidth onClick={() => entrada.current?.click()}>
            Tomar o elegir una foto
          </Button>
        </div>
        <input
          ref={entrada}
          className="solo-lectores"
          type="file"
          accept="image/*"
          capture="environment"
          tabIndex={-1}
          aria-label="Foto del documento"
          onChange={(e) => void elegida(e.target.files?.[0])}
        />
      </div>
    )

  const [W, H] = [400, 400 / marco.vista]
  const [x, y, w, h] = [caja.x * W, caja.y * H, caja.w * W, caja.h * H]
  const radio = marco.tarjeta ? 14 : 4
  return (
    <div className={s.escaner}>
      <p role="status" className={s.indicacion}>
        {lista ? lectura.texto : 'Preparando tu cámara…'}
      </p>
      <div
        className={s.camara}
        style={{ aspectRatio: marco.vista, '--vista': marco.vista } as React.CSSProperties}
        data-bien={lectura.verde || undefined}
      >
        <video
          ref={video}
          className={s.imagen}
          style={{ transform: `scale(${espejo ? -zoom : zoom}, ${zoom})` }}
          muted
          playsInline
        />
        <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
          <path
            className={s.velo}
            fillRule="evenodd"
            d={`M0 0h${W}v${H}H0zM${x + radio} ${y}h${w - 2 * radio}a${radio} ${radio} 0 0 1 ${radio} ${radio}v${h - 2 * radio}a${radio} ${radio} 0 0 1 ${-radio} ${radio}h${2 * radio - w}a${radio} ${radio} 0 0 1 ${-radio} ${-radio}v${2 * radio - h}a${radio} ${radio} 0 0 1 ${radio} ${-radio}z`}
          />
          <rect className={s.marco} x={x} y={y} width={w} height={h} rx={radio} />
        </svg>
      </div>
      <p className={s.ayuda}>
        {tarda
          ? '¿No se pone verde? Ponlo sobre un fondo de otro color, o toma la foto tú.'
          : 'La foto se toma sola cuando el recuadro se pone verde.'}
      </p>
      <div className={s.botones}>
        <Button variant="secondary" fullWidth disabled={!lista} onClick={() => tomar.current?.()}>
          Tomar foto
        </Button>
        {children}
      </div>
    </div>
  )
}
