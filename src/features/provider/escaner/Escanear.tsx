import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { subirArchivo } from '@/shared/lib/archivos'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { EnTelefono } from '../rostro/EnTelefono'
import rostro from '../rostro/Rostro.module.css'
import { estadoEscaneo, iniciarEscaneo, type CodigoEscaneo, type Que } from './api'
import { Escaner } from './Escaner'
import s from './Escaner.module.css'

// Bloque B1 · RF-056 y RF-062 · Botón "Escanear" y su ventana. En el teléfono abre la cámara; en la
// computadora ofrece primero seguir en el teléfono con un código QR. Es una ventana y no otra página
// para no perder lo que la persona lleva escrito en su servicio.

type Props = {
  que: Que
  /** Qué documento es ("INE o pasaporte"). */
  titulo: string
  /** Carpeta del cubo privado donde va el archivo. */
  carpeta: string
  /** El archivo ya subió desde este aparato: falta registrarlo. */
  onSubido: (ruta: string, archivo: File) => Promise<void>
  /** El teléfono ya subió y registró el archivo: basta con volver a leer la lista. */
  alTerminarEnTelefono: () => void
  className?: string
}

export function Escanear({ className, ...props }: Props) {
  const [abierta, setAbierta] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const cerrar = useCallback(() => {
    setAbierta(false)
    boton.current?.focus()
  }, [])
  return (
    <>
      <button
        ref={boton}
        type="button"
        className={className ?? s.abrir}
        aria-label={`Escanear: ${props.titulo}`}
        onClick={() => setAbierta(true)}
      >
        Escanear
      </button>
      {abierta && createPortal(<Ventana {...props} alCerrar={cerrar} />, document.body)}
    </>
  )
}

function Ventana({
  que,
  titulo,
  carpeta,
  onSubido,
  alTerminarEnTelefono,
  alCerrar,
}: Omit<Props, 'className'> & { alCerrar: () => void }) {
  const { client } = useAuth()
  const celular = useEsCelular()
  const cerrar = useRef<HTMLButtonElement>(null)
  const [aqui, setAqui] = useState(celular)
  const [codigo, setCodigo] = useState<CodigoEscaneo>()
  const [pidiendo, setPidiendo] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    cerrar.current?.focus()
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    document.addEventListener('keydown', alTeclear)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = antes
    }
  }, [alCerrar])

  const pedir = useCallback(async () => {
    setPidiendo(true)
    setError(undefined)
    try {
      setCodigo(await iniciarEscaneo(client, que))
    } catch (e) {
      setError((e as { message?: string }).message ?? 'No pudimos crear el código')
    } finally {
      setPidiendo(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `que` no cambia con la ventana abierta
  }, [client])

  const pedido = useRef(false)
  useEffect(() => {
    if (aqui || pedido.current) return
    pedido.current = true
    void pedir()
  }, [aqui, pedir])

  return (
    <div className={s.ventana} role="dialog" aria-modal="true" aria-label={`Escanear: ${titulo}`}>
      <div className={s.panel}>
        <div className={s.arriba}>
          <span>{titulo}</span>
          <button ref={cerrar} type="button" className={s.cerrar} onClick={alCerrar}>
            Cerrar
          </button>
        </div>
        {aqui ? (
          <Escaner
            identificacion={'tipo' in que && que.tipo === 'identificacion'}
            nombre={titulo}
            alUsar={async (archivo) => {
              const ruta = await subirArchivo({
                client,
                cubeta: 'privado',
                carpeta,
                archivo,
                tipo: 'documento',
              }).catch((e: Error) => {
                throw new Error(e.message.replace(/\.$/, ''))
              })
              await onSubido(ruta, archivo)
              alCerrar()
            }}
          />
        ) : codigo ? (
          <div className={rostro.hoja}>
            <EnTelefono
              key={codigo.token}
              titulo="Escanéalo con tu teléfono"
              ruta={`/escanear#${codigo.token}`}
              paso="Toma la foto. Esta página avanza sola."
              preguntar={() => estadoEscaneo(client, codigo.token)}
              alTerminar={() => {
                alTerminarEnTelefono()
                alCerrar()
              }}
              alPedirOtro={() => void pedir()}
              pidiendo={pidiendo}
              alUsarAqui={() => setAqui(true)}
            />
          </div>
        ) : error ? (
          <div className={rostro.hoja}>
            <p role="alert">{error}.</p>
            <Button onClick={() => setAqui(true)}>Usar la cámara de esta computadora</Button>
          </div>
        ) : (
          <p aria-busy="true">Creando el código…</p>
        )}
      </div>
    </div>
  )
}
