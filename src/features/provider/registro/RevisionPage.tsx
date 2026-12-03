import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { formatDateTime } from '@/shared/lib/formato'
import { estadoDe } from '../modo/modo'
import { leerMiNegocio, type MiNegocio } from './api'
import { leerDocumentos } from './documentos'
import { CancelarSolicitud } from './CancelarSolicitud'
import { MarcoRegistro } from './MarcoRegistro'
import { CATEGORIAS } from './negocio'
import d from './Documentos.module.css'
import styles from './RegistroNegocio.module.css'

// Bloque B1 · RF-056 y RF-057 · Solicitud · en revisión y requiere correcciones (Figma · D04).
// Paso 3 del registro: lo que ve el proveedor mientras administración revisa (RF-085).

type Datos = { negocio: MiNegocio; archivos: number }

export function RevisionPage() {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [datos, setDatos] = useState<Datos>()

  useEffect(() => {
    let vigente = true
    async function cargar() {
      const negocio = await leerMiNegocio(client)
      if (!vigente) return
      const estado = estadoDe(negocio)
      if (!negocio || estado === 'borrador') {
        return navigate(negocio ? '/proveedor/registro/documentos' : '/proveedor/registro', {
          replace: true,
        })
      }
      if (estado === 'aprobado') return navigate('/proveedor', { replace: true })
      const docs = await leerDocumentos(client)
      if (vigente) setDatos({ negocio, archivos: docs.filter((x) => x.ruta).length })
    }
    void cargar()
    return () => {
      vigente = false
    }
  }, [client, navigate])

  if (!datos) {
    return (
      <MarcoRegistro paso={3}>
        <div aria-busy="true" />
      </MarcoRegistro>
    )
  }

  const { negocio, archivos } = datos
  const correcciones = estadoDe(negocio) === 'correcciones'
  const enviada = negocio.enviadoEl
    ? formatDateTime(negocio.enviadoEl, { timeZone: negocio.zonaHoraria })
    : ''
  const categorias = negocio.categorias
    .map((slug) => CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug)
    .join(', ')

  const pasos = [
    { titulo: 'Solicitud enviada', detalle: enviada, estado: 'listo' },
    { titulo: 'Documentos recibidos', detalle: `${archivos} archivos`, estado: 'listo' },
    correcciones
      ? {
          titulo: 'Correcciones',
          detalle: 'Revisa y sube de nuevo lo que te pedimos',
          estado: 'actual',
        }
      : {
          titulo: 'Revisión del equipo',
          detalle: 'En curso · verificamos identidad y datos fiscales',
          estado: 'actual',
        },
    {
      titulo: 'Aprobación',
      detalle: 'Te damos acceso a tu panel de proveedor',
      estado: 'siguiente',
    },
  ]

  return (
    <MarcoRegistro paso={3}>
      <div className={d.columnas}>
        <div className={d.principal}>
          <section className={`${styles.tarjeta} ${d.encabezado}`}>
            <span className={d.pildora} data-estado={correcciones ? 'correcciones' : undefined}>
              {correcciones ? 'Requiere correcciones' : 'En revisión'}
            </span>
            <h1>{correcciones ? 'Necesitamos unos cambios' : 'Estamos revisando tu solicitud'}</h1>
            <p className={styles.atenuado}>
              {correcciones
                ? 'Revisa los documentos marcados, súbelos de nuevo y vuelve a enviar tu solicitud.'
                : 'Suele tardar entre 24 y 48 horas. Aquí puedes ver en qué va.'}
            </p>
            {correcciones && negocio.nota && (
              <div className={d.notaRevision}>
                <strong>Nota de nuestro equipo</strong>
                <span>{negocio.nota}</span>
              </div>
            )}
          </section>

          <section className={styles.tarjeta}>
            <h2>Avance de tu solicitud</h2>
            <ol className={d.pasosRevision}>
              {pasos.map((p, i) => (
                <li
                  key={p.titulo}
                  data-estado={p.estado}
                  aria-current={p.estado === 'actual' ? 'step' : undefined}
                >
                  <span className={d.punto}>{i + 1}</span>
                  <span>
                    <strong>{p.titulo}</strong>
                    <small>{p.detalle}</small>
                  </span>
                </li>
              ))}
            </ol>
          </section>

          {correcciones && (
            <Link
              className={d.boton}
              to="/proveedor/registro/documentos"
              style={{ alignSelf: 'flex-start' }}
            >
              Corregir mis documentos
            </Link>
          )}
        </div>

        <aside className={d.lateral}>
          <section className={styles.tarjeta}>
            <span className={d.sobretitulo}>TU SOLICITUD</span>
            <dl className={d.datos}>
              <div>
                <dt>Negocio</dt>
                <dd>{negocio.nombre}</dd>
              </div>
              <div>
                <dt>Categoría</dt>
                <dd>{categorias}</dd>
              </div>
              <div>
                <dt>Zona</dt>
                <dd>
                  {negocio.municipio}, {negocio.estado}
                </dd>
              </div>
              <div>
                <dt>Comisión</dt>
                <dd>7% por reserva confirmada</dd>
              </div>
            </dl>
          </section>
          {!correcciones && (
            <div className={d.espera}>
              <strong>Mientras esperas</strong>
              <span>Puedes ir pensando en tus fotos y en los servicios que vas a ofrecer.</span>
            </div>
          )}
          <CancelarSolicitud negocio={negocio.id} />
        </aside>
      </div>
    </MarcoRegistro>
  )
}
