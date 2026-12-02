import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Alert, Button } from '@/shared/components'
import { fotoVerificar as foto } from './assets/fotos'
import iconoCorreo from './assets/icono-correo.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { useAuth } from './AuthProvider'
import { leerCorreoPendiente, rutaRegistroPendiente } from './correo-pendiente'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'
import { TarjetaAvance } from './Tarjetas'
import f from './formularios.module.css'

// RF-004 · Verificación de correo. Figma: "Verificar correo · revisa tu correo".

/** Reenvía el enlace de verificación. Lo usa también la pantalla del enlace vencido. */
// eslint-disable-next-line react-refresh/only-export-components
export function useReenviarVerificacion(correo: string | null) {
  const { client } = useAuth()
  const [estado, setEstado] = useState<'listo' | 'enviando' | 'enviado' | { error: string }>(
    'listo',
  )

  async function reenviar() {
    if (!correo) return
    setEstado('enviando')
    const { error } = await client.auth.resend({
      type: 'signup',
      email: correo,
      options: { emailRedirectTo: `${window.location.origin}/verificar-correo/confirmado` },
    })
    if (!error) setEstado('enviado')
    else
      setEstado({
        error: esLimiteDeIntentos(error)
          ? 'Ya te enviamos varios correos. Espera un minuto antes de pedir otro.'
          : mensajeGeneral(error),
      })
  }

  /** Quita el aviso de "Te enviamos otro correo" cuando termina su tiempo. */
  const ocultar = () => setEstado('listo')

  return { estado, reenviar, ocultar }
}

export function VerificarCorreoPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const desdeLogin = location.state as { correo?: string; sinVerificar?: boolean } | null
  const correo = desdeLogin?.correo ?? leerCorreoPendiente()
  const { estado, reenviar, ocultar } = useReenviarVerificacion(correo)

  return (
    <AuthLayout
      foto={foto}
      tarjeta={<TarjetaAvance paso={2} />}
      enlace={{ texto: '¿Correo equivocado?', etiqueta: 'Cámbialo', a: rutaRegistroPendiente() }}
      centrado
    >
      <IconoGrande src={iconoCorreo} />
      <Encabezado titulo="Verifica tu correo">
        {correo ? (
          <>
            Enviamos un enlace a <strong>{correo}</strong>. Ábrelo para activar tu cuenta.
          </>
        ) : (
          'Enviamos un enlace a tu correo. Ábrelo para activar tu cuenta.'
        )}
      </Encabezado>

      {estado === 'enviado' ? (
        <Alert type="success" title="Te enviamos otro correo" duracion={6000} onCerrar={ocultar}>
          Revisa también tu carpeta de spam o promociones.
        </Alert>
      ) : typeof estado === 'object' ? (
        <Alert type="error" title="No pudimos reenviar el correo">
          {estado.error}
        </Alert>
      ) : (
        <Alert type="info" title="Necesitas verificar tu correo">
          {desdeLogin?.sinVerificar
            ? 'Antes de iniciar sesión, abre el enlace que te enviamos.'
            : 'Sin verificarlo no podrás apartar fechas.'}
        </Alert>
      )}

      {correo && (
        <Button variant="secondary" fullWidth loading={estado === 'enviando'} onClick={reenviar}>
          Reenviar correo
        </Button>
      )}
      <button
        type="button"
        className={f.enlaceCentrado}
        onClick={() => navigate(rutaRegistroPendiente())}
      >
        Cambiar correo
      </button>
    </AuthLayout>
  )
}
