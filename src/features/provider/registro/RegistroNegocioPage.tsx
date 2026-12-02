import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField } from '@/shared/components'
import { MEXICO_TIME_ZONES, type MexicoTimeZone } from '@/shared/lib/formato'
import logo from '@/shared/assets/img/logo-tinta.png'
import foto from '@/features/auth/assets/foto-verificar.jpg'
import { guardarNegocio, leerMiNegocio, type Negocio } from './api'
import { CATEGORIAS, MAX_DESCRIPCION, validarNegocio, VACIO, type Errores } from './negocio'
import { ESTADOS, zonaHoraria } from './ubicacion'
import styles from './RegistroNegocio.module.css'

// Bloque B1 · RF-056 · Paso 1 del registro de proveedor: "Cuéntanos de tu negocio" (Figma · D04).

function nombreZona(zona: MexicoTimeZone) {
  return MEXICO_TIME_ZONES.find((z) => z.id === zona)?.label ?? zona
}

const TRAZO = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

function IconoDocumento() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...TRAZO}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h6" />
    </svg>
  )
}

function IconoEscudo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...TRAZO}>
      <path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  )
}

function IconoCalendario() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" {...TRAZO}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </svg>
  )
}

type Estado = 'cargando' | 'listo' | 'guardando' | 'no-proveedor' | 'enviado'

