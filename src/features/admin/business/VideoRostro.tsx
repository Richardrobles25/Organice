import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { MOVIMIENTOS, type Movimiento } from '@/features/provider/rostro/guia'
import { Button } from '@/shared/components'
import type { Comparacion } from './comparar-rostro'
import { traerComparacion, traerVideo } from './preparar-video'
import sat from './ConstanciaSat.module.css'
import s from './VideoRostro.module.css'

// Bloque B1 · RF-085 · El video del rostro y su comparación con la identificación. La comparación
// corre en esta computadora y no se guarda; quien revisa ve las dos caras juntas y decide.

/** El video a la vista. Se repite solo, sin sonido, como se vio al grabarlo. */
export function VistaVideo({ ruta }: { ruta: string }) {
  const { client } = useAuth()
  const [url, setUrl] = useState<string>()
  const [falla, setFalla] = useState(false)

  useEffect(() => {
    let vigente = true
    let creada: string | undefined
    traerVideo(client, ruta).then(
      (video) => {
        if (!vigente) return
        creada = URL.createObjectURL(video)
        setUrl(creada)
      },
      () => vigente && setFalla(true),
    )
    return () => {
      vigente = false
      if (creada) URL.revokeObjectURL(creada)
    }
  }, [client, ruta])

  if (falla)
    return (
      <p className={s.mensaje}>
        El video ya no está. Se borra al aprobar el negocio y cuando el proveedor graba otro.
      </p>
    )
  return url ? (
    <video
      className={s.video}
      src={url}
      controls
      autoPlay
      loop
      playsInline
      muted
      aria-label="Video del rostro"
    />
  ) : (
    <p className={s.mensaje} aria-busy="true">
      Abriendo…
    </p>
  )
}

type Resultado = Exclude<Comparacion, { falta: 'identificacion' | 'video' }>
type Estado =
  | { paso: 'comparando' }
  | { paso: 'mensaje'; texto: string; otraVez?: boolean }
  | { paso: 'listo'; movimientos: Movimiento[]; r: Resultado }

const TITULO = {
  si: 'Parece la misma persona',
  duda: 'No es claro, compáralas tú',
  no: 'No se parecen',
}

export function CompararRostro({
  documento,
  ruta,
  identificacion,
}: {
  documento: string
  ruta: string
  /** Archivo de la identificación, si ya la subió. */
  identificacion?: string
}) {
  const { client } = useAuth()
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState<Estado>({ paso: 'comparando' })

  useEffect(() => {
    let vigente = true
    const poner = (e: Estado) => vigente && setEstado(e)
    traerComparacion(client, documento, ruta, identificacion).then(
      (c) => {
        if (c.falta === 'video')
          return poner({
            paso: 'mensaje',
            texto: 'El video ya se borró, como se le prometió al proveedor.',
          })
        if (c.falta === 'identificacion')
          return poner({ paso: 'mensaje', texto: 'Falta la identificación para compararla.' })
        const { r, movimientos } = c
        if (r.falta)
          return poner({
            paso: 'mensaje',
            texto:
              r.falta === 'identificacion'
                ? 'No encontramos una cara en la identificación. Compárala tú con el video; si está borrosa, márcala por corregir.'
                : 'No encontramos una cara clara en el video. Márcalo por corregir.',
          })
        poner({ paso: 'listo', movimientos, r })
      },
      () => poner({ paso: 'mensaje', texto: 'No pudimos hacer la comparación.', otraVez: true }),
    )
    return () => {
      vigente = false
    }
  }, [client, documento, ruta, identificacion, intento])

  if (estado.paso === 'comparando')
    return (
      <p className={sat.espera} aria-busy="true">
        Comparando las caras. Puede tardar unos segundos…
      </p>
    )
  if (estado.paso === 'mensaje')
    return (
      <div className={sat.sat}>
        <p role="status">{estado.texto}</p>
        {estado.otraVez && (
          <Button
            variant="secondary"
            onClick={() => {
              setEstado({ paso: 'comparando' })
              setIntento((n) => n + 1)
            }}
          >
            Intentar de nuevo
          </Button>
        )}
      </div>
    )

  const { r, movimientos } = estado
  return (
    <div className={sat.sat}>
      <section className={sat.tarjeta} aria-label="Comparación de las caras">
        <header data-mal={r.parecido !== 'si' || undefined}>
          <span>Identificación y video</span>
          <strong role="status">{TITULO[r.parecido]}</strong>
        </header>
        <div className={s.caras}>
          <figure>
            <img src={r.fotos.identificacion} alt="Cara de la identificación" />
            <figcaption>Identificación</figcaption>
          </figure>
          <figure>
            <img src={r.fotos.video} alt="Cara del video" />
            <figcaption>Video</figcaption>
          </figure>
        </div>
        <dl>
          <div className={s.movimientos}>
            <dt>Movimientos que se le pidieron</dt>
            {movimientos.map((m, i) => (
              <dd key={i} data-mal={!r.movimientos[i] || undefined}>
                <span>{MOVIMIENTOS[m].nombre}</span>
                <span>{r.movimientos[i] ? 'Lo hizo' : 'No se ve'}</span>
              </dd>
            ))}
          </div>
          <div className={s.movimientos}>
            <dt>Durante todo el video</dt>
            <dd data-mal={!r.mismaPersona || undefined}>
              <span>{r.mismaPersona ? 'Es la misma cara' : 'La cara parece cambiar'}</span>
            </dd>
          </div>
        </dl>
      </section>
      <p className={sat.espera}>
        Es una ayuda y se puede equivocar, sobre todo con fotos viejas o borrosas. Mira el video y
        decide tú.
      </p>
    </div>
  )
}
