import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router'
import { esCuentaProveedor, useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { guardarModoProveedor } from '../modo/modo'
import { olvidarMiNegocio } from '../modo/useCuentaProveedor'
import { cancelarSolicitud } from './documentos'
import d from './Documentos.module.css'

// Bloque B1 · RF-056 · "Cancelar solicitud" (Figma · D04 · Cancelar solicitud · confirmación):
// por si siempre no quiere ser proveedor. Pide confirmar porque no se puede deshacer.

export function CancelarSolicitud({ negocio }: { negocio: string }) {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const [abierto, setAbierto] = useState(false)
  const [cancelando, setCancelando] = useState(false)
  const [error, setError] = useState<string>()
  const seguir = useRef<HTMLButtonElement>(null)
  const disparador = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!abierto) return
    seguir.current?.focus()
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !cancelando) cerrar()
    }
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [abierto, cancelando])

  function cerrar() {
    setAbierto(false)
    setError(undefined)
    disparador.current?.focus()
  }

  async function confirmar() {
    setCancelando(true)
    setError(undefined)
    try {
      await cancelarSolicitud(client, negocio)
      // La cuenta vuelve a ser solo de organizador (ya no lleva al registro al entrar).
      if (esCuentaProveedor(session)) {
        await client.auth.updateUser({ data: { account_type: 'usuario' } })
      }
      if (session) guardarModoProveedor(session.user.id, false)
      olvidarMiNegocio()
      navigate('/', { replace: true })
    } catch (err) {
      const texto = (err as { message?: string } | null)?.message
      setError(texto ? `${texto}.` : 'No pudimos cancelar tu solicitud. Inténtalo de nuevo.')
      setCancelando(false)
    }
  }

  return (
    <>
      <button
        ref={disparador}
        type="button"
        className={d.cancelarSolicitud}
        onClick={() => setAbierto(true)}
      >
        Cancelar solicitud
      </button>

      {abierto &&
        createPortal(
          <div className={d.capa} onClick={() => !cancelando && cerrar()}>
            <div
              className={d.dialogo}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="cancelar-titulo"
              aria-describedby="cancelar-texto"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="cancelar-titulo">¿Cancelar tu solicitud?</h2>
              <p id="cancelar-texto">
                Se borran los datos de tu negocio y los documentos que subiste. Tu cuenta sigue
                igual para organizar tus fiestas, y puedes volver a registrarte cuando quieras.
              </p>
              {error && <Alert type="error" title={error} />}
              <div className={d.dialogoBotones}>
                <button
                  ref={seguir}
                  type="button"
                  className={d.botonSeguir}
                  disabled={cancelando}
                  onClick={cerrar}
                >
                  Seguir con mi registro
                </button>
                <button
                  type="button"
                  className={d.botonCancelar}
                  disabled={cancelando}
                  aria-busy={cancelando || undefined}
                  onClick={() => void confirmar()}
                >
                  {cancelando ? 'Cancelando…' : 'Sí, cancelar solicitud'}
                </button>
              </div>
            </div>
          </div>,
          // Al <body>: dentro de una tarjeta animada, `position: fixed` quedaría atrapado en ella.
          document.body,
        )}
    </>
  )
}
