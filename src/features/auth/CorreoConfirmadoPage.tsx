import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Alert, Button } from '@/shared/components'
import foto from './assets/foto-verificar.jpg'
import iconoPalomita from './assets/icono-palomita.svg'
import iconoReloj from './assets/icono-reloj.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { useAuth } from './AuthProvider'
import { leerCorreoPendiente, olvidarCorreoPendiente } from './correo-pendiente'
import { TarjetaAvance } from './Tarjetas'
import { useReenviarVerificacion } from './VerificarCorreoPage'
import f from './formularios.module.css'

// RF-004 · A esta página llega el enlace del correo de verificación.
// Figma: "Verificar correo · confirmado" y "Verificar correo · enlace vencido".

const ENLACE_CAMBIAR = { texto: '¿Correo equivocado?', etiqueta: 'Cámbialo', a: '/registro' }

export function CorreoConfirmadoPage() {
  // Supabase avisa de los errores del enlace en la dirección (?error_code=… o #error_code=…).
  const { search, hash } = useLocation()
  const codigo =
    new URLSearchParams(search).get('error_code') ??
    new URLSearchParams(hash.slice(1)).get('error_code')
  return codigo === 'otp_expired' ? <EnlaceVencido /> : <Confirmado />
}

function Confirmado() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    olvidarCorreoPendiente()
  }, [])

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={3} />} enlace={ENLACE_CAMBIAR} centrado>
      <IconoGrande src={iconoPalomita} />
      <Encabezado titulo="¡Correo verificado!">
        Tu cuenta está lista. Ya puedes buscar y apartar la fecha de tu fiesta.
      </Encabezado>
      {/* Si abrió el enlace en otro navegador, el correo ya quedó verificado pero falta entrar. */}
      {!loading && !session ? (
        <Button fullWidth onClick={() => navigate('/iniciar-sesion')}>
          Iniciar sesión
        </Button>
      ) : (
        <Button fullWidth loading={loading} onClick={() => navigate('/')}>
          Empezar a explorar
        </Button>
      )}
    </AuthLayout>
  )
}

function EnlaceVencido() {
  const navigate = useNavigate()
  const correo = leerCorreoPendiente()
  const { estado, reenviar } = useReenviarVerificacion(correo)

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={2} />} enlace={ENLACE_CAMBIAR} centrado>
      <IconoGrande src={iconoReloj} />
      <Encabezado titulo="El enlace venció">
        Por seguridad, los enlaces de verificación duran 1 hora. Te enviamos uno nuevo en cuanto lo
        pidas.
      </Encabezado>
      {estado === 'enviado' && (
        <Alert type="success" title="Te enviamos un enlace nuevo">
          Revisa tu correo{correo ? ` (${correo})` : ''}, también la carpeta de spam.
        </Alert>
      )}
      {typeof estado === 'object' && (
        <Alert type="error" title="No pudimos enviar el enlace">
          {estado.error}
        </Alert>
      )}
      {correo ? (
        <Button fullWidth loading={estado === 'enviando'} onClick={reenviar}>
          Enviar un enlace nuevo
        </Button>
      ) : (
        <Button fullWidth onClick={() => navigate('/iniciar-sesion')}>
          Inicia sesión para recibir uno nuevo
        </Button>
      )}
      <button type="button" className={f.enlaceCentrado} onClick={() => navigate('/registro')}>
        Cambiar correo
      </button>
    </AuthLayout>
  )
}
