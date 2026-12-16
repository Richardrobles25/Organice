import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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
// sanitario…). A la izquierda, los negocios que se abren y se cierran con sus servicios; a la derecha,
// solo los permisos del servicio elegido. En celular, primero la lista y luego el servicio. Al aprobar
// los obligatorios de un servicio, se publica solo.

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
  // Empiezan abiertos el primero y el del servicio que se está viendo.
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const [elegido, setElegido] = useState({ negocio: '', servicio: '', lugar: 0 })
  // En celular solo se ve una parte a la vez: la lista o el servicio.
  const [viendo, setViendo] = useState(false)
  const encabezado = useRef<HTMLHeadingElement>(null)
  const volver = useRef<HTMLButtonElement>(null)

  // Al terminar un servicio sale de la lista y se pasa al que sigue del mismo negocio.
  const negocio = paginas.visibles.find((n) => n.negocio === elegido.negocio) ?? paginas.visibles[0]
  const servicio =
    negocio?.servicios.find((x) => x.nombre === elegido.servicio) ??
    negocio?.servicios[
      negocio.negocio === elegido.negocio
        ? Math.min(elegido.lugar, negocio.servicios.length - 1)
        : 0
    ]

  useEffect(() => {
    // Solo en celular (ahí se ve "Volver"): el foco pasa al servicio que se abrió.
    if (viendo && volver.current?.offsetParent) encabezado.current?.focus()
  }, [viendo])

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
        <div className={s.revision} data-viendo={viendo || undefined}>
          <nav className={s.revisionLista} aria-label="Negocios con permisos por revisar">
            {paginas.visibles.map((n, i) => {
              const abierto = abiertos[n.negocio] ?? (i === 0 || n === negocio)
              return (
                <section key={n.negocio} aria-label={n.nombre}>
                  <button
                    type="button"
                    className={s.revisionNegocio}
                    aria-expanded={abierto}
                    onClick={() => setAbiertos((a) => ({ ...a, [n.negocio]: !abierto }))}
                  >
                    <span>
                      {n.nombre}
                      <small>
                        {contar(n.permisos, 'permiso')}, desde el {formatDate(n.desde)}
                      </small>
                    </span>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="m6 9 6 6 6-6"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  {abierto && (
                    <ul>
                      {n.servicios.map((x, lugar) => (
                        <li key={x.nombre}>
                          <button
                            type="button"
                            className={s.revisionServicio}
                            aria-current={x === servicio || undefined}
                            onClick={() => {
                              setElegido({ negocio: n.negocio, servicio: x.nombre, lugar })
                              setViendo(true)
                            }}
                          >
                            <span>{x.nombre}</span>
                            <span aria-label={contar(x.permisos.length, 'permiso')}>
                              {x.permisos.length}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </nav>
          {negocio && servicio && (
            <section className={s.revisionDetalle} aria-labelledby="servicio-elegido">
              <button
                ref={volver}
                type="button"
                className={s.revisionVolver}
                onClick={() => setViendo(false)}
              >
                Volver a la lista
              </button>
              <header>
                <div>
                  <h3 id="servicio-elegido" ref={encabezado} tabIndex={-1}>
                    {servicio.nombre}
                  </h3>
                  <p>{negocio.nombre}</p>
                  {servicio.lugar && <p>{servicio.lugar}</p>}
                </div>
                <Link to={`/admin/negocios/${negocio.negocio}`}>Ver negocio</Link>
              </header>
              <ul>
                {servicio.permisos.map((p) => (
                  <PermisoFila
                    key={p.id}
                    p={p}
                    enLista
                    alCambiar={() => {
                      // Fija el servicio: si era el elegido por omisión, se sigue en su negocio.
                      setElegido({
                        negocio: negocio.negocio,
                        servicio: servicio.nombre,
                        lugar: negocio.servicios.indexOf(servicio),
                      })
                      void cargar()
                      alCambiar()
                    }}
                    alAviso={(tipo, texto) => setAviso({ tipo, texto, clave: ++avisos })}
                  />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </>
  )
}
