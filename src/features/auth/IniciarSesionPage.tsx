import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { esDelEquipo } from '@/features/admin/team/api'
import { AVISO_SIN_PANEL } from '@/features/admin/team/avisoSinPanel'
import { Alert, Button, Checkbox, PasswordField, TextField } from '@/shared/components'
import { direccionPanel, irA, sitioActual } from '@/shared/lib/sitios'
import google from '@/shared/assets/icons/google.svg'
import { fotoLogin as foto } from './assets/fotos'
import { AuthLayout, Encabezado, Separador } from './AuthLayout'
import { BarraTiempo } from './BarraTiempo'
import { useAuth } from './AuthProvider'
import { guardarCorreoPendiente } from './correo-pendiente'
import { esperarVerificacion } from './esperar-verificacion'
import { esLimiteDeIntentos, mensajeGeneral } from './errores'
import { iniciarSesion } from './iniciar-sesion'
import { recordarSesion } from './sesion-temporal'
import { TarjetaBeneficios, TarjetaBloqueo } from './Tarjetas'
import { correoValido } from './validacion'
import f from './formularios.module.css'

// RF-006 · Inicio de sesión con correo y contraseña. Figma: "Inicio de sesión · formulario" y
// "Inicio de sesión · bloqueo por intentos" (15 minutos tras 5 intentos fallidos seguidos).

/** El bloqueo dura 15 minutos (migración de correcciones de acceso, RF-006). */
const BLOQUEO_MS = 15 * 60 * 1000

type Aviso = { tipo: 'error' | 'warning' | 'info'; titulo: string; texto: string }

/** Hora local de quien mira (es cuando *esa persona* podrá volver a intentar). */
const horaLocal = (fecha: Date) =>
  new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    fecha,
  )

