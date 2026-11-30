import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, NavLink, useLocation } from 'react-router'
import { Alert, AppHeader, Button, TextField } from '@/shared/components'
import avatarVacio from './assets/avatar-grande.svg'
import puntoVerde from './assets/punto-verde.svg'
import { useAuth } from './AuthProvider'
import { mensajeGeneral } from './errores'
import styles from './Perfil.module.css'

// RF-009 · Ver y editar el perfil personal. Figma: "Mi perfil · edición" y "Mi perfil · cambios guardados".

/** Mismos nombres que usa `events.type`. */
const TIPOS_DE_EVENTO = ['XV años', 'Boda', 'Cumpleaños', 'Bautizo', 'Otro']

const MENU_CUENTA = [
  { etiqueta: 'Mi perfil', a: '/cuenta' },
  { etiqueta: 'Mis eventos', a: '/cuenta/eventos' },
  { etiqueta: 'Mis reservas', a: '/reservas' },
  { etiqueta: 'Favoritos', a: '/favoritos' },
  { etiqueta: 'Mensajes', a: '/mensajes' },
  { etiqueta: 'Mis facturas', a: '/cuenta/facturas' },
  { etiqueta: 'Seguridad', a: '/cuenta/seguridad' },
  { etiqueta: 'Notificaciones', a: '/cuenta/notificaciones' },
  { etiqueta: 'Privacidad', a: '/cuenta/privacidad' },
]

const NAVEGACION = [
  { label: 'Explorar', href: '/' },
  { label: 'Armar mi fiesta', href: '/armar' },
  { label: 'Mis reservas', href: '/reservas' },
  { label: 'Mensajes', href: '/mensajes' },
]

type Perfil = {
  full_name: string | null
  phone: string | null
  phone_verified_at: string | null
  avatar_url: string | null
  favorite_event_type: string | null
}

type Formulario = { nombre: string; telefono: string; tipo: string | null }

function aFormulario(p: Perfil): Formulario {
  return { nombre: p.full_name ?? '', telefono: p.phone ?? '', tipo: p.favorite_event_type }
}

/** Acepta 10 dígitos de México, con o sin +52, espacios o guiones. */
function telefonoValido(valor: string): boolean {
  const digitos = valor.replace(/\D/g, '').replace(/^52(?=\d{10}$)/, '')
  return digitos.length === 10
}

export function PerfilPage() {
  const { loading, session } = useAuth()
  const location = useLocation()
  if (loading) return null
  if (!session)
    return <Navigate to="/iniciar-sesion" replace state={{ desde: location.pathname }} />
  return (
    <Perfil
      usuarioId={session.user.id}
      correo={session.user.email ?? ''}
      correoVerificado={Boolean(session.user.email_confirmed_at)}
    />
  )
}

