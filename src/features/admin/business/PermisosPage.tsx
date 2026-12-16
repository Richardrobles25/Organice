import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { agruparPermisos, type GrupoNegocio } from './agrupar'
import { leerPermisosPorRevisar, type PermisoAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import { PermisoFila } from './PermisoFila'
import { RevisionSeguida } from './RevisionSeguida'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…), por negocio y, dentro, por servicio. Pensada para cientos: los negocios empiezan
// cerrados, hay buscador y filtros, y "Revisar" abre los documentos uno tras otro. Al aprobar los
// obligatorios de un servicio, se publica solo.

let avisos = 0

const FILTROS = { todos: 'Todos', obligatorios: 'Obligatorios', opcionales: 'Opcionales' } as const
type Filtro = keyof typeof FILTROS

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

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
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const [cola, setCola] = useState<PermisoAdmin[]>()

  const encontrados = useMemo(() => {
    const q = normalizar(busqueda.trim())
    return (lista ?? []).filter(
      (p) =>
        !q ||
        normalizar(
          [p.nombreNegocio, p.servicios, p.requisito, p.lugar].filter(Boolean).join(' '),
        ).includes(q),
    )
  }, [lista, busqueda])
  const deFiltro = (f: Filtro) =>
    encontrados.filter((p) => f === 'todos' || p.obligatorio === (f === 'obligatorios'))
  const filtrados = deFiltro(filtro)
  const negocios = agruparPermisos(filtrados)
  const paginas = usePaginas(negocios, 15)

  const enOrden = (grupos: GrupoNegocio[]) =>
    grupos.flatMap((n) => n.servicios.flatMap((x) => x.permisos))
  const quitar = (p: PermisoAdmin) => {
    setLista((l) => l?.filter((x) => x.id !== p.id))
    alCambiar()
  }
  const avisar = (tipo: 'success' | 'error', texto: string) =>
    setAviso({ tipo, texto, clave: ++avisos })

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
      {!lista ? (
        <div className={s.cargando} aria-busy="true" />
      ) : lista.length === 0 ? (
        <p className={s.vacio}>No hay permisos por revisar.</p>
      ) : (
        <>
          <div className={s.resumenPermisos}>
            <h2 className={s.subtitulo}>
              {contar(filtrados.length, 'permiso')} por revisar de{' '}
              {contar(negocios.length, 'negocio')}
            </h2>
            {filtrados.length > 0 && (
              <Button onClick={() => setCola(enOrden(negocios))}>Revisar en orden</Button>
            )}
          </div>
          <Paginacion paginas={paginas} nombre="negocios">
            <input
              type="search"
              className={s.buscarPermiso}
              aria-label="Buscar permisos"
              placeholder="Buscar negocio, servicio o permiso"
              value={busqueda}
              onChange={(ev) => {
                setBusqueda(ev.target.value)
                paginas.irA(0)
              }}
            />
            <div className={e.chips} role="group" aria-label="Filtrar permisos">
              {(Object.keys(FILTROS) as Filtro[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filtro === f}
                  onClick={() => {
                    setFiltro(f)
                    paginas.irA(0)
                  }}
                >
                  {FILTROS[f]} · {deFiltro(f).length}
                </button>
              ))}
            </div>
          </Paginacion>
          {negocios.length === 0 ? (
            <p className={s.vacio}>No encontramos permisos con esa búsqueda.</p>
          ) : (
            <div className={s.listaNegocios}>
              {paginas.visibles.map((n) => {
                // Si solo queda un negocio (por ejemplo, al buscarlo), ya sale abierto.
                const abierto = abiertos[n.negocio] ?? negocios.length === 1
                return (
                  <section key={n.negocio} className={s.grupoNegocio} aria-label={n.nombre}>
                    <header>
                      <h3>
                        <button
                          type="button"
                          aria-expanded={abierto}
                          onClick={() => setAbiertos((a) => ({ ...a, [n.negocio]: !abierto }))}
                        >
                          <svg
                            width="18"
                            height="18"
                            viewBox="0 0 24 24"
                            fill="none"
                            aria-hidden="true"
                          >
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
                              {contar(n.servicios.length, 'servicio')} ·{' '}
                              {contar(n.permisos, 'permiso')} · desde el {formatDate(n.desde)}
                            </small>
                          </span>
                        </button>
                      </h3>
                      {abierto && <Link to={`/admin/negocios/${n.negocio}`}>Ver negocio</Link>}
                      <Button
                        variant="secondary"
                        aria-label={`Revisar los permisos de ${n.nombre}`}
                        onClick={() => setCola(enOrden([n]))}
                      >
                        Revisar
                      </Button>
                    </header>
                    {abierto && (
                      <div className={s.serviciosPermisos}>
                        {n.servicios.map((x) => (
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
                                  alCambiar={() => quitar(p)}
                                  alAviso={avisar}
                                />
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </>
      )}
      {cola && (
        <RevisionSeguida
          cola={cola}
          alDecidir={quitar}
          alCerrar={(decididos) => {
            setCola(undefined)
            if (decididos) avisar('success', `Revisaste ${contar(decididos, 'permiso')}.`)
            // Por si alguien más del equipo revisó otros mientras tanto.
            void cargar()
          }}
        />
      )}
    </>
  )
}
