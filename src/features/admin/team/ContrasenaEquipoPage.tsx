import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import {
  comprobarCodigo,
  factorActivo,
  guardarContrasena,
} from '@/features/auth/cambiar-contrasena'
import { mensajeGeneral } from '@/features/auth/errores'
import { iniciarSesion } from '@/features/auth/iniciar-sesion'
import { REGLAS_CONTRASENA, contrasenaValida } from '@/features/auth/validacion'
import logo from '@/shared/assets/img/logo-tinta.png'
import { Alert, Button, CodeInput, PasswordField } from '@/shared/components'
import { useCierrePorInactividad } from './inactividad'
import { SinPanel } from './SinPanel'
import { usePanel } from './usePanel'
import f from '@/features/auth/formularios.module.css'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-007 y RF-008 · Cambiar la contraseña de una cuenta del equipo desde "Mi cuenta" del
// panel. Con la sesión abierta no basta: se vuelve a entrar con la contraseña actual (Supabase pide una
// sesión reciente) y con el código de dos pasos. Va fuera del marco del panel porque ese, al cambiar
// la sesión, se vuelve a cargar.

type Errores = { actual?: string; nueva?: string; confirmacion?: string; codigo?: string }

export function ContrasenaEquipoPage() {
  const { client } = useAuth()
  const { cargandoSesion, session, permisos } = usePanel()
  const navigate = useNavigate()
  useCierrePorInactividad(client, session, !!permisos)
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [codigo, setCodigo] = useState('')
  // Lo que ya se comprobó no se vuelve a pedir si algo más falla.
  const [actualLista, setActualLista] = useState(false)
  const [codigoListo, setCodigoListo] = useState(false)
  const [errores, setErrores] = useState<Errores>({})
  const [aviso, setAviso] = useState<string>()
  const [guardando, setGuardando] = useState(false)
  const [terminado, setTerminado] = useState(false)
  const coinciden = confirmacion.length > 0 && confirmacion === nueva

  if (!cargandoSesion && !session && !guardando && !terminado)
    return <Navigate to="/iniciar-sesion" replace state={{ desde: '/admin/contrasena' }} />
  if (permisos === null) return <SinPanel />

  async function cambiar(): Promise<Errores | string | undefined> {
    if (!actualLista) {
      const r = await iniciarSesion(client, session?.user.email ?? '', actual)
      if (!r.ok) {
        if (r.code === 'invalid_credentials') return { actual: 'Esa no es tu contraseña actual.' }
        if (r.code === 'cuenta_bloqueada')
          return 'Hubo 5 intentos fallidos. Espera 15 minutos y vuelve a intentarlo.'
        return mensajeGeneral({ code: r.code, status: 'status' in r ? r.status : undefined })
      }
      setActualLista(true)
    }
    if (!codigoListo) {
      const factor = await factorActivo(client)
      if (!factor) return 'Primero activa la verificación en dos pasos en el panel.'
      const falla = await comprobarCodigo(client, factor, codigo)
      if (falla) {
        setCodigo('')
        return falla.en === 'codigo' ? { codigo: falla.texto } : falla.texto
      }
      setCodigoListo(true)
    }
    const falla = await guardarContrasena(client, nueva)
    if (!falla) return
    if (falla.faltaCodigo) setCodigoListo(false)
    return falla.en === 'contrasena'
      ? { nueva: falla.texto }
      : falla.en === 'codigo'
        ? { codigo: falla.texto }
        : falla.texto
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const encontrados: Errores = {
      actual: actual ? undefined : 'Escribe tu contraseña actual.',
      nueva: contrasenaValida(nueva) ? undefined : 'Todavía no cumple todo lo de abajo.',
      confirmacion: coinciden ? undefined : 'Las contraseñas no coinciden.',
      codigo:
        codigoListo || codigo.length === 6
          ? undefined
          : 'Escribe los 6 dígitos de tu app de verificación.',
    }
    setErrores(encontrados)
    setAviso(undefined)
    if (Object.values(encontrados).some(Boolean)) return
    setGuardando(true)
    const falla = await cambiar().catch((error) => mensajeGeneral(error))
    if (!falla) setTerminado(true)
    else if (typeof falla === 'string') setAviso(falla)
    else setErrores(falla)
    setGuardando(false)
  }

  return (
    <div className={s.bienvenida}>
      <img src={logo} alt="ORGANICE" width={156} height={52} />
      <div className={s.tarjetaBienvenida}>
        {terminado ? (
          <>
            <h1>Contraseña actualizada</h1>
            <p className={s.atenuado}>
              Por seguridad cerramos todas tus sesiones. Entra con tu contraseña nueva.
            </p>
            <Button fullWidth onClick={() => navigate('/iniciar-sesion')}>
              Iniciar sesión
            </Button>
          </>
        ) : (
          <form onSubmit={enviar} className={s.formBienvenida} noValidate>
            <h1>Cambia tu contraseña</h1>
            <p className={s.atenuado}>
              Al guardarla se cierran todas tus sesiones y entras con la nueva.
            </p>
            {aviso && <Alert type="error" title={aviso} />}
            <PasswordField
              label="Contraseña actual"
              autoComplete="current-password"
              value={actual}
              onChange={(e) => setActual(e.target.value)}
              error={errores.actual}
              disabled={actualLista}
            />
            <PasswordField
              label="Nueva contraseña"
              autoComplete="new-password"
              value={nueva}
              onChange={(e) => setNueva(e.target.value)}
              error={errores.nueva}
            />
            <ul className={f.reglas} aria-label="Requisitos de la contraseña">
              {REGLAS_CONTRASENA.map((regla) => (
                <li key={regla.id} data-cumple={regla.cumple(nueva)}>
                  {regla.texto}
                </li>
              ))}
            </ul>
            <PasswordField
              label="Confirmar contraseña"
              autoComplete="new-password"
              value={confirmacion}
              onChange={(e) => setConfirmacion(e.target.value)}
              error={errores.confirmacion}
              success={coinciden ? 'Las contraseñas coinciden.' : undefined}
            />
            {!codigoListo && (
              <div className={f.codigo}>
                <strong>Código de verificación</strong>
                <p>Escribe los 6 dígitos que ves ahora en tu app de verificación.</p>
                <CodeInput value={codigo} onChange={setCodigo} disabled={guardando} />
                {errores.codigo && <p role="alert">{errores.codigo}</p>}
              </div>
            )}
            <Button type="submit" fullWidth loading={guardando || !permisos}>
              Guardar contraseña
            </Button>
            <Link to="/admin/inicio" className={s.cancelar}>
              Cancelar
            </Link>
          </form>
        )}
      </div>
    </div>
  )
}
