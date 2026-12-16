import { useEffect, useRef, useState } from 'react'
import { Button } from '@/shared/components'
import { CodigoQr } from './CodigoQr'
import s from './Rostro.module.css'

// Bloque B1 · RF-056 y RF-057 · Seguir en el teléfono: el código QR y la espera. Pregunta cómo va
// hasta que el teléfono termina o el código se vence. Lo usan el video del rostro y el escáner.

const CADA = 3000

export function EnTelefono({
  titulo,
  ruta,
  paso,
  preguntar,
  alTerminar,
  alPedirOtro,
  alUsarAqui,
  pidiendo,
}: {
  titulo: string
  /** Página que abre el teléfono, con el código después del `#`. */
  ruta: string
  /** Último paso de las instrucciones. */
  paso: string
  preguntar: () => Promise<{ abierto: boolean; terminado: boolean; vencido: boolean } | null>
  alTerminar: () => void
  alPedirOtro: () => void
  alUsarAqui: () => void
  pidiendo: boolean
}) {
  const [abierto, setAbierto] = useState(false)
  const [vencido, setVencido] = useState(false)
  const actuales = useRef({ preguntar, alTerminar })
  useEffect(() => {
    actuales.current = { preguntar, alTerminar }
  })

  useEffect(() => {
    let vigente = true
    const reloj = setInterval(() => {
      actuales.current.preguntar().then(
        (e) => {
          if (!vigente || !e) return
          setAbierto(e.abierto)
          if (!e.terminado && !e.vencido) return
          vigente = false
          clearInterval(reloj)
          if (e.terminado) actuales.current.alTerminar()
          else setVencido(true)
        },
        () => {},
      )
    }, CADA)
    return () => {
      vigente = false
      clearInterval(reloj)
    }
  }, [])

  const enEstaMaquina = ['localhost', '127.0.0.1'].includes(window.location.hostname)

  return (
    <>
      <h1>{titulo}</h1>
      {vencido ? (
        <>
          <p role="status">Este código ya venció. Pide otro para continuar.</p>
          <Button loading={pidiendo} onClick={alPedirOtro}>
            Crear otro código
          </Button>
        </>
      ) : abierto ? (
        <p role="status">
          Tu teléfono ya abrió el código. Sigue lo que te pide ahí; esta página avanza sola cuando
          termines.
        </p>
      ) : (
        <div className={s.qr}>
          <CodigoQr
            enlace={`${window.location.origin}${ruta}`}
            titulo="Código QR para seguir en tu teléfono"
          />
          <div>
            <ol>
              <li>Abre la cámara de tu teléfono.</li>
              <li>Apunta al código y toca el enlace.</li>
              <li>{paso}</li>
            </ol>
            <p>El código sirve 20 minutos y una sola vez. No lo compartas.</p>
          </div>
        </div>
      )}
      {enEstaMaquina && !vencido && (
        <p>
          Estás en la versión de prueba de tu computadora: el teléfono no puede abrir este código.
        </p>
      )}
      <button type="button" className={s.enlace} onClick={alUsarAqui}>
        Usar la cámara de esta computadora
      </button>
    </>
  )
}
