import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, NavLink, useLocation } from 'react-router'
import {
  Alert,
  AppHeader,
  Button,
  Checkbox,
  TextField,
  PhoneField,
  Select,
} from '@/shared/components'
import avatarVacio from './assets/avatar-grande.svg'
import puntoVerde from './assets/punto-verde.svg'
import { useAuth } from './AuthProvider'
import { aPersona } from './persona'
import { mensajeGeneral } from './errores'
import { CargaArchivos } from '@/features/media'
import { MiReputacion } from '@/features/reviews'
import { fotoChica, urlPublica } from '@/shared/lib/archivos'
import { aInternacional, leerTelefono, numeroCompleto } from '@/shared/lib/telefono'
import { MENU_CUENTA, NAVEGACION } from './menuCuenta'
import styles from './Perfil.module.css'

// RF-009 · Ver y editar el perfil personal: nombre, apellidos, teléfono, fecha de nacimiento,
// idioma, tipo de evento favorito y cómo recibir avisos.
// Figma: "Mi perfil · edición" y "Mi perfil · cambios guardados".

/** Mismos nombres que usa `events.type`. */
const TIPOS_DE_EVENTO = ['XV años', 'Boda', 'Cumpleaños', 'Bautizo', 'Otro']

/** Canales de avisos que elige la persona (tabla `notification_preferences`). */
const CANALES = [
  { id: 'email', texto: 'Correo electrónico · reservas, pagos y recordatorios', porDefecto: true },
  { id: 'push', texto: 'Notificaciones push · en tu celular o navegador', porDefecto: true },
  { id: 'sms', texto: 'SMS · solo avisos urgentes de tus reservas', porDefecto: false },
] as const
type Canal = (typeof CANALES)[number]['id']
/** Cada canal se aplica a estas categorías; las promociones se eligen aparte (bloque B4). */
const CATEGORIAS = ['reservas', 'mensajes', 'sistema'] as const

type Perfil = {
  full_name: string | null
  last_name: string | null
  phone: string | null
  phone_verified_at: string | null
  birth_date: string | null
  avatar_url: string | null
  favorite_event_type: string | null
}

type Avisos = Record<Canal, boolean>

type Formulario = {
  nombre: string
  apellidos: string
  telefono: string
  nacimiento: string
  tipo: string | null
  avisos: Avisos
}

const AVISOS_POR_DEFECTO = Object.fromEntries(CANALES.map((c) => [c.id, c.porDefecto])) as Avisos

function aFormulario(p: Perfil, avisos: Avisos): Formulario {
  return {
    nombre: p.full_name ?? '',
    apellidos: p.last_name ?? '',
    telefono: p.phone ?? '',
    nacimiento: p.birth_date ?? '',
    tipo: p.favorite_event_type,
    avisos,
  }
}

/** Un canal está activo si no hay preferencias guardadas (se usa el valor por defecto) o si alguna lo está. */
function leerAvisos(filas: { channel: string; enabled: boolean }[]): Avisos {
  const avisos = { ...AVISOS_POR_DEFECTO }
  for (const c of CANALES) {
    const delCanal = filas.filter((f) => f.channel === c.id)
    if (delCanal.length) avisos[c.id] = delCanal.some((f) => f.enabled)
  }
  return avisos
}

const mismo = (a: Formulario, b: Formulario) => JSON.stringify(a) === JSON.stringify(b)

/** Fecha de nacimiento razonable: no en el futuro y después de 1900. */
function nacimientoValido(valor: string): boolean {
  if (!valor) return true
  const fecha = Date.parse(valor)
  return !Number.isNaN(fecha) && valor >= '1900-01-01' && fecha <= Date.now()
}

/** Teléfono completo para su país (o vacío: es opcional). */
function telefonoValido(valor: string): boolean {
  const tel = leerTelefono(valor)
  return !tel.numero || numeroCompleto(tel)
}

/**
 * Lo que se guarda: formato internacional, o nada si se dejó vacío. Si es el mismo número que ya
 * estaba (aunque guardado en otro formato, como "311 555 0123"), se deja tal cual para no perder
 * su verificación.
 */