export function RegistroNegocioPage() {
  const { client, session, loading } = useAuth()
  const navigate = useNavigate()
  const [negocio, setNegocio] = useState<Negocio>(VACIO)
  const [estado, setEstado] = useState<Estado>('cargando')
  const [errores, setErrores] = useState<Errores>({})
  const [aviso, setAviso] = useState<string | null>(null)
  const [intento, setIntento] = useState(0)
  const [zonaManual, setZonaManual] = useState(false)

  useEffect(() => {
    if (!session) return
    let vigente = true
    leerMiNegocio(client)
      .then((mio) => {
        if (!vigente) return
        if (mio?.enviado) return setEstado('enviado')
        if (mio) {
          setNegocio(mio)
          setZonaManual(mio.zonaHoraria !== zonaHoraria(mio.estado, mio.municipio))
        }
        setEstado('listo')
      })
      .catch(() => vigente && setEstado('listo'))
    return () => {
      vigente = false
    }
  }, [client, session])

  if (!loading && !session) return <Navigate to="/iniciar-sesion" replace />

  function cambiar<K extends keyof Negocio>(campo: K, valor: Negocio[K]) {
    setNegocio((n) => {
      const nuevo = { ...n, [campo]: valor }
      // La zona horaria sigue a la ubicación, salvo que la persona la haya cambiado a mano.
      if (!zonaManual && (campo === 'estado' || campo === 'municipio')) {
        nuevo.zonaHoraria = zonaHoraria(nuevo.estado, nuevo.municipio)
      }
      return nuevo
    })
    if (campo in errores) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  function alternarCategoria(slug: string) {
    cambiar(
      'categorias',
      negocio.categorias.includes(slug)
        ? negocio.categorias.filter((c) => c !== slug)
        : [...negocio.categorias, slug],
    )
  }

  async function guardar(destino: string) {
    setIntento((n) => n + 1)
    setAviso(null)
    const encontrados = validarNegocio(negocio)
    setErrores(encontrados)
    if (Object.keys(encontrados).length > 0) return
    setEstado('guardando')
    try {
      await guardarNegocio(client, negocio)
      navigate(destino)
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string }
      if (code === '42501' && message?.includes('proveedor')) return setEstado('no-proveedor')
      setAviso(
        code === '22023' && message
          ? `${message}.`
          : 'No pudimos guardar. Revisa tu conexión e inténtalo de nuevo.',
      )
      setEstado('listo')
    }
  }

  function continuar(e: FormEvent) {
    e.preventDefault()
    void guardar('/proveedor/registro/documentos')
  }

  const nombrePersona = (session?.user.user_metadata?.full_name as string | undefined)?.trim()

  return (
    <div className={styles.pagina}>
      <header className={styles.encabezado}>
        <Link to="/" aria-label="Ir al inicio">
          <img src={logo} alt="ORGANICE" width={126} height={42} />
        </Link>
        {nombrePersona && (
          <span className={styles.persona}>
            {nombrePersona}
            <span className={styles.iniciales} aria-hidden="true">
              {nombrePersona.slice(0, 1).toUpperCase()}
            </span>
          </span>
        )}
      </header>

      <main className={styles.contenido}>
        <ol className={styles.pasos} aria-label="Pasos del registro">
          <li aria-current="step" data-estado="actual">
            <span>1</span> <em>Tu negocio</em>
          </li>
          <li data-estado="siguiente">
            <span>2</span> <em>Documentos</em>
          </li>
          <li data-estado="siguiente">
            <span>3</span> <em>Revisión</em>
          </li>
        </ol>

        <div className={styles.columnas}>
          <aside className={styles.lateral}>
            <section className={styles.tarjeta}>
              <h2>Registrarte toma 10 minutos</h2>
              <p className={styles.atenuado}>Lo que sigue después de este paso:</p>
              <ul className={styles.siguientes}>
                <li>
                  <span className={styles.icono}>
                    <IconoDocumento />
                  </span>
                  <div>
                    <strong>Sube tus documentos</strong>
                    <span>INE, comprobante de domicilio y RFC.</span>
                  </div>
                </li>
                <li>
                  <span className={styles.icono}>
                    <IconoEscudo />
                  </span>
                  <div>
                    <strong>Revisamos tu solicitud</strong>
                    <span>Tarda de 24 a 48 horas.</span>
                  </div>
                </li>
                <li>
                  <span className={styles.icono}>
                    <IconoCalendario />
                  </span>
                  <div>
                    <strong>Publica y recibe reservas</strong>
                    <span>Arma tu perfil, precios y calendario.</span>
                  </div>
                </li>
              </ul>
            </section>
            <figure className={`${styles.tarjeta} ${styles.testimonio}`}>
              <img src={foto} alt="" />
              <figcaption>
                <p className={styles.estrellas}>★ 5.0</p>
                <blockquote>
                  “Pasé de llenar tres sábados al mes a llenar nueve. Ya no pierdo horas cotizando,
                  solo confirmo.”
                </blockquote>
                <p className={styles.autor}>
                  <strong>Carmen R.</strong> · Salón Las Palmas
                </p>
                {/* Inventado mientras no haya proveedores reales: nunca lleva "Proveedor verificado". */}
                <p className={styles.ilustrativo}>Testimonio ilustrativo</p>
              </figcaption>
            </figure>
          </aside>

          <form
            className={`${styles.tarjeta} ${styles.formulario}`}
            onSubmit={continuar}
            noValidate
          >
            {estado === 'enviado' ? (
              <>
                <h1>Tu solicitud ya se envió</h1>
                <p className={styles.atenuado}>
                  La estamos revisando. Los cambios a tu negocio se hacen desde tu perfil.
                </p>
              </>
            ) : estado === 'no-proveedor' ? (
              <Alert type="warning" title="Esta es una cuenta de organizador">
                Para registrar un negocio crea una cuenta de proveedor con otro correo.{' '}
                <Link to="/registro?tipo=proveedor">Registrar mi negocio</Link>
              </Alert>
            ) : (
              <>
                <div>
                  <h1>Cuéntanos de tu negocio</h1>
                  <p className={styles.atenuado}>
                    Es lo que verán los clientes en tu perfil. Podrás cambiarlo después.
                  </p>
                </div>

                {aviso && <Alert key={intento} type="error" title={aviso} />}

                <TextField
                  label="Nombre del negocio"
                  placeholder="Ej. Salón Las Jacarandas"
                  value={negocio.nombre}
                  onChange={(e) => cambiar('nombre', e.target.value)}
                  error={errores.nombre}
                  maxLength={80}
                  autoComplete="organization"
                  key={`nombre-${errores.nombre ? intento : 0}`}
                />

                <fieldset className={styles.grupo} aria-describedby="categorias-error">
                  <legend>¿Qué ofreces?</legend>
                  <div className={styles.chips} data-error={errores.categorias ? true : undefined}>
                    {CATEGORIAS.map((c) => {
                      const elegida = negocio.categorias.includes(c.slug)
                      return (
                        <button
                          key={c.slug}
                          type="button"
                          className={styles.chip}
                          aria-pressed={elegida}
                          onClick={() => alternarCategoria(c.slug)}
                        >
                          {elegida && <span aria-hidden="true">✓</span>}
                          {c.nombre}
                        </button>
                      )
                    })}
                  </div>
                  {errores.categorias && (
                    <p id="categorias-error" className={styles.error} role="alert" key={intento}>
                      {errores.categorias}
                    </p>
                  )}
                </fieldset>

                <div className={styles.fila}>
                  <label className={styles.selector}>
                    <span>Estado</span>
                    <select
                      value={negocio.estado}
                      onChange={(e) => cambiar('estado', e.target.value)}
                    >
                      {ESTADOS.map((e) => (
                        <option key={e.nombre}>{e.nombre}</option>
                      ))}
                    </select>
                  </label>
                  <TextField
                    label="Municipio"
                    placeholder="Ej. Tepic"
                    value={negocio.municipio}
                    onChange={(e) => cambiar('municipio', e.target.value)}
                    error={errores.municipio}
                    autoComplete="address-level2"
                    key={`municipio-${errores.municipio ? intento : 0}`}
                  />
                </div>

                <div className={styles.fila}>
                  <TextField
                    label="Colonia (opcional)"
                    placeholder="Ej. Centro"
                    value={negocio.colonia}
                    onChange={(e) => cambiar('colonia', e.target.value)}
                    autoComplete="address-level3"
                  />
                  <TextField
                    label="WhatsApp del negocio"
                    placeholder="311 555 0198"
                    inputMode="tel"
                    value={negocio.whatsapp}
                    onChange={(e) => cambiar('whatsapp', e.target.value)}
                    error={errores.whatsapp}
                    autoComplete="tel-national"
                    key={`whatsapp-${errores.whatsapp ? intento : 0}`}
                  />
                </div>
                <p className={styles.nota}>
                  Tu WhatsApp solo lo ve un cliente después de apartar con el anticipo pagado.
                </p>

                <div className={styles.zona}>
                  {zonaManual ? (
                    <label className={styles.selector}>
                      <span>Zona horaria de tu agenda</span>
                      <select
                        value={negocio.zonaHoraria}
                        onChange={(e) => cambiar('zonaHoraria', e.target.value as MexicoTimeZone)}
                      >
                        {MEXICO_TIME_ZONES.map((z) => (
                          <option key={z.id} value={z.id}>
                            {z.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <p>
                      Tu agenda usará la hora de <strong>{nombreZona(negocio.zonaHoraria)}</strong>.{' '}
                      <button
                        type="button"
                        className={styles.enlace}
                        onClick={() => setZonaManual(true)}
                      >
                        Cambiar
                      </button>
                    </p>
                  )}
                </div>

                <label className={styles.selector}>
                  <span>Descripción corta</span>
                  <textarea
                    rows={3}
                    placeholder="Ej. Jardín para 150 personas con salón techado, cocina y estacionamiento."
                    value={negocio.descripcion}
                    onChange={(e) => cambiar('descripcion', e.target.value)}
                    maxLength={MAX_DESCRIPCION}
                    aria-describedby="descripcion-cuenta"
                  />
                  <small id="descripcion-cuenta" className={styles.atenuado}>
                    {negocio.descripcion.length} de {MAX_DESCRIPCION} caracteres
                  </small>
                </label>

                <div className={styles.acciones}>
                  <Button
                    variant="secondary"
                    disabled={estado !== 'listo'}
                    onClick={() => void guardar('/')}
                  >
                    Guardar y salir
                  </Button>
                  <Button
                    type="submit"
                    loading={estado === 'guardando'}
                    disabled={estado === 'cargando'}
                  >
                    Continuar
                  </Button>
                </div>
              </>
            )}
          </form>
        </div>
      </main>
    </div>
  )
}

/** Paso 2 (documentos): llega en cuanto exista la carga de archivos compartida (`media`). */
export function DocumentosPendientePage() {
  return (
    <div className={styles.pagina}>
      <main className={styles.contenido}>
        <section className={`${styles.tarjeta} ${styles.formulario}`}>
          <h1>Tu negocio quedó guardado</h1>
          <p className={styles.atenuado}>
            Muy pronto podrás subir aquí tus documentos (INE, comprobante de domicilio y RFC) para
            enviar tu solicitud.
          </p>
          <Link to="/proveedor/registro">Volver a los datos de tu negocio</Link>
        </section>
      </main>
    </div>
  )
}
