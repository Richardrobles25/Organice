import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Alert, Button } from '@/shared/components'
import { fotoVerificar as foto } from './assets/fotos'
import iconoCorreo from './assets/icono-correo.svg'
import iconoPalomita from './assets/icono-palomita.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { esCuentaProveedor, useAuth } from './AuthProvider'
import {
  leerCorreoPendiente,
  olvidarCorreoPendiente,
  rutaRegistroPendiente,
} from './correo-pendiente'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'
import { puedeEntrarSolo, useEntrarAlVerificar } from './esperar-verificacion'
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

/** Un momento para leer que ya quedó, antes de pasar a su cuenta. */
const AVISO_VERIFICADO_MS = 1200

export function VerificarCorreoPage() {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const desdeLogin = location.state as {
    correo?: string
    sinVerificar?: boolean
    desde?: string
  } | null
  // Se lee una vez: al verificarse en otra pestaña se borra el pendiente y aquí todavía hace falta.
  const [guardado] = useState(leerCorreoPendiente)
  const correo = desdeLogin?.correo ?? guardado
  const { estado, reenviar, ocultar } = useReenviarVerificacion(correo)
  const intentar = useEntrarAlVerificar(client, correo)
  const [revision, setRevision] = useState<'lista' | 'revisando' | 'falta' | 'error'>('lista')

  // Ya hay sesión de esta cuenta: se verificó en otra pestaña o en otro equipo.
  const verificado = Boolean(session && (!correo || session.user.email === correo))
  const destino = desdeLogin?.desde ?? (esCuentaProveedor(session) ? '/proveedor/registro' : '/')
  useEffect(() => {
    if (!verificado) return
    olvidarCorreoPendiente()
    const t = setTimeout(() => navigate(destino, { replace: true }), AVISO_VERIFICADO_MS)
    return () => clearTimeout(t)
  }, [verificado, destino, navigate])

  async function yaVerifique() {
    ocultar()
    setRevision('revisando')
    const respuesta = await intentar()
    if (respuesta === 'sin_datos') {
      // Se recargó la página: hace falta su contraseña.
      navigate('/iniciar-sesion', { state: { correo, desde: desdeLogin?.desde } })
      return
    }
    setRevision(respuesta === 'entro' ? 'lista' : respuesta)
  }

  const enlace = {
    texto: '¿Correo equivocado?',
    etiqueta: 'Cámbialo',
    a: rutaRegistroPendiente(),
  }

  if (verificado) {
    return (
      <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={3} />} enlace={enlace} centrado>
        <IconoGrande src={iconoPalomita} />
        <Encabezado titulo="¡Correo verificado!">Estamos entrando a tu cuenta.</Encabezado>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={2} />} enlace={enlace} centrado>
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
      ) : revision === 'falta' ? (
        <Alert type="warning" title="Todavía no está verificado">
          Abre el correo que te enviamos y pica "Confirmar mi correo".
        </Alert>
      ) : revision === 'error' ? (
        <Alert type="error" title="No pudimos revisarlo">
          Revisa tu conexión e inténtalo de nuevo.
        </Alert>
      ) : puedeEntrarSolo(correo) ? (
        <Alert type="info" title="Puedes abrirlo en tu teléfono">
          {desdeLogin?.sinVerificar
            ? 'Antes de iniciar sesión, abre el enlace que te enviamos. En cuanto lo hagas, entras aquí también.'
            : 'Deja esta página abierta: en cuanto lo verifiques, entras a tu cuenta aquí también.'}
        </Alert>
      ) : (
        <Alert type="info" title="Necesitas verificar tu correo">
          {desdeLogin?.sinVerificar
            ? 'Antes de iniciar sesión, abre el enlace que te enviamos.'
            : 'Sin verificarlo no podrás apartar fechas.'}
        </Alert>
      )}

      <Button fullWidth loading={revision === 'revisando'} onClick={yaVerifique}>
        Ya lo verifiqué
      </Button>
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
