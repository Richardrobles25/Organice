import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { esCuentaProveedor, useAuth } from '@/features/auth'
import { Alert, Button, PhoneField, TextField } from '@/shared/components'
import { MEXICO_TIME_ZONES, type MexicoTimeZone } from '@/shared/lib/formato'
import foto from '@/features/auth/assets/foto-verificar.jpg'
import { guardarNegocio, leerMiNegocio, type Negocio } from './api'
import {
  CATEGORIAS,
  TIPOS_PERSONA,
  MAX_DESCRIPCION,
  validarNegocio,
  VACIO,
  type Errores,
} from './negocio'
import { olvidarMiNegocio } from '../modo/useCuentaProveedor'
import { MarcoRegistro } from './MarcoRegistro'
import { ESTADOS, zonaHoraria } from './ubicacion'
import styles from './RegistroNegocio.module.css'

// Bloque B1 · RF-056 · Paso 1 del registro de proveedor: "Da de alta tu negocio" (Figma · D04): la
// marca, con el tipo de persona. Los servicios se agregan después, cada uno por separado.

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

type Estado = 'cargando' | 'listo' | 'guardando'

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
        // Ya aprobado: su lugar es el inicio del proveedor, no el registro.
        if (mio?.status === 'aprobado') return navigate('/proveedor', { replace: true })
        // Ya enviada (o con correcciones): su lugar es el estado de la solicitud (paso 3).
        if (mio?.enviado) return navigate('/proveedor/registro/revision', { replace: true })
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
  }, [client, session, navigate])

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

  async function guardar(destino: string, completo = true) {
    setIntento((n) => n + 1)
    setAviso(null)
    const encontrados = validarNegocio(negocio, completo)
    setErrores(encontrados)
    if (Object.keys(encontrados).length > 0) return
    setEstado('guardando')
    try {
      await guardarNegocio(client, negocio, completo)
      olvidarMiNegocio()
      // La cuenta ya tiene los dos modos: el menú y la app la tratan como proveedor.
      if (!esCuentaProveedor(session)) {
        await client.auth.updateUser({ data: { account_type: 'proveedor' } })
      }
      navigate(destino)
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string }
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

  return (
    <MarcoRegistro paso={1}>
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
                  <strong>Paso 2 · Documentos</strong>
                  <span>
                    INE, un video corto de tu cara, constancia fiscal y comprobante de domicilio (y
                    el acta, si eres empresa).
                  </span>
                </div>
              </li>
              <li>
                <span className={styles.icono}>
                  <IconoEscudo />
                </span>
                <div>
                  <strong>Paso 3 · Revisión</strong>
                  <span>Tarda de 24 a 48 horas.</span>
                </div>
              </li>
              <li>
                <span className={styles.icono}>
                  <IconoCalendario />
                </span>
                <div>
                  <strong>Después · Agrega tus servicios</strong>
                  <span>Cada uno con su precio y su anticipo; algunos piden un permiso.</span>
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

        <form className={`${styles.tarjeta} ${styles.formulario}`} onSubmit={continuar} noValidate>
          <>
            <div>
              <h1>Da de alta tu negocio</h1>
              <p className={styles.atenuado}>
                Es tu marca: el perfil con el que te encuentran los clientes. Tus servicios los
                agregas después, cada uno por separado.
              </p>
            </div>

            {aviso && <Alert key={intento} type="error" title={aviso} />}

            <fieldset className={styles.grupo}>
              <legend>¿Cómo ofreces tus servicios?</legend>
              <div className={styles.tipos} role="radiogroup">
                {TIPOS_PERSONA.map((t) => (
                  <label key={t.valor} className={styles.tipo}>
                    <input
                      type="radio"
                      name="tipo-persona"
                      value={t.valor}
                      checked={negocio.tipoPersona === t.valor}
                      onChange={() => cambiar('tipoPersona', t.valor)}
                    />
                    <span>
                      <strong>{t.titulo}</strong>
                      <small>{t.detalle}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>

            <TextField
              label="¿Con qué nombre te van a encontrar?"
              placeholder="Ej. Salón Las Jacarandas"
              value={negocio.nombre}
              onChange={(e) => cambiar('nombre', e.target.value)}
              error={errores.nombre}
              maxLength={80}
              autoComplete="organization"
              key={`nombre-${errores.nombre ? intento : 0}`}
            />
            <p className={styles.nota}>
              Puede ser tu nombre o el de tu negocio. Es lo que aparece en el buscador.
            </p>

            <fieldset className={styles.grupo} aria-describedby="categorias-error">
              <legend>¿Qué tipo de servicios ofreces?</legend>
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
                      {c.nombre}
                    </button>
                  )
                })}
              </div>
              <p className={styles.nota}>
                Sirve para ubicarte en el buscador. Cada servicio lo agregas después con su precio.
              </p>
              {errores.categorias && (
                <p id="categorias-error" className={styles.error} role="alert" key={intento}>
                  {errores.categorias}
                </p>
              )}
            </fieldset>

            <div className={styles.fila}>
              <label className={styles.selector}>
                <span>Estado</span>
                <select value={negocio.estado} onChange={(e) => cambiar('estado', e.target.value)}>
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
              <PhoneField
                label="WhatsApp del negocio"
                value={negocio.whatsapp}
                onChange={(valor) => cambiar('whatsapp', valor)}
                error={errores.whatsapp}
                key={`whatsapp-${errores.whatsapp ? intento : 0}`}
              />
            </div>
            <p className={styles.nota}>
              Tu WhatsApp solo lo ve un cliente después de apartar con el anticipo pagado.
            </p>

            <div className={styles.zona}>
              {/* Se llena sola según el estado y el municipio; si la persona la cambia a mano, ya
                    no se mueve al cambiar la ubicación. */}
              <label className={styles.selector}>
                <span>Zona horaria de tu agenda</span>
                <select
                  value={negocio.zonaHoraria}
                  onChange={(e) => {
                    setZonaManual(true)
                    cambiar('zonaHoraria', e.target.value as MexicoTimeZone)
                  }}
                >
                  {MEXICO_TIME_ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label}
                    </option>
                  ))}
                </select>
              </label>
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
                onClick={() => void guardar('/', false)}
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
        </form>
      </div>
    </MarcoRegistro>
  )
}
