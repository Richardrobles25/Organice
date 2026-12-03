import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { leerCatalogo, type Servicio } from './api'
import styles from './Catalogo.module.css'
import a from './Asistente.module.css'

// Bloque B1 · RF-062 · "¡Listo!" al terminar el asistente (Figma · D04 · D8): en revisión (si
// falta aprobar un permiso) o ya publicado. Sin palomitas: el siguiente paso, numerado.

export function ServicioListoPage() {
  return <MarcoProveedor seccion="servicios">{() => <Listo />}</MarcoProveedor>
}

function Listo() {
  const { id } = useParams()
  const { client } = useAuth()
  const [s, setS] = useState<Servicio | null>()

  useEffect(() => {
    let vigente = true
    leerCatalogo(client).then(
      (lista) => vigente && setS(lista.find((x) => x.id === id) ?? null),
      () => vigente && setS(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  if (s === undefined) return <div aria-busy="true" />
  if (s === null)
    return (
      <p className={styles.vacio}>
        No encontramos ese servicio. <Link to="/proveedor/servicios">Ver mis servicios</Link>
      </p>
    )

  const enRevision = s.estado === 'en_revision'
  return (
    <section className={styles.catalogo}>
      <div className={a.listo}>
        <h1>
          {enRevision
            ? '¡Listo! Tu servicio está en revisión'
            : '¡Listo! Tu servicio ya está publicado'}
        </h1>
        <p>
          "{s.nombre}" quedó guardado.{' '}
          {enRevision
            ? 'Lo publicamos en cuanto aprobemos sus permisos; te avisamos por notificación.'
            : 'Ya aparece en las búsquedas y lo pueden apartar.'}
        </p>
        {enRevision && (
          <ol className={a.siguientes}>
            <li>
              <span>
                <strong>Servicio guardado</strong>
                <small>Con sus fotos, precios y anticipo</small>
              </span>
            </li>
            <li data-actual>
              <span>
                <strong>Revisamos sus permisos</strong>
                <small>En curso · 24 a 48 horas</small>
              </span>
            </li>
            <li>
              <span>
                <strong>Se publica</strong>
                <small>Aparece en las búsquedas y ya lo pueden apartar</small>
              </span>
            </li>
          </ol>
        )}
        <div className={a.botones}>
          <Link className={styles.botonContorno} to="/proveedor/servicios/nuevo">
            Agregar otro servicio
          </Link>
          <Link className={styles.botonOscuro} to="/proveedor/servicios">
            Ver mis servicios
          </Link>
        </div>
      </div>
    </section>
  )
}
