import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, Button, CodeInput, PasswordField } from '@/shared/components'
import { fotoRecuperar as foto } from './assets/fotos'
import iconoPalomita from './assets/icono-palomita.svg'
import iconoReloj from './assets/icono-reloj.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { useAuth } from './AuthProvider'
import {
  comprobarCodigo,
  factorActivo,
  guardarContrasena,
  type FallaContrasena,
} from './cambiar-contrasena'
import { ENLACE_RECORDASTE } from './enlaces'
import { TarjetaProteccion } from './Tarjetas'
import { contrasenaValida, REGLAS_CONTRASENA } from './validacion'
import { canjearEnlace } from './verificar-enlace'
import f from './formularios.module.css'

// RF-007 · Aquí llega el enlace del correo para recuperar la contraseña.
// Figma: "Recuperar · crear contraseña nueva", "contraseña actualizada" y "enlace vencido".
//
// Solo deja cambiar la contraseña con la sesión que abre ese enlace, nunca con una sesión que ya
// estaba abierta, y solo durante 1 hora desde que se pidió (RF-007). Si la cuenta tiene verificación
// en dos pasos (todo el equipo), aquí mismo se pide el código (RF-008).

const UNA_HORA = 60 * 60 * 1000
const MARCA = 'organice:recuperando'

type Estado = 'verificando' | 'listo' | 'vencido' | 'actualizada'

/** La sesión de recuperación sigue valiendo si se recarga la página, pero no después de 1 hora. */
function marcaVigente(usuarioId: string | undefined): boolean {
  try {
    const [id, enviado] = (sessionStorage.getItem(MARCA) ?? '').split('|')
    return Boolean(usuarioId) && id === usuarioId && Date.now() - Number(enviado) < UNA_HORA
  } catch {
    return false
  }
}

function guardarMarca(usuarioId: string, enviado: number) {
  try {
    sessionStorage.setItem(MARCA, `${usuarioId}|${enviado}`)
  } catch {
    // Sin almacenamiento: si recarga, tendrá que pedir otro enlace.
  }
}

function borrarMarca() {
  try {
    sessionStorage.removeItem(MARCA)
  } catch {
    // Nada que borrar.
  }
}

export function NuevaContrasenaPage() {
  const { client, loading, session } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation()
  const [tokenHash] = useState(() => new URLSearchParams(search).get('token_hash'))
  const [estado, setEstado] = useState<Estado>(tokenHash ? 'verificando' : 'vencido')

  useEffect(() => {
    if (!tokenHash) return
    let activo = true
    canjearEnlace(client, tokenHash, 'recovery').then(({ data, error }) => {
      if (!activo) return
      // El token es de un solo uso: se quita de la dirección.
      navigate('/recuperar/nueva', { replace: true })
      const usuario = data.user
      const enviado = usuario?.recovery_sent_at ? Date.parse(usuario.recovery_sent_at) : Date.now()
      if (error || !data.session || !usuario || Date.now() - enviado > UNA_HORA) {
        setEstado('vencido')
        return
      }
      guardarMarca(usuario.id, enviado)
      setEstado('listo')
    })
    return () => {
      activo = false
    }
  }, [client, tokenHash, navigate])

  // Sin token en la dirección: solo si es la misma sesión de recuperación y la página se recargó.
  const recargada = !tokenHash && !loading && marcaVigente(session?.user.id)

  if (estado === 'actualizada') return <Actualizada />
  if (estado === 'listo' || recargada)
    return <Formulario alTerminar={() => setEstado('actualizada')} />
  if (estado === 'verificando' || (!tokenHash && loading)) return <Formulario cargando />
  return <EnlaceVencido />
}

