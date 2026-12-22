import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Alert, Button, Checkbox, PasswordField, TextField } from '@/shared/components'
import google from '@/shared/assets/icons/google.svg'
import { fotoRegistro as foto } from './assets/fotos'
import { AuthLayout, Encabezado, Separador } from './AuthLayout'
import { esCuentaProveedor, useAuth } from './AuthProvider'
import { mensajeGeneral } from './errores'
import { guardarCorreoPendiente } from './correo-pendiente'
import { esperarVerificacion } from './esperar-verificacion'
import { TarjetaNegocio, TarjetaTestimonio } from './Tarjetas'
import {
  REGLAS_CONTRASENA,
  validarRegistro,
  VERSION_PRIVACIDAD,
  VERSION_TERMINOS,
  type DatosRegistro,
  type ErroresRegistro,
} from './validacion'
import f from './formularios.module.css'

// RF-001 · Registro con correo y contraseña. Figma: "Registro · formulario" y "Registro · con errores".

const VACIO: DatosRegistro = {
  nombre: '',
  correo: '',
  contrasena: '',
  confirmacion: '',
  acepta: false,
}

export function RegistroPage() {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const esProveedor = params.get('tipo') === 'proveedor'

  const [datos, setDatos] = useState(VACIO)
  const [errores, setErrores] = useState<ErroresRegistro>({})
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'info'; titulo: string; texto: string }>()
  const [enviando, setEnviando] = useState(false)
  // Cada intento monta el aviso de nuevo para que vuelva a sacudirse.
  const [intento, setIntento] = useState(0)

  const cambiar = <K extends keyof DatosRegistro>(campo: K, valor: DatosRegistro[K]) => {
    setDatos((d) => ({ ...d, [campo]: valor }))
    // Al corregir un campo, su error desaparece.
    if (errores[campo]) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function enviar(e: FormEvent) {
    e.preventDefault()
    setIntento((n) => n + 1)
    const encontrados = validarRegistro(datos)
    setErrores(encontrados)
    if (Object.keys(encontrados).length) {
      setAviso({
        tipo: 'error',
        titulo: 'Revisa los campos marcados',
        texto: 'Corrige los errores para continuar.',
      })
      return
    }

    setAviso(undefined)
    setEnviando(true)
    const correo = datos.correo.trim().toLowerCase()
    const { data, error } = await client.auth.signUp({
      email: correo,
      password: datos.contrasena,
      options: {
        emailRedirectTo: `${window.location.origin}/verificar-correo/confirmado`,
        // El trigger de registro crea con esto el perfil, el rol y los consentimientos.
        data: {
          full_name: datos.nombre.trim(),
          account_type: esProveedor ? 'proveedor' : 'usuario',
          terms_version: VERSION_TERMINOS,
          privacy_version: VERSION_PRIVACIDAD,
        },
      },
    })
    setEnviando(false)

    if (error) {
      if (error.code === 'weak_password') {
        setErrores({ contrasena: 'Esa contraseña es muy fácil de adivinar. Elige otra.' })
      } else if (error.code === 'email_address_invalid') {
        setErrores({ correo: 'Escribe un correo válido, como ana@gmail.com.' })
      } else {
        setAviso({
          tipo: 'error',
          titulo: 'No pudimos crear tu cuenta',
          texto: mensajeGeneral(error),
        })
      }
      return
    }

    // Con la verificación de correo activa, Supabase no dice si el correo ya existía: devuelve una
    // cuenta sin identidades.
    if (data.user && data.user.identities?.length === 0) {
      setErrores({
        correo: 'Este correo ya tiene una cuenta. Inicia sesión o recupera tu contraseña.',
      })
      setAviso({
        tipo: 'error',
        titulo: 'Revisa los campos marcados',
        texto: 'Corrige los errores para continuar.',
      })
      return
    }

    guardarCorreoPendiente(correo, esProveedor ? 'proveedor' : 'usuario')
    esperarVerificacion(correo, datos.contrasena)
    navigate('/verificar-correo', { state: { correo } })
  }

  const contrasenaConError = Boolean(errores.contrasena)

  // Con sesión abierta, "Registrar mi negocio" sigue con el registro del negocio en la misma cuenta
  // (una cuenta puede organizar fiestas y ser proveedor) en lugar de crear otra.
  if (session && (esProveedor || esCuentaProveedor(session))) {
    return <Navigate to="/proveedor/registro" replace />
  }

  return (
    <AuthLayout
      foto={foto}
      tarjeta={esProveedor ? <TarjetaNegocio /> : <TarjetaTestimonio />}
      enlace={{
        texto: '¿Ya tienes cuenta?',
        etiqueta: 'Inicia sesión',
        // Quien ya tiene cuenta y viene a registrar su negocio vuelve a ese registro al entrar.
        a: esProveedor ? '/iniciar-sesion?desde=/proveedor/registro' : '/iniciar-sesion',
      }}
    >
      <Encabezado titulo={esProveedor ? 'Registra tu negocio' : 'Crea tu cuenta'}>
        {esProveedor
          ? 'Primero crea tu cuenta; después llenas los datos de tu negocio.'
          : 'Es gratis y toma menos de un minuto.'}
      </Encabezado>

      {aviso && (
        <Alert key={intento} type={aviso.tipo} title={aviso.titulo}>
          {aviso.texto}
        </Alert>
      )}

      <Button
        variant="social"
        fullWidth
        icon={<img src={google} alt="" width={20} height={20} />}
        onClick={() =>
          setAviso({
            tipo: 'info',
            titulo: 'Muy pronto podrás entrar con Google',
            texto: 'Por ahora crea tu cuenta con tu correo.',
          })
        }
      >
        Continuar con Google
      </Button>

      <Separador>o con tu correo</Separador>

      <form className={f.formulario} onSubmit={enviar} noValidate>
        <TextField
          label="Nombre completo"
          name="nombre"
          autoComplete="name"
          placeholder="Escribe tu nombre"
          value={datos.nombre}
          onChange={(e) => cambiar('nombre', e.target.value)}
          error={errores.nombre}
        />
        <TextField
          label="Correo electrónico"
          name="correo"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="Escribe tu correo"
          value={datos.correo}
          onChange={(e) => cambiar('correo', e.target.value)}
          error={errores.correo}
        />
        <PasswordField
          label="Contraseña"
          name="contrasena"
          autoComplete="new-password"
          placeholder="Crea una contraseña"
          value={datos.contrasena}
          onChange={(e) => cambiar('contrasena', e.target.value)}
          error={errores.contrasena}
        />
        {contrasenaConError ? (
          <ul className={f.reglas} aria-label="Lo que le falta a tu contraseña">
            {REGLAS_CONTRASENA.map((regla) => (
              <li key={regla.id} data-cumple={regla.cumple(datos.contrasena)}>
                {regla.texto}
              </li>
            ))}
          </ul>
        ) : (
          <p className={f.ayuda}>Mínimo 8 caracteres, con letras y números.</p>
        )}
        <PasswordField
          label="Confirmar contraseña"
          name="confirmacion"
          autoComplete="new-password"
          placeholder="Repite tu contraseña"
          value={datos.confirmacion}
          onChange={(e) => cambiar('confirmacion', e.target.value)}
          error={errores.confirmacion}
        />
        <Checkbox
          name="acepta"
          checked={datos.acepta}
          invalid={Boolean(errores.acepta)}
          onChange={(e) => cambiar('acepta', e.target.checked)}
        >
          <span className={f.legal}>
            Acepto los <Link to="/terminos">Términos y condiciones</Link> y el{' '}
            <Link to="/privacidad">Aviso de privacidad</Link>
          </span>
        </Checkbox>
        {errores.acepta && (
          <p className={f.casillaError} role="alert">
            {errores.acepta}
          </p>
        )}
        <Button type="submit" fullWidth loading={enviando}>
          {enviando ? 'Creando cuenta…' : 'Crear cuenta'}
        </Button>
      </form>
    </AuthLayout>
  )
}