function Perfil({
  usuarioId,
  correo,
  correoVerificado,
}: {
  usuarioId: string
  correo: string
  correoVerificado: boolean
}) {
  const { client } = useAuth()
  const [guardado, setGuardado] = useState<Perfil>()
  const [datos, setDatos] = useState<Formulario>({ nombre: '', telefono: '', tipo: null })
  const [errores, setErrores] = useState<{ nombre?: string; telefono?: string }>({})
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'guardando' | 'guardado'>('cargando')
  const [aviso, setAviso] = useState<string>()

  useEffect(() => {
    let activo = true
    client
      .from('profiles')
      .select('full_name, phone, phone_verified_at, avatar_url, favorite_event_type')
      .eq('id', usuarioId)
      .single()
      .then(({ data, error }) => {
        if (!activo) return
        if (error || !data) {
          setAviso(mensajeGeneral(error))
          setEstado('listo')
          return
        }
        setGuardado(data as Perfil)
        setDatos(aFormulario(data as Perfil))
        setEstado('listo')
      })
    return () => {
      activo = false
    }
  }, [client, usuarioId])

  const sinCambios =
    guardado !== undefined &&
    datos.nombre === (guardado.full_name ?? '') &&
    datos.telefono === (guardado.phone ?? '') &&
    datos.tipo === guardado.favorite_event_type

  const cambiar = (cambio: Partial<Formulario>) => {
    setDatos((d) => ({ ...d, ...cambio }))
    if (estado === 'guardado') setEstado('listo')
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    const encontrados = {
      nombre: datos.nombre.trim().length < 2 ? 'Escribe tu nombre completo.' : undefined,
      telefono:
        datos.telefono.trim() && !telefonoValido(datos.telefono)
          ? 'Escribe un teléfono de 10 dígitos, como 311 555 0123.'
          : undefined,
    }
    setErrores(encontrados)
    if (encontrados.nombre || encontrados.telefono) return

    setEstado('guardando')
    setAviso(undefined)
    const cambios = {
      full_name: datos.nombre.trim(),
      phone: datos.telefono.trim() || null,
      favorite_event_type: datos.tipo,
    }
    const { error } = await client.from('profiles').update(cambios).eq('id', usuarioId)
    if (error) {
      setAviso(mensajeGeneral(error))
      setEstado('listo')
      return
    }
    const nuevo = { ...guardado!, ...cambios }
    setGuardado(nuevo)
    setDatos(aFormulario(nuevo))
    setEstado('guardado')
  }

  // El teléfono se muestra como verificado solo si es el mismo que se verificó (RF-005, bloque B8).
  const telefonoVerificado =
    Boolean(guardado?.phone_verified_at) && datos.telefono === (guardado?.phone ?? '')

  return (
    <div className={styles.pagina}>
      <AppHeader links={NAVEGACION} />
      <div className={styles.cuerpo}>
        <nav className={styles.menu} aria-label="Mi cuenta">
          {MENU_CUENTA.map((op) => (
            <NavLink key={op.a} to={op.a} end>
              {op.etiqueta}
            </NavLink>
          ))}
        </nav>

        <main className={styles.contenido}>
          {estado === 'guardado' && (
            <div className={styles.toast}>
              <Alert type="success" title="Cambios guardados">
                Actualizamos tu perfil.
              </Alert>
            </div>
          )}

          <header className={styles.encabezado}>
            <h1>Mi perfil</h1>
            <p>Estos datos los ven los proveedores cuando apartas una fecha.</p>
          </header>

          {aviso && (
            <Alert type="error" title="No pudimos cargar o guardar tu perfil">
              {aviso}
            </Alert>
          )}

          <section className={styles.foto} aria-label="Foto de perfil">
            <img
              src={guardado?.avatar_url || avatarVacio}
              alt=""
              width={96}
              height={96}
              className={styles.avatar}
            />
            <div className={styles.fotoAcciones}>
              {/* Subir fotos necesita los permisos de archivos (Storage), que aún no existen. */}
              <Button variant="secondary" disabled>
                Cambiar foto
              </Button>
              <p>JPG o PNG, máximo 5 MB. Muy pronto podrás subir tu foto.</p>
            </div>
          </section>

          <hr className={styles.divisor} />

          <form className={styles.formulario} onSubmit={guardar} noValidate>
            <h2>Datos personales</h2>
            <div className={styles.fila}>
              <TextField
                label="Nombre completo"
                name="nombre"
                autoComplete="name"
                value={datos.nombre}
                onChange={(e) => cambiar({ nombre: e.target.value })}
                error={errores.nombre}
                disabled={estado === 'cargando'}
              />
              <TextField
                label="Teléfono"
                name="telefono"
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="311 555 0123"
                value={datos.telefono}
                onChange={(e) => cambiar({ telefono: e.target.value })}
                error={errores.telefono}
                disabled={estado === 'cargando'}
                trailing={telefonoVerificado ? <Verificado /> : undefined}
              />
            </div>
            <div className={styles.fila}>
              <div>
                <TextField
                  label="Correo electrónico"
                  name="correo"
                  type="email"
                  value={correo}
                  readOnly
                  disabled
                  trailing={correoVerificado ? <Verificado /> : undefined}
                />
                <p className={styles.nota}>Para cambiar tu correo ve a Seguridad.</p>
              </div>
              <div className={styles.campoSelect}>
                <label htmlFor="idioma">Idioma</label>
                <select id="idioma" name="idioma" defaultValue="es-MX">
                  <option value="es-MX">Español (México)</option>
                </select>
              </div>
            </div>

            <hr className={styles.divisor} />

            <h2>Preferencias</h2>
            <fieldset className={styles.chips}>
              <legend>Tipo de evento que organizas más seguido</legend>
              {TIPOS_DE_EVENTO.map((tipo) => (
                <button
                  key={tipo}
                  type="button"
                  aria-pressed={datos.tipo === tipo}
                  onClick={() => cambiar({ tipo: datos.tipo === tipo ? null : tipo })}
                  disabled={estado === 'cargando'}
                >
                  {tipo}
                </button>
              ))}
            </fieldset>

            <div className={styles.acciones}>
              <Button
                type="submit"
                loading={estado === 'guardando'}
                disabled={estado === 'cargando' || sinCambios}
              >
                {estado === 'guardado' ? 'Guardado ✓' : 'Guardar cambios'}
              </Button>
              <Button
                variant="secondary"
                disabled={sinCambios || estado === 'cargando'}
                onClick={() => {
                  if (guardado) setDatos(aFormulario(guardado))
                  setErrores({})
                }}
              >
                Cancelar
              </Button>
            </div>
          </form>
        </main>
      </div>
    </div>
  )
}

function Verificado() {
  return (
    <span className={styles.verificado}>
      <img src={puntoVerde} alt="" width={8} height={8} />
      Verificado
    </span>
  )
}