function telefonoParaGuardar(valor: string, guardado: string | null | undefined): string | null {
  const tel = leerTelefono(valor)
  if (!tel.numero) return null
  const nuevo = aInternacional(tel)
  return guardado && aInternacional(leerTelefono(guardado)) === nuevo ? guardado : nuevo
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
  const { client, actualizarPersona } = useAuth()
  const [perfil, setPerfil] = useState<Perfil>()
  const [guardado, setGuardado] = useState<Formulario>()
  const [datos, setDatos] = useState<Formulario>(() =>
    aFormulario(
      {
        full_name: null,
        last_name: null,
        phone: null,
        phone_verified_at: null,
        birth_date: null,
        avatar_url: null,
        favorite_event_type: null,
      },
      AVISOS_POR_DEFECTO,
    ),
  )
  const [errores, setErrores] = useState<{
    nombre?: string
    telefono?: string
    nacimiento?: string
  }>({})
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'guardando' | 'guardado'>('cargando')
  const [aviso, setAviso] = useState<string>()
  // Cada intento de guardar monta el aviso de error de nuevo para que vuelva a sacudirse.
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let activo = true
    Promise.all([
      client
        .from('profiles')
        .select(
          'full_name, last_name, phone, phone_verified_at, birth_date, avatar_url, favorite_event_type',
        )
        .eq('id', usuarioId)
        .single(),
      client.from('notification_preferences').select('channel, enabled').eq('user_id', usuarioId),
    ]).then(([perfilR, avisosR]) => {
      if (!activo) return
      if (perfilR.error || !perfilR.data) {
        setAviso(mensajeGeneral(perfilR.error))
        setEstado('listo')
        return
      }
      const p = perfilR.data as Perfil
      const form = aFormulario(
        p,
        leerAvisos((avisosR.data ?? []) as { channel: string; enabled: boolean }[]),
      )
      setPerfil(p)
      setGuardado(form)
      setDatos(form)
      setEstado('listo')
    })
    return () => {
      activo = false
    }
  }, [client, usuarioId])

  // "Configurar notificaciones" de la campana (`/cuenta#avisos`) baja a los avisos al terminar de cargar.
  const { hash } = useLocation()
  const cargando = estado === 'cargando'
  useEffect(() => {
    if (cargando || hash !== '#avisos') return
    document.getElementById('avisos')?.scrollIntoView?.({ behavior: 'instant', block: 'center' })
  }, [cargando, hash])

  const sinCambios = guardado !== undefined && mismo(datos, guardado)

  const cambiar = (cambio: Partial<Formulario>) => {
    setDatos((d) => ({ ...d, ...cambio }))
    if (estado === 'guardado') setEstado('listo')
  }

  /** Foto de perfil nueva (RF-009): ya subida a `publico/usuarios/<id>/`, se guarda su enlace. */
  async function cambiarFoto(ruta: string) {
    const url = urlPublica(client, ruta)
    const { error } = await client.from('profiles').update({ avatar_url: url }).eq('id', usuarioId)
    if (error) {
      setAviso('No pudimos guardar tu foto. Inténtalo de nuevo.')
      return
    }
    setPerfil((p) => (p ? { ...p, avatar_url: url } : p))
    actualizarPersona({ foto: url })
  }

  async function guardar(e: FormEvent) {
    e.preventDefault()
    setIntento((n) => n + 1)
    const encontrados = {
      nombre: datos.nombre.trim().length < 2 ? 'Escribe tu nombre.' : undefined,
      telefono: telefonoValido(datos.telefono)
        ? undefined
        : `El número de ${leerTelefono(datos.telefono).pais.nombre} lleva ${leerTelefono(datos.telefono).pais.digitos} dígitos.`,
      nacimiento: nacimientoValido(datos.nacimiento)
        ? undefined
        : 'Revisa la fecha: no puede ser en el futuro.',
    }
    setErrores(encontrados)
    if (encontrados.nombre || encontrados.telefono || encontrados.nacimiento) return

    setEstado('guardando')
    setAviso(undefined)
    const cambios = {
      full_name: datos.nombre.trim(),
      last_name: datos.apellidos.trim() || null,
      phone: telefonoParaGuardar(datos.telefono, perfil?.phone),
      birth_date: datos.nacimiento || null,
      favorite_event_type: datos.tipo,
    }
    const [perfilR, avisosR] = await Promise.all([
      client.from('profiles').update(cambios).eq('id', usuarioId),
      client.from('notification_preferences').upsert(
        CANALES.flatMap((c) =>
          CATEGORIAS.map((categoria) => ({
            user_id: usuarioId,
            category: categoria,
            channel: c.id,
            enabled: datos.avisos[c.id],
          })),
        ),
        { onConflict: 'user_id,category,channel' },
      ),
    ])
    const error = perfilR.error ?? avisosR.error
    if (error) {
      setAviso(mensajeGeneral(error))
      setEstado('listo')
      return
    }
    // Si cambió el teléfono, la base le quita la verificación (RF-005).
    const nuevoPerfil: Perfil = {
      ...perfil!,
      ...cambios,
      phone_verified_at:
        cambios.phone === perfil?.phone ? (perfil?.phone_verified_at ?? null) : null,
    }
    const form = aFormulario(nuevoPerfil, datos.avisos)
    setPerfil(nuevoPerfil)
    actualizarPersona({ nombre: aPersona(usuarioId, nuevoPerfil).nombre })
    setGuardado(form)
    setDatos(form)
    setEstado('guardado')
  }

  // El teléfono se muestra como verificado solo si es el mismo que se verificó (RF-005, bloque B8).
  const telefonoVerificado =
    Boolean(perfil?.phone_verified_at) && datos.telefono === (perfil?.phone ?? '')

  return (
    <div className={styles.pagina}>
      <AppHeader links={NAVEGACION} celular={{ titulo: 'Mi perfil' }} />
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
              <Alert
                type="success"
                title="Cambios guardados"
                duracion={5000}
                onCerrar={() => setEstado((e) => (e === 'guardado' ? 'listo' : e))}
              >
                Actualizamos tu perfil.
              </Alert>
            </div>
          )}

          <header className={styles.encabezado}>
            <h1>Mi perfil</h1>
            <p>Los proveedores ven tu nombre cuando apartas. Tu teléfono y tu correo, nunca.</p>
          </header>

          {aviso && (
            <Alert key={intento} type="error" title="No pudimos cargar o guardar tu perfil">
              {aviso}
            </Alert>
          )}

          <section className={styles.foto} aria-label="Foto de perfil">
            <img
              src={perfil?.avatar_url ? fotoChica(perfil.avatar_url) : avatarVacio}
              alt=""
              width={96}
              height={96}
              className={styles.avatar}
            />
            <div className={styles.fotoAcciones}>
              <CargaArchivos
                compacto
                cubeta="publico"
                carpeta={`usuarios/${usuarioId}`}
                tipo="foto"
                textoBoton="Cambiar foto"
                disabled={estado === 'cargando'}
                onSubido={(ruta) => void cambiarFoto(ruta)}
              />
              <p>JPG, PNG o WebP, hasta 10 MB. La achicamos para que cargue rápido.</p>
            </div>
          </section>

          <MiReputacion />

          <hr className={styles.divisor} />

          <form className={styles.formulario} onSubmit={guardar} noValidate>
            <h2>Datos personales</h2>
            <div className={styles.fila}>
              <TextField
                label="Nombre(s)"
                name="nombre"
                autoComplete="given-name"
                value={datos.nombre}
                onChange={(e) => cambiar({ nombre: e.target.value })}
                error={errores.nombre}
                disabled={estado === 'cargando'}
              />
              <TextField
                label="Apellidos"
                name="apellidos"
                autoComplete="family-name"
                value={datos.apellidos}
                onChange={(e) => cambiar({ apellidos: e.target.value })}
                disabled={estado === 'cargando'}
              />
            </div>
            <div className={styles.fila}>
              <PhoneField
                label="Teléfono"
                autoComplete="tel"
                value={datos.telefono}
                onChange={(valor) => cambiar({ telefono: valor })}
                error={errores.telefono}
                disabled={estado === 'cargando'}
                trailing={telefonoVerificado ? <Verificado /> : undefined}
              />
              <TextField
                label="Fecha de nacimiento (opcional)"
                name="nacimiento"
                type="date"
                autoComplete="bday"
                min="1900-01-01"
                value={datos.nacimiento}
                onChange={(e) => cambiar({ nacimiento: e.target.value })}
                error={errores.nacimiento}
                disabled={estado === 'cargando'}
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
                <Select
                  id="idioma"
                  value="es-MX"
                  options={[{ value: 'es-MX', label: 'Español (México)' }]}
                  onChange={() => undefined}
                />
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

            <fieldset id="avisos" className={styles.avisos}>
              <legend>Cómo quieres recibir tus avisos</legend>
              {CANALES.map((c) => (
                <Checkbox
                  key={c.id}
                  name={`aviso-${c.id}`}
                  checked={datos.avisos[c.id]}
                  onChange={(e) =>
                    cambiar({ avisos: { ...datos.avisos, [c.id]: e.target.checked } })
                  }
                  disabled={estado === 'cargando'}
                >
                  {c.texto}
                </Checkbox>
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
                  if (guardado) setDatos(guardado)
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