function Formulario({
  cargando = false,
  alTerminar,
}: {
  cargando?: boolean
  alTerminar?: () => void
}) {
  const { client } = useAuth()
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [errores, setErrores] = useState<{ contrasena?: string; confirmacion?: string }>({})
  const [aviso, setAviso] = useState<string>()
  const [guardando, setGuardando] = useState(false)
  // Cada intento monta el aviso de nuevo para que vuelva a sacudirse.
  const [intento, setIntento] = useState(0)
  const coinciden = confirmacion.length > 0 && confirmacion === contrasena
  // La verificación en dos pasos de la cuenta, mientras falte escribir el código.
  const [factor, setFactor] = useState<string>()
  const [codigo, setCodigo] = useState('')
  const [errorCodigo, setErrorCodigo] = useState<string>()

  useEffect(() => {
    if (cargando) return
    let vigente = true
    // Si no se puede averiguar, se sabrá al guardar.
    factorActivo(client).then(
      (id) => vigente && setFactor(id),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, cargando])

  function avisar({ en, texto }: FallaContrasena) {
    setGuardando(false)
    if (en === 'codigo') {
      setCodigo('')
      setErrorCodigo(texto)
    } else if (en === 'contrasena') setErrores({ contrasena: texto })
    else setAviso(texto)
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setIntento((n) => n + 1)
    const encontrados = {
      contrasena: contrasenaValida(contrasena)
        ? undefined
        : 'Tu contraseña todavía no cumple todo lo de abajo.',
      confirmacion: coinciden ? undefined : 'Las contraseñas no coinciden.',
    }
    setErrores(encontrados)
    const incompleto = factor && codigo.length < 6
    setErrorCodigo(incompleto ? 'Escribe los 6 dígitos de tu app de verificación.' : undefined)
    if (encontrados.contrasena || encontrados.confirmacion || incompleto) return

    setGuardando(true)
    setAviso(undefined)
    if (factor) {
      const falla = await comprobarCodigo(client, factor, codigo)
      if (falla) return avisar(falla)
      // Ya quedó comprobado: si la contraseña no sirve, no se vuelve a pedir.
      setFactor(undefined)
    }
    const falla = await guardarContrasena(client, contrasena)
    if (falla) {
      if (falla.faltaCodigo) setFactor(await factorActivo(client).catch(() => undefined))
      return avisar(falla)
    }
    borrarMarca()
    alTerminar?.()
  }

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE}>
      <Encabezado titulo="Crea tu nueva contraseña">
        Elige una contraseña que no hayas usado antes.
      </Encabezado>
      {aviso && (
        <Alert key={intento} type="error" title="No pudimos guardar tu contraseña">
          {aviso}
        </Alert>
      )}
      <form className={f.formulario} onSubmit={guardar} noValidate>
        <PasswordField
          label="Nueva contraseña"
          name="contrasena"
          autoComplete="new-password"
          value={contrasena}
          onChange={(e) => setContrasena(e.target.value)}
          error={errores.contrasena}
          disabled={cargando}
        />
        <ul className={f.reglas} aria-label="Requisitos de la contraseña">
          {REGLAS_CONTRASENA.map((regla) => (
            <li key={regla.id} data-cumple={regla.cumple(contrasena)}>
              {regla.texto}
            </li>
          ))}
        </ul>
        <PasswordField
          label="Confirmar contraseña"
          name="confirmacion"
          autoComplete="new-password"
          value={confirmacion}
          onChange={(e) => setConfirmacion(e.target.value)}
          error={errores.confirmacion}
          success={coinciden ? 'Las contraseñas coinciden.' : undefined}
          disabled={cargando}
        />
        {factor && (
          <div className={f.codigo}>
            <strong>Código de verificación</strong>
            <p>Escribe los 6 dígitos que ves ahora en tu app de verificación.</p>
            <CodeInput value={codigo} onChange={setCodigo} disabled={guardando} />
            {errorCodigo && <p role="alert">{errorCodigo}</p>}
          </div>
        )}
        <Button type="submit" fullWidth loading={guardando || cargando}>
          {guardando ? 'Guardando…' : 'Guardar contraseña'}
        </Button>
      </form>
    </AuthLayout>
  )
}

function Actualizada() {
  const navigate = useNavigate()
  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE} centrado>
      <IconoGrande src={iconoPalomita} />
      <Encabezado titulo="Contraseña actualizada">
        Ya puedes iniciar sesión con tu nueva contraseña. Por seguridad cerramos tus otras sesiones.
      </Encabezado>
      <Button fullWidth onClick={() => navigate('/iniciar-sesion')}>
        Iniciar sesión
      </Button>
    </AuthLayout>
  )
}

function EnlaceVencido() {
  const navigate = useNavigate()
  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE} centrado>
      <IconoGrande src={iconoReloj} />
      <Encabezado titulo="Este enlace venció">
        Por seguridad, los enlaces duran 1 hora y solo se usan una vez. Pide uno nuevo y te lo
        enviamos de inmediato.
      </Encabezado>
      <Button fullWidth onClick={() => navigate('/recuperar')}>
        Pedir un enlace nuevo
      </Button>
      <Link className={f.enlaceFuerte} to="/iniciar-sesion">
        Volver a iniciar sesión
      </Link>
    </AuthLayout>
  )
}
