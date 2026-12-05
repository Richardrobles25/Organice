import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { formatDate } from '@/shared/lib/formato'
import { nombreCategoria } from '@/features/provider/catalogo/servicio'
import { leerSolicitudes, type Solicitud } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Solicitudes de negocio: las que esperan revisión primero y, abajo, las que
// esperan que el proveedor corrija.

export function SolicitudesPage() {
  return (
    <MarcoAdmin seccion="solicitudes">
      <Solicitudes />
    </MarcoAdmin>
  )
}

function Solicitudes() {
  const { client } = useAuth()
  const [lista, setLista] = useState<Solicitud[]>()
  const [error, setError] = useState(false)

  useEffect(() => {
    leerSolicitudes(client).then(setLista, () => setError(true))
  }, [client])

  const porRevisar = (lista ?? []).filter((x) => x.status === 'pendiente')
  const esperando = (lista ?? []).filter((x) => x.status !== 'pendiente')

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Solicitudes</h1>
          <p className={s.atenuado}>
            Negocios que enviaron sus documentos. Revisa cada uno y apruébalo, pide correcciones o
            recházalo; el proveedor recibe un aviso.
          </p>
        </div>
      </header>

      {error ? (
        <p className={s.vacio}>No pudimos cargar las solicitudes. Recarga la página.</p>
      ) : !lista ? (
        <div className={s.cargando} aria-busy="true" />
      ) : (
        <>
          <Lista titulo={`Por revisar · ${porRevisar.length}`} items={porRevisar} />
          {esperando.length > 0 && (
            <Lista titulo={`Esperando correcciones · ${esperando.length}`} items={esperando} />
          )}
        </>
      )}
    </>
  )
}

function Lista({ titulo, items }: { titulo: string; items: Solicitud[] }) {
  const paginas = usePaginas(items)
  return (
    <>
      <Paginacion paginas={paginas} nombre="solicitudes">
        <h2>{titulo}</h2>
      </Paginacion>
      {items.length === 0 ? (
        <p className={s.vacio}>No hay solicitudes por revisar.</p>
      ) : (
        <ul className={s.lista}>
          {paginas.visibles.map((x) => (
            <li key={x.id} className={s.solicitud}>
              <div className={s.datos}>
                <strong>{x.nombre}</strong>
                <span>
                  {[
                    x.tipoPersona === 'moral' ? 'Empresa' : 'Persona física',
                    x.categorias.map(nombreCategoria).join(', '),
                    x.lugar,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <span>
                  {x.dueno || 'Sin nombre'} · {x.correo} · enviada el {formatDate(x.enviado)} ·{' '}
                  {x.documentos} documentos
                </span>
              </div>
              <span className={s.estado} data-estado={x.status}>
                {x.status === 'pendiente' ? 'Por revisar' : 'Esperando correcciones'}
              </span>
              <Link className={s.cambiar} to={`/admin/negocios/${x.id}`}>
                Revisar
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
