import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, Button, Checkbox, PasswordField, TextField } from '@/shared/components'
import google from '@/shared/assets/icons/google.svg'
import foto from './assets/foto-login.jpg'
import { AuthLayout, Encabezado, Separador } from './AuthLayout'
import { useAuth } from './AuthProvider'
import { guardarCorreoPendiente } from './correo-pendiente'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'
import { recordarSesion } from './sesion-temporal'
import { TarjetaBeneficios } from './Tarjetas'
import { correoValido } from './validacion'
import f from './formularios.module.css'

// RF-006 · Inicio de sesión con correo y contraseña. Figma: "Inicio de sesión · formulario" y
// "Inicio de sesión · bloqueo por intentos" (Supabase limita los intentos seguidos).

type Aviso = { tipo: 'error' | 'warning' | 'info'; titulo: string; texto: string }

export function IniciarSesionPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  /** A dónde volver después de entrar (p. ej. la ficha que estaba viendo). */
  const destino = (location.state as { desde?: string } | null)?.desde ?? '/'

  const [correo, setCorreo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [recordar, setRecordar] = useState(true)
  const [errores, setErrores] = useState<{ correo?: string; contrasena?: string }>({})
  const [aviso, setAviso] = useState<Aviso>()
  const [enviando, setEnviando] = useState(false)

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const encontrados = {
      correo: correoValido(correo) ? undefined : 'Escribe tu correo, como ana@gmail.com.',
      contrasena: contrasena ? undefined : 'Escribe tu contraseña.',
    }
    setErrores(encontrados)
    if (encontrados.correo || encontrados.contrasena) return

    setAviso(undefined)
    setEnviando(true)
    const limpio = correo.trim().toLowerCase()
    const { error } = await client.auth.signInWithPassword({ email: limpio, password: contrasena })
    setEnviando(false)

    if (!error) {
      recordarSesion(recordar)
      navigate(destino, { replace: true })
      return
    }
    if (error.code === 'email_not_confirmed') {
      guardarCorreoPendiente(limpio)
      navigate('/verificar-correo', { state: { correo: limpio, sinVerificar: true } })
    } else if (error.code === 'invalid_credentials') {
      setAviso({
        tipo: 'error',
        titulo: 'Correo o contraseña incorrectos',
        texto: 'Revisa que estén bien escritos. Si no recuerdas tu contraseña, puedes recuperarla.',
      })
    } else if (esLimiteDeIntentos(error)) {
      setAviso({
        tipo: 'warning',
        titulo: 'Pausamos el inicio de sesión',
        texto: 'Hubo demasiados intentos seguidos. Espera unos minutos o recupera tu contraseña.',
      })
    } else {
      setAviso({
        tipo: 'error',
        titulo: 'No pudimos iniciar tu sesión',
        texto: mensajeGeneral(error),
      })
    }
  }

  return (
    <AuthLayout
      foto={foto}
      tarjeta={<TarjetaBeneficios />}
      enlace={{ texto: '¿Primera vez aquí?', etiqueta: 'Crea tu cuenta', a: '/registro' }}
    >
      <Encabezado titulo="Inicia sesión">
        Ingresa con tu correo o con tu cuenta de Google.
      </Encabezado>

      {aviso && (
        <Alert type={aviso.tipo} title={aviso.titulo}>
          {aviso.texto}
        </Alert>
      )}

      <form className={f.formulario} onSubmit={enviar} noValidate>
        <TextField
          label="Correo electrónico"
          name="correo"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="Escribe tu correo"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          error={errores.correo}
        />
        <PasswordField
          label="Contraseña"
          name="contrasena"
          autoComplete="current-password"
          placeholder="Tu contraseña"
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          error={errores.contrasena}
        />
        <div className={f.opciones}>
          <Checkbox
            name="recordar"
            checked={recordar}
            onChange={(e) => setRecordar(e.target.checked)}
          >
            Recordarme
          </Checkbox>
          <Link className={f.enlaceFuerte} to="/recuperar">
            ¿Olvidaste tu contraseña?
          </Link>
        </div>
        <Button type="submit" fullWidth loading={enviando}>
          {enviando ? 'Entrando…' : 'Iniciar sesión'}
        </Button>
      </form>

      <Separador>o</Separador>

      <Button
        variant="social"
        fullWidth
        icon={<img src={google} alt="" width={20} height={20} />}
        onClick={() =>
          setAviso({
            tipo: 'info',
            titulo: 'Muy pronto podrás entrar con Google',
            texto: 'Por ahora inicia sesión con tu correo.',
          })
        }
      >
        Continuar con Google
      </Button>
    </AuthLayout>
  )
}
