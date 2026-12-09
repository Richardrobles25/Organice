import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, NavLink, useLocation } from 'react-router'
import { Alert, AppHeader, Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { useAuth } from './AuthProvider'
import { MENU_CUENTA, NAVEGACION } from './menuCuenta'
import styles from './Perfil.module.css'

// Pieza 1.11 · RF-109 · Mi cuenta · Privacidad: la persona pide ver, corregir o borrar sus datos, o
// que no se usen para promociones (derechos ARCO). La solicitud le llega al equipo en el panel
// (Clientes · Privacidad) y la ley da 20 días hábiles para responder.

type Derecho = 'acceso' | 'rectificacion' | 'cancelacion' | 'oposicion'

const DERECHOS: { id: Derecho; nombre: string; que: string }[] = [
  {
    id: 'acceso',
    nombre: 'Ver mis datos',
    que: 'Te mandamos una copia de los datos que tenemos de ti.',
  },
  {
    id: 'rectificacion',
    nombre: 'Corregir mis datos',
    que: 'Dinos qué dato está mal y cuál es el correcto.',
  },
  {
    id: 'cancelacion',
    nombre: 'Borrar mis datos',
    que: 'Borramos tus datos personales y cerramos tu cuenta. Tus pagos se guardan sin tu nombre, como pide la ley.',
  },
  {
    id: 'oposicion',
    nombre: 'No usar mis datos para promociones',
    que: 'Dejamos de mandarte promociones por todos los medios.',
  },
]

const ESTADO: Record<string, string> = {
  abierta: 'Recibida',
  en_proceso: 'En proceso',
  resuelta: 'Respondida',
  rechazada: 'Rechazada',
}

const NOMBRE: Record<string, string> = {
  acceso: 'Ver mis datos',
  portabilidad: 'Ver mis datos',
  rectificacion: 'Corregir mis datos',
  cancelacion: 'Borrar mis datos',
  eliminacion: 'Borrar mis datos',
  oposicion: 'No usar mis datos para promociones',
}

type Solicitud = {
  id: string
  type: string
  status: string
  details: string | null
  due_on: string | null
  response: string | null
  created_at: string
  resolved_at: string | null
}

export function PrivacidadCuentaPage() {
  const { client, session, loading } = useAuth()
  const location = useLocation()
  const cuenta = session?.user.id
  const [lista, setLista] = useState<Solicitud[]>()
  const [derecho, setDerecho] = useState<Derecho>('acceso')
  const [detalle, setDetalle] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string }>()
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!cuenta) return
    let vigente = true
    client
      .from('privacy_requests')
      .select('id, type, status, details, due_on, response, created_at, resolved_at')
      .eq('profile_id', cuenta)
      .order('created_at', { ascending: false })
      .then(({ data }) => vigente && setLista((data ?? []) as Solicitud[]))
    return () => {
      vigente = false
    }
  }, [client, cuenta, version])

  if (!loading && !session)
    return <Navigate to="/iniciar-sesion" replace state={{ desde: location.pathname }} />

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (!cuenta) return
    setEnviando(true)
    setAviso(undefined)
    const { error } = await client
      .from('privacy_requests')
      .insert({ profile_id: cuenta, type: derecho, details: detalle.trim() })
    setEnviando(false)
    if (error) {
      setAviso({ tipo: 'error', texto: 'No pudimos mandar tu solicitud. Inténtalo de nuevo.' })
      return
    }
    setDetalle('')
    setAviso({
      tipo: 'success',
      texto: 'Recibimos tu solicitud. Te respondemos en máximo 20 días hábiles.',
    })
    setVersion((n) => n + 1)
  }

  const elegido = DERECHOS.find((d) => d.id === derecho)!

  return (
    <div className={styles.pagina}>
      <AppHeader links={NAVEGACION} celular={{ titulo: 'Privacidad' }} />
      <div className={styles.cuerpo}>
        <nav className={styles.menu} aria-label="Mi cuenta">
          {MENU_CUENTA.map((op) => (
            <NavLink key={op.a} to={op.a} end>
              {op.etiqueta}
            </NavLink>
          ))}
        </nav>

        <main className={styles.contenido}>
          <header className={styles.encabezado}>
            <h1>Privacidad</h1>
            <p>
              Pide ver, corregir o borrar tus datos personales. Te respondemos en máximo 20 días
              hábiles. Lee el <Link to="/privacidad">aviso de privacidad</Link>.
            </p>
          </header>

          {aviso && <Alert type={aviso.tipo} title={aviso.texto} />}

          <form className={styles.formulario} onSubmit={(e) => void enviar(e)}>
            <h2>Nueva solicitud</h2>
            <div className={styles.campoSelect}>
              <label htmlFor="derecho">Qué quieres hacer</label>
              <select
                id="derecho"
                value={derecho}
                onChange={(e) => setDerecho(e.target.value as Derecho)}
              >
                {DERECHOS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                  </option>
                ))}
              </select>
              <p className={styles.nota}>{elegido.que}</p>
            </div>
            <label className={styles.campoArea}>
              Cuéntanos qué necesitas
              <textarea
                value={detalle}
                maxLength={1000}
                placeholder={
                  derecho === 'rectificacion'
                    ? 'Como “Mi apellido es Torres, no Torrez”'
                    : 'Escribe aquí tu solicitud'
                }
                onChange={(e) => setDetalle(e.target.value)}
              />
            </label>
            <div className={styles.acciones}>
              <Button type="submit" loading={enviando} disabled={detalle.trim().length < 10}>
                Mandar solicitud
              </Button>
            </div>
          </form>

          {lista && lista.length > 0 && (
            <section className={styles.formulario} aria-labelledby="mis-solicitudes">
              <h2 id="mis-solicitudes">Mis solicitudes</h2>
              <ul className={styles.solicitudes}>
                {lista.map((s) => (
                  <li key={s.id} className={styles.solicitud}>
                    <header>
                      <strong>{NOMBRE[s.type] ?? s.type}</strong>
                      <span>{ESTADO[s.status] ?? s.status}</span>
                    </header>
                    <small>
                      La mandaste el {formatDate(s.created_at)}
                      {s.status === 'abierta' || s.status === 'en_proceso'
                        ? s.due_on
                          ? `. Te respondemos a más tardar el ${formatDate(s.due_on)}.`
                          : '.'
                        : s.resolved_at
                          ? `. Respondida el ${formatDate(s.resolved_at)}.`
                          : '.'}
                    </small>
                    {s.response && <p>{s.response}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
