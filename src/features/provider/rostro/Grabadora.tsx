import { useEffect, useRef, useState } from 'react'
import { Button } from '@/shared/components'
import { Cabeza } from './Cabeza'
import { porQueNo } from './camara'
import { cargarCaras, leerCaras } from './caras'
import { avanzar, CIRCULO, GUIA_INICIAL, type Guia, type Movimiento } from './guia'
import s from './Rostro.module.css'

// Bloque B1 · RF-057 · La cámara con el círculo: la cabeza de líneas se pone verde cuando la cara queda en su lugar, graba
// sola mientras se hacen los movimientos y al final enseña el video antes de mandarlo. Si la cara
// sale del cuadro o aparece otra persona, vuelve a empezar.

/** Milisegundos que se graban de más al final, para que el último cuadro quede de frente. */
const COLA = 500
/** Lo que se ve de la guía; lo demás son cuentas internas. */
const SE_VE = ['fase', 'hechos', 'texto', 'bien', 'motivo'] as const

function formatoDeVideo(): string | undefined {
  return ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find(
    (t) => MediaRecorder.isTypeSupported(t),
  )
}

export function Grabadora({
  movimientos,
  alUsar,
}: {
  movimientos: Movimiento[]
  /** Sube el video; si falla, lanza un error con el mensaje para la persona. */
  alUsar: (video: Blob) => Promise<void>
}) {
  const video = useRef<HTMLVideoElement>(null)
  // Cambia muchas veces por segundo: se lee directo al dibujar, sin volver a pintar la página.
  const giro = useRef(0)
  const [intento, setIntento] = useState(0)
  const [guia, setGuia] = useState<Guia>(GUIA_INICIAL)
  const [lista, setLista] = useState(false)
  const [falla, setFalla] = useState<string>()
  const [grabado, setGrabado] = useState<{ blob: Blob; url: string }>()
  const [subiendo, setSubiendo] = useState(false)

  useEffect(() => {
    let vigente = true
    let camara: MediaStream | undefined
    let grabador: MediaRecorder | undefined
    let espera: ReturnType<typeof setTimeout> | undefined

    function grabar() {
      const mimeType = formatoDeVideo()
      const partes: Blob[] = []
      const nuevo = new MediaRecorder(camara!, { mimeType, videoBitsPerSecond: 1_000_000 })
      nuevo.ondataavailable = (e) => e.data.size && partes.push(e.data)
      nuevo.onstop = () => {
        // Solo cuenta si terminó bien: al volver a empezar se suelta y se graba otro.
        if (!vigente || grabador !== nuevo) return
        const blob = new Blob(partes, { type: nuevo.mimeType || mimeType })
        camara?.getTracks().forEach((t) => t.stop())
        setGrabado({ blob, url: URL.createObjectURL(blob) })
      }
      nuevo.start()
      return nuevo
    }

    async function seguir() {
      // Los dos al mismo tiempo: la cámara se ve mientras termina de prepararse el detector.
      const cargando = cargarCaras()
      cargando.catch(() => {})
      camara = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24, max: 30 },
        },
      })
      const v = video.current
      if (!vigente || !v) return camara.getTracks().forEach((t) => t.stop())
      v.srcObject = camara
      await v.play()
      const api = await cargando
      if (!vigente) return
      setLista(true)

      let g = GUIA_INICIAL
      while (vigente) {
        const empieza = performance.now()
        const caras = await leerCaras(api, v)
        if (!vigente) return
        giro.current = caras.length === 1 ? caras[0].giro : giro.current
        const antes = g
        g = avanzar(g, caras, movimientos, performance.now())
        if (antes.fase === 'acomodar' && g.fase === 'mover') grabador = grabar()
        if (antes.fase !== 'acomodar' && g.fase === 'acomodar') {
          const viejo = grabador
          grabador = undefined
          viejo?.stop()
        }
        // Solo se vuelve a dibujar la pantalla si cambió algo que se ve.
        if (SE_VE.some((k) => antes[k] !== g[k])) setGuia(g)
        if (g.fase === 'fin') {
          espera = setTimeout(() => grabador?.stop(), COLA)
          return
        }
        // Descansa tanto como trabajó, para que la imagen no se trabe en un teléfono lento.
        const pausa = Math.min(200, Math.max(40, performance.now() - empieza))
        await new Promise((r) => (espera = setTimeout(r, pausa)))
      }
    }

    seguir().catch((e) => vigente && setFalla(porQueNo(e)))
    return () => {
      vigente = false
      clearTimeout(espera)
      if (grabador?.state === 'recording') grabador.stop()
      camara?.getTracks().forEach((t) => t.stop())
    }
  }, [movimientos, intento])

  useEffect(() => () => void (grabado && URL.revokeObjectURL(grabado.url)), [grabado])

  function repetir() {
    setFalla(undefined)
    setGrabado(undefined)
    setGuia(GUIA_INICIAL)
    setLista(false)
    setIntento((n) => n + 1)
  }

  async function usar() {
    if (!grabado) return
    setSubiendo(true)
    setFalla(undefined)
    try {
      await alUsar(grabado.blob)
    } catch (e) {
      setFalla(`${(e as Error).message}.`)
      setSubiendo(false)
    }
  }

  if (grabado)
    return (
      <div className={s.grabadora}>
        <div className={s.camara}>
          <video src={grabado.url} className={s.imagen} autoPlay muted loop playsInline />
        </div>
        <h2 className={s.indicacion}>¿Se ve bien tu cara?</h2>
        {falla && (
          <p role="alert" className={s.falla}>
            {falla}
          </p>
        )}
        <div className={s.botones}>
          <Button fullWidth loading={subiendo} onClick={() => void usar()}>
            Usar este video
          </Button>
          <Button variant="secondary" fullWidth disabled={subiendo} onClick={repetir}>
            Grabar otra vez
          </Button>
        </div>
      </div>
    )

  if (falla)
    return (
      <div className={s.grabadora}>
        <p role="alert" className={s.falla}>
          {falla}
        </p>
        <Button onClick={repetir}>Intentar de nuevo</Button>
      </div>
    )

  return (
    <div className={s.grabadora}>
      <p role="status" className={s.indicacion}>
        {lista ? guia.texto : 'Preparando tu cámara…'}
      </p>
      <div className={s.camara}>
        <video ref={video} className={s.imagen} data-espejo muted playsInline />
        <svg viewBox="0 0 300 400" aria-hidden="true">
          <path
            className={s.velo}
            fillRule="evenodd"
            d={`M0 0h300v400H0zM${CIRCULO.x - CIRCULO.r} ${CIRCULO.y}a${CIRCULO.r} ${CIRCULO.r} 0 1 0 ${2 * CIRCULO.r} 0a${CIRCULO.r} ${CIRCULO.r} 0 1 0-${2 * CIRCULO.r} 0z`}
          />
        </svg>
        {lista && (
          <Cabeza
            className={s.guia}
            gesto={guia.fase === 'mover' ? movimientos[guia.hechos] : 'frente'}
            hechos={movimientos.slice(0, guia.hechos)}
            bien={guia.bien}
            giro={giro}
          />
        )}
      </div>
      <p className={s.avance}>
        {guia.motivo && guia.fase === 'acomodar'
          ? guia.motivo
          : `${guia.hechos} de ${movimientos.length} movimientos`}
      </p>
    </div>
  )
}
