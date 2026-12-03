import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { Alert, Button } from '@/shared/components'
import { fotoVerificar as foto } from './assets/fotos'
import iconoPalomita from './assets/icono-palomita.svg'
import iconoReloj from './assets/icono-reloj.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { esCuentaProveedor, useAuth } from './AuthProvider'
import {
  leerCorreoPendiente,
  olvidarCorreoPendiente,
  rutaRegistroPendiente,
} from './correo-pendiente'
import { TarjetaAvance } from './Tarjetas'
import { canjearEnlace } from './verificar-enlace'
import { useReenviarVerificacion } from './VerificarCorreoPage'
import f from './formularios.module.css'

// RF-004 · A esta página llega el enlace del correo de verificación (dura 24 horas).
// Figma: "Verificar correo · confirmado" y "Verificar correo · enlace vencido".

type Estado = 'verificando' | 'confirmado' | 'vencido'

export function CorreoConfirmadoPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const { search, hash } = useLocation()
  const [tokenHash] = useState(() => new URLSearchParams(search).get('token_hash'))
  // Enlaces anteriores: Supabase avisaba del error en la dirección (?error_code=… o #error_code=…).
  const codigo =
    new URLSearchParams(search).get('error_code') ??
    new URLSearchParams(hash.slice(1)).get('error_code')
  const [estado, setEstado] = useState<Estado>(
    tokenHash ? 'verificando' : codigo ? 'vencido' : 'confirmado',
  )

  useEffect(() => {
    if (!tokenHash) return
    let activo = true
    canjearEnlace(client, tokenHash, 'email').then(({ error }) => {
      if (!activo) return
      navigate('/verificar-correo/confirmado', { replace: true })
      setEstado(error ? 'vencido' : 'confirmado')
    })
    return () => {
      activo = false
    }
  }, [client, tokenHash, navigate])

  if (estado === 'vencido') return <EnlaceVencido />
  return <Confirmado verificando={estado === 'verificando'} />
}

function enlaceCambiar() {
  return { texto: '¿Correo equivocado?', etiqueta: 'Cámbialo', a: rutaRegistroPendiente() }
}

function Confirmado({ verificando }: { verificando: boolean }) {
  const { session, loading } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!verificando) olvidarCorreoPendiente()
  }, [verificando])

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={3} />} enlace={enlaceCambiar()} centrado>
      <IconoGrande src={iconoPalomita} />
      <Encabezado titulo={verificando ? 'Verificando tu correo…' : '¡Correo verificado!'}>
        {verificando
          ? 'Un momento, estamos confirmando tu enlace.'
          : esCuentaProveedor(session)
            ? 'Tu cuenta está lista. Ahora cuéntanos de tu negocio para publicarlo.'
            : 'Tu cuenta está lista. Ya puedes buscar y apartar la fecha de tu fiesta.'}
      </Encabezado>
      {!verificando && !loading && !session ? (
        <Button fullWidth onClick={() => navigate('/iniciar-sesion')}>
          Iniciar sesión
        </Button>
      ) : (
        <Button
          fullWidth
          loading={verificando || loading}
          onClick={() => navigate(esCuentaProveedor(session) ? '/proveedor/registro' : '/')}
        >
          {esCuentaProveedor(session) ? 'Registrar mi negocio' : 'Empezar a explorar'}
        </Button>
      )}
    </AuthLayout>
  )
}

function EnlaceVencido() {
  const navigate = useNavigate()
  const correo = leerCorreoPendiente()
  const { estado, reenviar, ocultar } = useReenviarVerificacion(correo)

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaAvance paso={2} />} enlace={enlaceCambiar()} centrado>
      <IconoGrande src={iconoReloj} />
      <Encabezado titulo="El enlace venció">
        Los enlaces de verificación duran 24 horas y solo se usan una vez. Te enviamos uno nuevo en
        cuanto lo pidas.
      </Encabezado>
      {estado === 'enviado' && (
        <Alert
          type="success"
          title="Te enviamos un enlace nuevo"
          duracion={6000}
          onCerrar={ocultar}
        >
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
