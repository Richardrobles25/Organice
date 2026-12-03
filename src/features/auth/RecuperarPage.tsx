import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Button, TextField } from '@/shared/components'
import { fotoRecuperar as foto } from './assets/fotos'
import iconoCorreo from './assets/icono-correo.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { BarraTiempo } from './BarraTiempo'
import { useAuth } from './AuthProvider'
import { ENLACE_RECORDASTE } from './enlaces'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'
import { TarjetaProteccion } from './Tarjetas'
import { correoValido } from './validacion'
import f from './formularios.module.css'

// RF-007 · Recuperar contraseña. Figma: "Recuperar · pedir correo" y "Recuperar · enlace enviado".

/** Segundos de espera antes de poder pedir otro enlace. */
const ESPERA = 60

export function RecuperarPage() {
  const { client } = useAuth()
  const [correo, setCorreo] = useState('')
  const [error, setError] = useState<string>()
  const [aviso, setAviso] = useState<string>()
  const [enviando, setEnviando] = useState(false)
  const [enviadoA, setEnviadoA] = useState<string>()
  const [espera, setEspera] = useState(0)
  // Fin de la espera para reenviar; reinicia la barra de tiempo en cada envío.
  const [esperaHasta, setEsperaHasta] = useState(0)

  useEffect(() => {
    if (espera <= 0) return
    const t = setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [espera])

  async function enviarEnlace(destino: string) {
    setEnviando(true)
    setAviso(undefined)
    const { error: e } = await client.auth.resetPasswordForEmail(destino, {
      redirectTo: `${window.location.origin}/recuperar/nueva`,
    })
    setEnviando(false)
    // Por seguridad no se dice si el correo tiene cuenta: el mensaje es el mismo en los dos casos.
    if (e && !esLimiteDeIntentos(e)) {
      setAviso(mensajeGeneral(e))
      return
    }
    setEnviadoA(destino)
    setEspera(ESPERA)
    setEsperaHasta(Date.now() + ESPERA * 1000)
  }

  function enviar(e: FormEvent) {
    e.preventDefault()
    if (!correoValido(correo)) {
      setError('Escribe tu correo, como ana@gmail.com.')
      return
    }
    setError(undefined)
    void enviarEnlace(correo.trim().toLowerCase())
  }

  if (enviadoA) {
    const minutos = Math.floor(espera / 60)
    const segundos = String(espera % 60).padStart(2, '0')
    return (
      <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE} centrado>
        <IconoGrande src={iconoCorreo} />
        <Encabezado titulo="Revisa tu correo">
          {/* Se muestra el correo para notar un error de dedo, sin decir si tiene cuenta. */}
          Si <strong className={f.correoEnviado}>{enviadoA}</strong> tiene una cuenta, recibirás un
          enlace en unos minutos. Vence en 1 hora.
        </Encabezado>
        <button
          type="button"
          className={f.enlaceBoton}
          onClick={() => {
            setEnviadoA(undefined)
            setAviso(undefined)
          }}
        >
          ¿No es tu correo? Corrígelo
        </button>
        <Button
          variant="secondary"
          fullWidth
          disabled={espera > 0}
          loading={enviando}
          onClick={() => void enviarEnlace(enviadoA)}
        >
          {espera > 0 ? `Reenviar enlace en ${minutos}:${segundos}` : 'Reenviar enlace'}
        </Button>
        {espera > 0 && (
          <BarraTiempo key={esperaHasta} hasta={esperaHasta} totalMs={ESPERA * 1000} />
        )}
        {aviso ? (
          <Alert type="error" title="No pudimos reenviar el enlace">
            {aviso}
          </Alert>
        ) : (
          <Alert type="info" title="¿No lo ves?">
            Revisa tu carpeta de spam o correo no deseado.
          </Alert>
        )}
        <Link className={f.enlaceFuerte} to="/iniciar-sesion">
          Volver a iniciar sesión
        </Link>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE}>
      <Encabezado titulo="¿Olvidaste tu contraseña?">
        Escribe tu correo y te enviaremos un enlace para crear una nueva.
      </Encabezado>
      {aviso && (
        <Alert type="error" title="No pudimos enviar el enlace">
          {aviso}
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
          error={error}
        />
        <Button type="submit" fullWidth loading={enviando}>
          {enviando ? 'Enviando…' : 'Enviar enlace'}
        </Button>
      </form>
      <Link className={f.volver} to="/iniciar-sesion">
        ← Volver a iniciar sesión
      </Link>
    </AuthLayout>
  )
}
