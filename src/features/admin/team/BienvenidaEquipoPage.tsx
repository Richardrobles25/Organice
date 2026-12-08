import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { canjearEnlace } from '@/features/auth/verificar-enlace'
import { REGLAS_CONTRASENA, contrasenaValida } from '@/features/auth/validacion'
import { Alert, Button, PasswordField } from '@/shared/components'
import logo from '@/shared/assets/img/logo-tinta.png'
import { aceptarInvitacion } from './api'
import { DosPasos } from './DosPasos'
import f from '@/features/auth/formularios.module.css'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-123 · Quien recibe la invitación al equipo llega aquí desde su correo: crea su
// contraseña, activa la verificación en dos pasos y entra al panel. La invitación la acepta la base
// solo con la sesión de ese correo y con los dos pasos activos.

type Paso = 'abriendo' | 'vencido' | 'contrasena' | 'dos_pasos' | 'aceptando'

export function BienvenidaEquipoPage() {
  const { client, session, loading } = useAuth()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token_hash')
  const [paso, setPaso] = useState<Paso>('abriendo')
  const [error, setError] = useState<string>()

  // Canjea el enlace del correo. Sin enlace (por ejemplo, al recargar), sigue con la sesión.
  useEffect(() => {
    if (loading || !token) return
    let vigente = true
    canjearEnlace(client, token, 'invite').then(({ error }) => {
      if (!vigente) return
      if (error && !session) setPaso('vencido')
      else setPaso('contrasena')
    })
    return () => {
      vigente = false
    }
    // Solo al abrir la página.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading])

  async function entrar() {
    setPaso('aceptando')
    try {
      await aceptarInvitacion(client)
      navigate('/admin', { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setPaso('dos_pasos')
    }
  }

  const visible: Paso =
    !token && paso === 'abriendo' && !loading ? (session ? 'contrasena' : 'vencido') : paso

  return (
    <div className={s.bienvenida}>
      <img src={logo} alt="ORGANICE" width={156} height={52} />
      <div className={s.tarjetaBienvenida}>
        {visible === 'abriendo' || visible === 'aceptando' ? (
          <div className={s.cargandoChico} aria-busy="true" />
        ) : visible === 'vencido' ? (
          <>
            <h1>Tu enlace ya no sirve</h1>
            <p className={s.atenuado}>
              Las invitaciones vencen en 24 horas y el enlace se usa una sola vez. Pide otra a quien
              te invitó.
            </p>
          </>
        ) : visible === 'contrasena' ? (
          <CrearContrasena alTerminar={() => setPaso('dos_pasos')} />
        ) : (
          <>
            {error && <Alert type="error" title={error} />}
            <DosPasos alTerminar={() => void entrar()} />
          </>
        )}
      </div>
    </div>
  )
}

function CrearContrasena({ alTerminar }: { alTerminar: () => void }) {
  const { client } = useAuth()
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [error, setError] = useState<string>()
  const [guardando, setGuardando] = useState(false)
  const coinciden = confirmacion.length > 0 && confirmacion === contrasena

  async function guardar(e: FormEvent) {
    e.preventDefault()
    if (!contrasenaValida(contrasena)) {
      setError('Tu contraseña todavía no cumple todo lo de abajo.')
      return
    }
    if (!coinciden) {
      setError('Las contraseñas no coinciden.')
      return
    }
    setGuardando(true)
    const { error } = await client.auth.updateUser({ password: contrasena })
    setGuardando(false)
    if (error) {
      setError(
        error.code === 'weak_password'
          ? 'Esa contraseña es muy fácil de adivinar. Elige otra.'
          : 'No pudimos guardar tu contraseña. Inténtalo otra vez.',
      )
      return
    }
    alTerminar()
  }

  return (
    <form onSubmit={guardar} className={s.formBienvenida} noValidate>
      <h1>Te damos la bienvenida al equipo</h1>
      <p className={s.atenuado}>
        Esta cuenta es solo para trabajar en el panel. Primero crea tu contraseña; después activas
        la verificación en dos pasos.
      </p>
      {error && <Alert type="error" title={error} />}
      <PasswordField
        label="Contraseña"
        autoComplete="new-password"
        value={contrasena}
        onChange={(e) => setContrasena(e.target.value)}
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
        autoComplete="new-password"
        value={confirmacion}
        onChange={(e) => setConfirmacion(e.target.value)}
        success={coinciden ? 'Las contraseñas coinciden.' : undefined}
      />
      <Button type="submit" fullWidth loading={guardando}>
        Guardar y seguir
      </Button>
    </form>
  )
}
