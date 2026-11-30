import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Alert, Button, PasswordField } from '@/shared/components'
import foto from './assets/foto-recuperar.jpg'
import iconoPalomita from './assets/icono-palomita.svg'
import iconoReloj from './assets/icono-reloj.svg'
import { AuthLayout, Encabezado, IconoGrande } from './AuthLayout'
import { useAuth } from './AuthProvider'
import { mensajeGeneral } from './errores'
import { ENLACE_RECORDASTE } from './enlaces'
import { TarjetaProteccion } from './Tarjetas'
import { contrasenaValida, REGLAS_CONTRASENA } from './validacion'
import f from './formularios.module.css'

// RF-007 · Aquí llega el enlace del correo para recuperar la contraseña.
// Figma: "Recuperar · crear contraseña nueva", "contraseña actualizada" y "enlace vencido".

export function NuevaContrasenaPage() {
  const { loading, session } = useAuth()
  const { search, hash } = useLocation()
  const [actualizada, setActualizada] = useState(false)
  const codigo =
    new URLSearchParams(search).get('error_code') ??
    new URLSearchParams(hash.slice(1)).get('error_code')

  if (actualizada) return <Actualizada />
  // El enlace venció, ya se usó o se abrió sin pasar por el correo.
  if (codigo || (!loading && !session)) return <EnlaceVencido />
  return <Formulario cargando={loading} alTerminar={() => setActualizada(true)} />
}

function Formulario({ cargando, alTerminar }: { cargando: boolean; alTerminar: () => void }) {
  const { client } = useAuth()
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [errores, setErrores] = useState<{ contrasena?: string; confirmacion?: string }>({})
  const [aviso, setAviso] = useState<string>()
  const [guardando, setGuardando] = useState(false)
  const coinciden = confirmacion.length > 0 && confirmacion === contrasena

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const encontrados = {
      contrasena: contrasenaValida(contrasena)
        ? undefined
        : 'Tu contraseña todavía no cumple todo lo de abajo.',
      confirmacion: coinciden ? undefined : 'Las contraseñas no coinciden.',
    }
    setErrores(encontrados)
    if (encontrados.contrasena || encontrados.confirmacion) return

    setGuardando(true)
    setAviso(undefined)
    const { error } = await client.auth.updateUser({ password: contrasena })
    if (error) {
      setGuardando(false)
      if (error.code === 'same_password') {
        setErrores({ contrasena: 'Es la misma contraseña que tenías. Elige una diferente.' })
      } else if (error.code === 'weak_password') {
        setErrores({ contrasena: 'Esa contraseña es muy fácil de adivinar. Elige otra.' })
      } else {
        setAviso(mensajeGeneral(error))
      }
      return
    }
    // Por seguridad se cierran todas las sesiones, incluida esta: se vuelve a entrar con la nueva.
    await client.auth.signOut({ scope: 'global' })
    alTerminar()
  }

  return (
    <AuthLayout foto={foto} tarjeta={<TarjetaProteccion />} enlace={ENLACE_RECORDASTE}>
      <Encabezado titulo="Crea tu nueva contraseña">
        Elige una contraseña que no hayas usado antes.
      </Encabezado>
      {aviso && (
        <Alert type="error" title="No pudimos guardar tu contraseña">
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
        Por seguridad, los enlaces duran 1 hora. Pide uno nuevo y te lo enviamos de inmediato.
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
