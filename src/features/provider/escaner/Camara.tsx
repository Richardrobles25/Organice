import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/shared/components'
import { porQueNo } from '../rostro/camara'
import { acercamiento, agrandar, enVideo, recuadro, type Marco } from './marcos'
import {
  aGris,
  lleno,
  LIMITES,
  movimiento,
  orillas,
  problemas,
  type Gris,
  type Problema,
  type Rect,
} from './revisar'
import { disparo, DISPARO_INICIAL } from './disparo'
import { prepararLector, reconocer, type Busca } from './reconocer'
import s from './Escaner.module.css'

// Bloque B1 · RF-056 y RF-062 · La cámara con el recuadro: cuando algo queda en su lugar, nítido,
// quieto y con luz, se lee ese cuadro. Solo si se reconoce el documento se pone verde y se queda con
// esa misma foto. Siempre se puede tomar a mano.

/** Si en este tiempo no se toma, se explica qué hacer. */
const PACIENCIA = 12000
/** El verde se alcanza a ver antes de pasar a la foto. */
const VERDE = 350
/** Lecturas seguidas que no reconocieron el documento antes de decirlo. */
const SIN_RECONOCER = 2
const TODO: Rect = { x: 0, y: 0, w: 1, h: 1 }
/** Lo que se mira alrededor del recuadro para encontrar las orillas. */
const ALREDEDOR = 0.11
/**
 * Puntos de ancho para medir si está borrosa. El video de un teléfono nunca es tan nítido como una
 * foto: se mide en chico, donde "nítida" quiere decir que ya se lee (la hoja trae letra más chica).
 */
const anchoFino = (m: Marco) => (m.tarjeta ? 480 : 700)

const NO_SE_LEE: Record<Busca, string> = {
  'ine-frente': 'No alcanzamos a leer el frente de tu INE. Ponla derecha y que llene el recuadro.',
  'ine-vuelta': 'No alcanzamos a leer la vuelta de tu INE. Ponla derecha y que llene el recuadro.',
  pasaporte: 'No alcanzamos a leer tu pasaporte. Ponlo derecho y que llene el recuadro.',
  hoja: 'No alcanzamos a leer la hoja. Ponla derecha y que llene el recuadro.',
}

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
  busca,
  indicacion,
  alTomar,
  children,
}: {
  marco: Marco
  /** Qué documento se tiene que reconocer para tomar la foto sola. */
  busca: Busca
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
  // Sin el lector (por ejemplo, con mala señal) la foto no se toma sola.
  const [sinLector, setSinLector] = useState(false)
  const caja = recuadro(marco)

  useEffect(() => {
    avisar.current = alTomar
  })

  useEffect(() => {
    let vigente = true
    let camara: MediaStream | undefined
    let espera: ReturnType<typeof setTimeout> | undefined
    const r = recuadro(marco)
    let lector: 'bajando' | 'listo' | 'falla' = 'bajando'
    prepararLector().then(
      () => (lector = 'listo'),
      () => {
        lector = 'falla'
        if (vigente) setSinLector(true)
      },
    )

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

      const [chico, fino, mini] = [0, 1, 2].map(() => document.createElement('canvas'))
      const inicio = performance.now()
      let anterior: Gris | undefined
      let estado = DISPARO_INICIAL
      let leyendo = false
      let fallidas = 0
      let reconocida: Foto | undefined

      /** Guarda este cuadro completo, a buen tamaño. */
      const copiar = (z: number): HTMLCanvasElement =>
        recortar(v, enVideo(marco, z, v.videoWidth, v.videoHeight, agrandar(r, 0.03)))
      const medir = (z: number) =>
        pintar(fino, v, enVideo(marco, z, v.videoWidth, v.videoHeight, r), anchoFino(marco))
      const entregar = (foto: Foto) => {
        if (!vigente) return
        vigente = false
        camara?.getTracks().forEach((t) => t.stop())
        avisar.current(foto)
      }
      tomar.current = () => {
        const z = acercamiento(marco, v.videoWidth, v.videoHeight, trasera)
        entregar({ lienzo: copiar(z), problemas: problemas(medir(z), marco.tarjeta) })
      }

      while (vigente) {
        const empieza = performance.now()
        const [ancho, alto] = [v.videoWidth, v.videoHeight]
        const z = acercamiento(marco, ancho, alto, trasera)
        setZoom(z)
        const alrededor = enVideo(marco, z, ancho, alto, agrandar(r, ALREDEDOR))
        const dentro = enVideo(marco, z, ancho, alto, r)
        const cerca = pintar(chico, v, alrededor, 400)
        const enMarco = {
          x: (dentro.x - alrededor.x) / alrededor.w,
          y: (dentro.y - alrededor.y) / alrededor.h,
          w: dentro.w / alrededor.w,
          h: dentro.h / alrededor.h,
        }
        // La miniatura sale de la imagen chica, no del video completo: es más rápido.
        const ahora = pintar(mini, chico, { x: 0, y: 0, w: chico.width, h: chico.height }, 48)
        const quieta = !!anterior && movimiento(ahora, anterior) < LIMITES.quieta
        anterior = ahora

        const cuantas = orillas(cerca, enMarco)
        const estaLleno = lleno(cerca, enMarco)
        const g = cuantas >= 2 || estaLleno ? medir(z) : undefined
        const malas = g ? problemas(g, marco.tarjeta) : []
        estado = disparo(
          estado,
          { orillas: cuantas, lleno: estaLleno, problemas: malas, quieta },
          performance.now(),
        )
        if (estado.lugarHasta === undefined) fallidas = 0
        if (estado.leer && !leyendo && lector === 'listo') {
          // Se lee la misma foto que se va a guardar, no un cuadro parecido.
          const foto = { lienzo: copiar(z), problemas: malas }
          leyendo = true
          reconocer(busca, foto.lienzo)
            .then((si) => {
              if (si) reconocida = foto
              else fallidas++
            })
            .catch(() => fallidas++)
            .finally(() => (leyendo = false))
        }
        if (reconocida) {
          setLectura({ texto: 'Listo', verde: true })
          const foto = reconocida
          await new Promise((listo) => (espera = setTimeout(listo, VERDE)))
          return entregar(foto)
        }

        const texto =
          estado.texto ??
          (fallidas >= SIN_RECONOCER
            ? NO_SE_LEE[busca]
            : leyendo || (estado.leer && lector === 'bajando')
              ? 'Revisando, no lo muevas'
              : indicacion)
        setLectura((antes) => (antes.texto === texto ? antes : { texto, verde: false }))
        setTarda(performance.now() - inicio > PACIENCIA)
        // Descansa tanto como trabajó: en un teléfono lento la imagen no se traba.
        const espero = Math.max(60, performance.now() - empieza)
        await new Promise((listo) => (espera = setTimeout(listo, espero)))
      }
    }

    seguir().catch((e) => vigente && setFalla(porQueNo(e)))
    return () => {
      vigente = false
      clearTimeout(espera)
      tomar.current = null
      camara?.getTracks().forEach((t) => t.stop())
    }
  }, [marco, busca, indicacion, intento])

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
        anchoFino(marco),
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
        {sinLector
          ? 'Ahora no se puede tomar sola. Cuando se vea clara, usa el botón.'
          : tarda
            ? '¿No se toma sola? Busca más luz, ponlo sobre un fondo de otro color o usa el botón.'
            : 'Se toma sola cuando se lee con claridad.'}
      </p>
      <div className={s.botones}>
        <Button variant="secondary" fullWidth disabled={!lista} onClick={() => tomar.current?.()}>
          Tomarla yo
        </Button>
        {children}
      </div>
    </div>
  )
}