export function IniciarSesionPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  // En `admin.` solo entra el equipo: sin registro, sin Google y sin lo de clientes (RF-122).
  const delEquipo = sitioActual() === 'equipo'
  /** A dónde volver después de entrar (p. ej. la ficha que estaba viendo). */
  // A dónde volver al entrar: por `state` (pantallas que piden sesión) o por `?desde=` en un enlace.
  // Solo rutas de la app ("/…"), nunca otra página.
  const desdeEnlace = new URLSearchParams(location.search).get('desde')
  const desde =
    (location.state as { desde?: string } | null)?.desde ??
    (desdeEnlace?.startsWith('/') && !desdeEnlace.startsWith('//') ? desdeEnlace : undefined)

  // "Ya lo verifiqué" trae el correo escrito.
  const [correo, setCorreo] = useState(
    () => (location.state as { correo?: string } | null)?.correo ?? '',
  )
  const [contrasena, setContrasena] = useState('')
  const [recordar, setRecordar] = useState(true)
  const [errores, setErrores] = useState<{ correo?: string; contrasena?: string }>({})
  // Una pantalla puede mandar un aviso al traer aquí (p. ej. el panel al cerrar por inactividad).
  const [aviso, setAviso] = useState<Aviso | undefined>(
    () => (location.state as { aviso?: Aviso } | null)?.aviso,
  )
  const [enviando, setEnviando] = useState(false)
  const [bloqueadoHasta, setBloqueadoHasta] = useState<Date>()
  // Cada intento monta el aviso de nuevo para que vuelva a sacudirse.
  const [intento, setIntento] = useState(0)

  // Al terminar el bloqueo, el formulario se vuelve a activar solo.
  useEffect(() => {
    if (!bloqueadoHasta) return
    const t = setTimeout(
      () => setBloqueadoHasta(undefined),
      Math.max(0, bloqueadoHasta.getTime() - Date.now()),
    )
    return () => clearTimeout(t)
  }, [bloqueadoHasta])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntento((n) => n + 1)
    const encontrados = {
      correo: correoValido(correo) ? undefined : 'Escribe tu correo, como ana@gmail.com.',
      contrasena: contrasena ? undefined : 'Escribe tu contraseña.',
    }
    setErrores(encontrados)
    if (encontrados.correo || encontrados.contrasena) return

    setAviso(undefined)
    setEnviando(true)
    const limpio = correo.trim().toLowerCase()
    const resultado = await iniciarSesion(client, limpio, contrasena)
    setEnviando(false)

    if (resultado.ok) {
      recordarSesion(recordar)
      // El equipo interno entra siempre a su panel (ahí escribe su código de dos pasos), salvo que
      // viniera de otra pantalla del panel. Los demás van al Inicio de ORGANICE (también los
      // proveedores: su negocio se abre con "Hazte proveedor" o el interruptor "Modo proveedor"), o a
      // la pantalla de la que venían.
      if (await esDelEquipo(client)) {
        // El panel está en su propia dirección y ahí se inicia sesión aparte.
        if (sitioActual() === 'app') {
          await client.auth.signOut({ scope: 'local' })
          irA(direccionPanel('/iniciar-sesion'))
          return
        }
        navigate(desde?.startsWith('/admin') ? desde : '/admin', { replace: true })
        return
      }
      if (delEquipo) {
        await client.auth.signOut({ scope: 'local' })
        setAviso(AVISO_SIN_PANEL)
        return
      }
      navigate(desde ?? '/', { replace: true })
      return
    }
    if (resultado.code === 'cuenta_bloqueada' && 'hasta' in resultado) {
      setBloqueadoHasta(resultado.hasta)
      setContrasena('')
    } else if (resultado.code === 'email_not_confirmed') {
      guardarCorreoPendiente(limpio)
      esperarVerificacion(limpio, contrasena, recordar)
      navigate('/verificar-correo', { state: { correo: limpio, sinVerificar: true, desde } })
    } else if (resultado.code === 'invalid_credentials') {
      setAviso({
        tipo: 'error',
        titulo: 'Correo o contraseña incorrectos',
        texto: 'Revisa que estén bien escritos. Si no recuerdas tu contraseña, puedes recuperarla.',
      })
    } else if (
      esLimiteDeIntentos({
        code: resultado.code,
        status: 'status' in resultado ? resultado.status : undefined,
      })
    ) {
      setAviso({
        tipo: 'warning',
        titulo: 'Pausamos el inicio de sesión',
        texto: 'Hubo demasiados intentos seguidos. Espera unos minutos o recupera tu contraseña.',
      })
    } else {
      setAviso({
        tipo: 'error',
        titulo: 'No pudimos iniciar tu sesión',
        texto: mensajeGeneral({ code: resultado.code }),
      })
    }
  }

  const bloqueado = Boolean(bloqueadoHasta)

  return (
    <AuthLayout
      foto={foto}
      tarjeta={bloqueado ? <TarjetaBloqueo /> : delEquipo ? undefined : <TarjetaBeneficios />}
      enlace={
        delEquipo
          ? undefined
          : { texto: '¿Primera vez aquí?', etiqueta: 'Crea tu cuenta', a: '/registro' }
      }
    >
      <Encabezado titulo={delEquipo ? 'Panel del equipo' : 'Inicia sesión'}>
        {!bloqueado &&
          (delEquipo
            ? 'Entra con tu cuenta de trabajo de ORGANICE.'
            : 'Ingresa con tu correo o con tu cuenta de Google.')}
      </Encabezado>

      {bloqueadoHasta && (
        <Alert type="error" title="Acceso bloqueado por seguridad">
          Detectamos 5 intentos fallidos. Podrás intentar de nuevo a las {horaLocal(bloqueadoHasta)}
          . Si no fuiste tú, cambia tu contraseña.
        </Alert>
      )}
      {bloqueadoHasta && (
        <BarraTiempo
          key={bloqueadoHasta.getTime()}
          hasta={bloqueadoHasta.getTime()}
          totalMs={BLOQUEO_MS}
        />
      )}
      {aviso && !bloqueado && (
        <Alert key={intento} type={aviso.tipo} title={aviso.titulo}>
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
          disabled={bloqueado}
        />
        <PasswordField
          label="Contraseña"
          name="contrasena"
          autoComplete="current-password"
          placeholder="Tu contraseña"
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          error={errores.contrasena}
          disabled={bloqueado}
        />
        {!bloqueado && (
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
        )}
        <Button type="submit" fullWidth loading={enviando} disabled={bloqueado}>
          {enviando ? 'Entrando…' : 'Iniciar sesión'}
        </Button>
      </form>

      {bloqueado ? (
        <>
          <Button variant="secondary" fullWidth onClick={() => navigate('/recuperar')}>
            Recuperar mi contraseña
          </Button>
          {!delEquipo && (
            <p className={f.volver}>
              ¿Necesitas ayuda? <Link to="/ayuda">Escríbenos a soporte</Link>
            </p>
          )}
        </>
      ) : delEquipo ? null : (
        <>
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
          <p className={f.volver}>
            ¿Tienes un negocio de eventos?{' '}
            <Link to="/registro?tipo=proveedor">Regístralo en ORGANICE</Link>
          </p>
        </>
      )}
    </AuthLayout>
  )
}
