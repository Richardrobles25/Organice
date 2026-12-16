import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { agruparPermisos } from './agrupar'
import { leerPermisosPorRevisar, type PermisoAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import { PermisoFila } from './PermisoFila'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…), por negocio y, dentro, por servicio. Al aprobar los
// obligatorios de un servicio, se publica solo.

let avisos = 0

const contar = (n: number, que: string) => `${n} ${que}${n === 1 ? '' : 's'}`

export function PermisosPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="permisos" version={version}>
      <Permisos alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Permisos({ alCambiar }: { alCambiar: () => void }) {
  const { client } = useAuth()
  const [lista, setLista] = useState<PermisoAdmin[]>()
  const [aviso, setAviso] = useState<{ tipo: 'success' | 'error'; texto: string; clave: number }>()
  const negocios = useMemo(() => lista && agruparPermisos(lista), [lista])
  const paginas = usePaginas(negocios, 5)
  // Solo el primero empieza abierto; los demás, cuando la persona los abre.
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const titulo = (
    <h2 className={s.subtitulo}>
      {lista?.length ? `${contar(lista.length, 'permiso')} por revisar` : 'Por revisar'}
    </h2>
  )

  const cargar = useCallback(
    () => leerPermisosPorRevisar(client).then(setLista, () => setLista([])),
    [client],
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Permisos</h1>
          <p className={s.atenuado}>
            Documentos legales de cada servicio. Cuando apruebas los obligatorios, el servicio se
            publica solo.
          </p>
        </div>
      </header>
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}
      {paginas.paginas > 1 ? (
        <Paginacion paginas={paginas} nombre="negocios">
          {titulo}
        </Paginacion>
      ) : (
        titulo
      )}
      {!lista ? (
        <div className={s.cargando} aria-busy="true" />
      ) : lista.length === 0 ? (
        <p className={s.vacio}>No hay permisos por revisar.</p>
      ) : (
        paginas.visibles.map((n, i) => {
          const abierto = abiertos[n.negocio] ?? i === 0
          return (
            <section key={n.negocio} className={s.grupoNegocio} aria-label={n.nombre}>
              <header>
                <h3>
                  <button
                    type="button"
                    aria-expanded={abierto}
                    onClick={() => setAbiertos((a) => ({ ...a, [n.negocio]: !abierto }))}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="m9 18 6-6-6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>
                      {n.nombre}
                      <small>
                        {contar(n.servicios.length, 'servicio')} · {contar(n.permisos, 'permiso')} ·
                        esperando desde el {formatDate(n.desde)}
                      </small>
                    </span>
                  </button>
                </h3>
                <Link to={`/admin/negocios/${n.negocio}`}>Ver negocio</Link>
              </header>
              {abierto &&
                n.servicios.map((x) => (
                  <div key={x.nombre} className={s.grupoServicio}>
                    <div className={s.servicioCabeza}>
                      <h4>
                        {x.nombre}
                        {x.lugar && <small>{x.lugar}</small>}
                      </h4>
                      <span>{contar(x.permisos.length, 'permiso')}</span>
                    </div>
                    <ul>
                      {x.permisos.map((p) => (
                        <PermisoFila
                          key={p.id}
                          p={p}
                          enLista
                          alCambiar={() => {
                            void cargar()
                            alCambiar()
                          }}
                          alAviso={(tipo, texto) => setAviso({ tipo, texto, clave: ++avisos })}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
            </section>
          )
        })
      )}
    </>
  )
}
