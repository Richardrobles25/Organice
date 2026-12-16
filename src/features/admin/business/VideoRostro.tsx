import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { MOVIMIENTOS, type Movimiento } from '@/features/provider/rostro/guia'
import { Button } from '@/shared/components'
import { leerVideoRostro } from './api'
import { compararRostro, type Comparacion } from './comparar-rostro'
import sat from './ConstanciaSat.module.css'
import s from './VideoRostro.module.css'

// Bloque B1 · RF-085 · El video del rostro y su comparación con la identificación. La comparación
// corre en esta computadora y no se guarda; quien revisa ve las dos caras juntas y decide.

/** Sin dejar copia en el navegador: cuando el video se borra, deja de verse también aquí. */
const bajarVideo = (client: SupabaseClient, ruta: string) =>
  client.storage.from('identidad').download(ruta, {}, { cache: 'no-store' })

/** El video a la vista. Se baja con la sesión del equipo, sin crear un enlace que se pueda compartir. */
export function VistaVideo({ ruta }: { ruta: string }) {
  const { client } = useAuth()
  const [url, setUrl] = useState<string>()
  const [falla, setFalla] = useState(false)

  useEffect(() => {
    let vigente = true
    let creada: string | undefined
    bajarVideo(client, ruta)
      .then(({ data, error }) => {
        if (!vigente) return
        const tipo = data?.type.split(';')[0] ?? ''
        // Lo sube gente de fuera: solo se abre si de verdad es uno de estos videos.
        if (error || !data || !['video/mp4', 'video/webm'].includes(tipo)) return setFalla(true)
        creada = URL.createObjectURL(new Blob([data], { type: tipo }))
        setUrl(creada)
      })
      .catch(() => vigente && setFalla(true))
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
    <video className={s.video} src={url} controls playsInline muted aria-label="Video del rostro" />
  ) : (
    <p className={s.mensaje} aria-busy="true">
      Abriendo…
    </p>
  )
}

/**
 * La última comparación, para no repetirla al ir a otro documento y regresar: es pesada y dos a la
 * vez traban la pantalla. Vive solo en la memoria de esta página.
 */
let ultima: { clave: string; r: Promise<Comparacion> } | undefined

function compararUnaVez(clave: string, comparar: () => Promise<Comparacion>) {
  if (ultima?.clave === clave) return ultima.r
  const esta = { clave, r: comparar() }
  ultima = esta
  esta.r.catch(() => {
    if (ultima === esta) ultima = undefined
  })
  return esta.r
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
    async function comparar() {
      const video = await leerVideoRostro(client, documento)
      if (video.borrado)
        return poner({
          paso: 'mensaje',
          texto: 'El video ya se borró, como se le prometió al proveedor.',
        })
      if (!identificacion)
        return poner({ paso: 'mensaje', texto: 'Falta la identificación para compararla.' })
      if (!vigente) return
      const r = await compararUnaVez(`${ruta} ${identificacion}`, async () => {
        const [v, i] = await Promise.all([
          bajarVideo(client, ruta),
          client.storage.from('privado').download(identificacion),
        ])
        if (!v.data || !i.data) throw new Error('sin archivo')
        return compararRostro(i.data, v.data, video.movimientos)
      })
      if (r.falta)
        return poner({
          paso: 'mensaje',
          texto:
            r.falta === 'identificacion'
              ? 'No encontramos una cara en la identificación. Compárala tú con el video; si está borrosa, márcala por corregir.'
              : 'No encontramos una cara clara en el video. Márcalo por corregir.',
        })
      poner({ paso: 'listo', movimientos: video.movimientos, r })
    }
    comparar().catch(() =>
      poner({ paso: 'mensaje', texto: 'No pudimos hacer la comparación.', otraVez: true }),
    )
    return () => {
      vigente = false
    }
  }, [client, documento, ruta, identificacion, intento])

  if (estado.paso === 'comparando')
    return (
      <p className={sat.espera} aria-busy="true">
        Comparando las caras. Puede tardar un minuto…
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
  const hechos = r.movimientos.filter(Boolean).length
  const completos = hechos === movimientos.length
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
          <div>
            <dt>Movimientos que se le pidieron</dt>
            <dd className={sat.estado} data-mal={!completos || undefined}>
              {completos ? 'Los hizo' : `Se ven ${hechos} de ${movimientos.length}`}
            </dd>
            <dd className={sat.detalle}>
              {movimientos
                .map((m, i) => MOVIMIENTOS[m].nombre + (r.movimientos[i] ? '' : ' (no se ve)'))
                .join(', ')}
            </dd>
          </div>
          <div>
            <dt>Cara durante el video</dt>
            <dd className={sat.estado} data-mal={!r.mismaPersona || undefined}>
              {r.mismaPersona ? 'Siempre la misma' : 'Parece cambiar'}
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
