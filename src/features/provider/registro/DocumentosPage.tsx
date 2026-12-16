import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { CargaArchivos, VerDocumento } from '@/features/media'
import { Alert, Button, Icon } from '@/shared/components'
import { Escanear } from '../escaner/Escanear'
import { olvidarMiNegocio } from '../modo/useCuentaProveedor'
import { leerMiNegocio, type MiNegocio } from './api'
import {
  carpetaDocumentos,
  DOCUMENTOS,
  enviarSolicitud,
  guardarDocumento,
  leerDocumentos,
  notaDe,
  quitarDocumento,
  tamanoLegible,
  type Documento,
  type TipoDocumento,
} from './documentos'
import { CancelarSolicitud } from './CancelarSolicitud'
import { MarcoRegistro } from './MarcoRegistro'
import { validarNegocio } from './negocio'
import d from './Documentos.module.css'
import styles from './RegistroNegocio.module.css'

// Bloque B1 · RF-056 y RF-057 · Registro proveedor · paso 2 · documentos (Figma · D04): un
// documento por tarjeta, al cubo privado; a la derecha, el avance y "Enviar solicitud".
// La CLABE no va aquí: se pide al conectar la pasarela de pagos.

/** Clave nueva para cada aviso, así se vuelve a animar aunque repita el texto. */
let avisos = 0
const nuevaClave = () => ++avisos

/** Se bajan ya hechos (recibo, SAT): en archivo se leen mejor y traen su QR. */
const SIN_CAMARA: TipoDocumento[] = ['comprobante_domicilio', 'constancia_fiscal']

export function DocumentosPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [negocio, setNegocio] = useState<MiNegocio | null>()
  const [docs, setDocs] = useState<Documento[]>()
  const [reemplazando, setReemplazando] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    async function cargar() {
      const mio = await leerMiNegocio(client)
      if (!vigente) return
      if (!mio) return navigate('/proveedor/registro', { replace: true })
      if (mio.status === 'aprobado') return navigate('/proveedor', { replace: true })
      if (mio.enviado && mio.status === 'pendiente')
        return navigate('/proveedor/registro/revision', { replace: true })
      setNegocio(mio)
      setDocs(await leerDocumentos(client))
    }
    cargar().catch(
      () => vigente && setAviso({ texto: 'No pudimos cargar tus documentos.', clave: 0 }),
    )
    return () => {
      vigente = false
    }
  }, [client, navigate])

  const recargar = async () => setDocs(await leerDocumentos(client))

  async function subido(doc: Documento, ruta: string, archivo: File) {
    try {
      await guardarDocumento(client, doc.tipo, ruta, archivo)
      setReemplazando(null)
      await recargar()
    } catch (err) {
      // El archivo ya subió pero no quedó registrado: se borra para no dejarlo suelto.
      await client.storage.from('privado').remove([ruta])
      setAviso({ texto: mensaje(err), clave: nuevaClave() })
    }
  }

  async function quitar(doc: Documento) {
    try {
      await quitarDocumento(client, doc.tipo)
      await recargar()
    } catch (err) {
      setAviso({ texto: mensaje(err), clave: nuevaClave() })
    }
  }

  async function enviar() {
    setEnviando(true)
    try {
      await enviarSolicitud(client)
      olvidarMiNegocio()
      navigate('/proveedor/registro/revision')
    } catch (err) {
      setAviso({ texto: mensaje(err), clave: nuevaClave() })
      setEnviando(false)
    }
  }

  const lista = docs ?? []
  const listos = lista.filter((x) => x.ruta && x.status !== 'rechazado').length
  // "Guardar y salir" del paso 1 deja un borrador incompleto: se completa antes de enviar.
  const faltanDatos = negocio ? Object.keys(validarNegocio(negocio)).length > 0 : false
  // Lo marcado por corregir se tiene que cambiar; al subirlo de nuevo queda pendiente de revisar.
  const porCorregir = lista.filter((x) => x.status === 'rechazado').length
  const completo = lista.length > 0 && listos === lista.length && !faltanDatos
  const pct = lista.length ? Math.round((listos / lista.length) * 100) : 0

  return (
    <MarcoRegistro paso={2}>
      <div className={d.columnas}>
        <div className={d.principal}>
          <Link className={d.regresar} to="/proveedor/registro">
            ← Regresar a los datos de tu negocio
          </Link>
          <header className={`${styles.tarjeta} ${d.cabecera}`}>
            <h1>Sube tus documentos</h1>
            <p className={styles.atenuado}>
              Sube cada uno en PDF o foto; tu identificación también la puedes escanear. Los
              revisamos en 24 a 48 horas y solo los ve nuestro equipo.
            </p>
          </header>

          {negocio?.status === 'falta_info' || negocio?.status === 'rechazado' ? (
            <Alert type="warning" title="Te pedimos correcciones">
              Revisa los documentos marcados, súbelos de nuevo y vuelve a enviar tu solicitud.
            </Alert>
          ) : null}

          {faltanDatos && (
            <Alert type="warning" title="Faltan datos de tu negocio">
              Antes de enviar, completa la categoría, el estado, el municipio y el WhatsApp.{' '}
              <Link to="/proveedor/registro">Completar los datos</Link>
            </Alert>
          )}

          {aviso && <Alert key={aviso.clave} type="error" title={aviso.texto} />}

          {negocio &&
            lista.map((doc, i) => {
              const info = DOCUMENTOS[doc.tipo]
              const rechazado = doc.status === 'rechazado'
              const mostrarCarga = !doc.ruta || reemplazando === doc.tipo
              return (
                <section
                  key={doc.tipo}
                  className={`${styles.tarjeta} ${d.documento}`}
                  style={{ animationDelay: `calc(var(--mov-escalon) * ${i + 1})` }}
                >
                  <div className={d.titulo}>
                    <span
                      className={d.icono}
                      data-listo={doc.ruta && !rechazado ? true : undefined}
                    >
                      <Icon name={info.icono} />
                    </span>
                    <div>
                      <h2>{info.titulo}</h2>
                      <p>{info.ayuda}</p>
                    </div>
                    <span
                      className={d.estado}
                      data-estado={rechazado ? 'error' : doc.ruta ? 'listo' : 'falta'}
                    >
                      {rechazado ? 'Por corregir' : doc.ruta ? 'Listo' : 'Falta'}
                    </span>
                  </div>

                  {rechazado && notaDe(negocio.nota, info.titulo) && (
                    <div className={d.notaRevision}>
                      <strong>Qué corregir</strong>
                      <span>{notaDe(negocio.nota, info.titulo)}</span>
                    </div>
                  )}

                  {doc.tipo === 'video_rostro' && (
                    <div className={d.archivo}>
                      <span className={d.nombre}>
                        {doc.ruta ? 'Ya está grabado' : 'Toma menos de un minuto'}
                      </span>
                      <Link className={d.boton} to="/proveedor/registro/rostro">
                        {doc.ruta ? 'Grabar otra vez' : 'Grabar video'}
                      </Link>
                    </div>
                  )}

                  {doc.ruta && !mostrarCarga && doc.tipo !== 'video_rostro' && (
                    <div className={d.archivo}>
                      <span className={d.nombre}>
                        {doc.nombre} {doc.tamano ? `· ${tamanoLegible(doc.tamano)}` : ''}
                      </span>
                      <VerDocumento
                        ruta={doc.ruta}
                        titulo={info.titulo}
                        nombre={doc.nombre}
                        className={d.boton}
                      />
                      <button
                        type="button"
                        className={d.boton}
                        onClick={() => setReemplazando(doc.tipo)}
                      >
                        Reemplazar
                      </button>
                      <button
                        type="button"
                        className={d.quitar}
                        aria-label={`Quitar ${info.titulo}`}
                        onClick={() => void quitar(doc)}
                      >
                        ×
                      </button>
                    </div>
                  )}

                  {mostrarCarga && doc.tipo !== 'video_rostro' && (
                    <>
                      <CargaArchivos
                        cubeta="privado"
                        carpeta={carpetaDocumentos(negocio.id)}
                        tipo="documento"
                        onSubido={(ruta, archivo) => void subido(doc, ruta, archivo)}
                        accion={
                          SIN_CAMARA.includes(doc.tipo) ? undefined : (
                            <Escanear
                              que={{ tipo: doc.tipo }}
                              titulo={info.titulo}
                              carpeta={carpetaDocumentos(negocio.id)}
                              onSubido={(ruta, archivo) => subido(doc, ruta, archivo)}
                              alTerminarEnTelefono={() => {
                                setReemplazando(null)
                                void recargar()
                              }}
                            />
                          )
                        }
                      />
                      {reemplazando === doc.tipo && (
                        <button
                          type="button"
                          className={d.cancelar}
                          onClick={() => setReemplazando(null)}
                        >
                          Conservar el archivo actual
                        </button>
                      )}
                    </>
                  )}
                </section>
              )
            })}
        </div>

        <aside className={d.lateral}>
          <section className={`${styles.tarjeta} ${d.resumen}`}>
            <h2>Tu solicitud</h2>
            <div className={d.avance}>
              <span>
                {listos} de {lista.length} listos
              </span>
              <span>{pct}%</span>
            </div>
            <div
              className={d.barra}
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Documentos listos"
            >
              <span style={{ width: `${pct}%` }} />
            </div>
            <ul className={d.lista}>
              {lista.map((doc) => (
                <li
                  key={doc.tipo}
                  data-estado={doc.status === 'rechazado' ? 'error' : doc.ruta ? 'listo' : 'falta'}
                >
                  <span>{DOCUMENTOS[doc.tipo].titulo.replace(' (RFC)', '')}</span>
                  <small>
                    {doc.status === 'rechazado' ? 'Por corregir' : doc.ruta ? 'Listo' : 'Falta'}
                  </small>
                </li>
              ))}
            </ul>
            <Button fullWidth disabled={!completo} loading={enviando} onClick={() => void enviar()}>
              Enviar solicitud
            </Button>
            <p className={d.nota}>
              {completo
                ? 'Al enviarla ya no podrás cambiar tus documentos mientras la revisamos.'
                : faltanDatos
                  ? 'Se activa cuando completes los datos de tu negocio.'
                  : porCorregir
                    ? 'Se activa cuando cambies lo que está por corregir.'
                    : 'Se activa cuando todos los documentos estén listos.'}
            </p>
          </section>
          <Button variant="secondary" fullWidth onClick={() => navigate('/')}>
            Guardar y salir
          </Button>
          {negocio && <CancelarSolicitud negocio={negocio.id} />}
        </aside>
      </div>
    </MarcoRegistro>
  )
}

function mensaje(err: unknown): string {
  const texto = (err as { message?: string } | null)?.message
  return texto ? `${texto}.` : 'Algo salió mal. Inténtalo de nuevo.'
}
