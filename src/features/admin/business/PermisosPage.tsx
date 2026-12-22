import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { VerDocumento, VistaDocumento } from '@/features/media'
import { Button } from '@/shared/components'
import { useEnPestana } from '@/shared/lib/enPestana'
import { formatDate } from '@/shared/lib/formato'
import {
  contarFotos,
  leerFotosPorRevisar,
  revisarFotos,
  type DecisionFotos,
  type FotoPorRevisar,
  type LugarFotos,
} from '../fotos/api'
import { RevisarFotos } from '../fotos/RevisarFotos'
import { agruparPermisos, POR_PAGINA } from './agrupar'
import { leerPermisosPorRevisar, revisarPermiso, type PermisoAdmin } from './api'
import { usePaginas } from '../team/paginas'
import { NegocioEnCola, PaginasDeCola } from './Cola'
import { ComprobarPermiso } from './ComprobarPermiso'
import { normalizar } from './comprobar'
import { MarcoAdmin } from './MarcoAdmin'
import e from '../team/Equipo.module.css'
import a from './Admin.module.css'
import s from './Permisos.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…), en tres columnas (Figma · "Soporte · Revisión de permisos"): a la izquierda la cola,
// por negocio y servicio (empieza cerrada y sin nada elegido); en medio el documento a la vista; a la
// derecha lo que el sistema comprobó y la decisión. Al decidir se pasa solo al siguiente. Al aprobar
// los obligatorios de un servicio, se publica solo. Las fotos de un servicio nuevo salen aquí mismo,
// como un renglón más del servicio (RF-094); las que se agregan después van en la cola de Fotos.

const FILTROS = { todos: 'Todos', obligatorios: 'Obligatorios', opcionales: 'Opcionales' } as const
type Filtro = keyof typeof FILTROS
type Decision = 'aprobado' | 'correcciones'
type Aviso = { tipo: 'bien' | 'error'; texto: string }
/** Un renglón de la cola: un permiso o las fotos de un servicio. */
type Renglon = { id: string; negocio: string; nombreNegocio: string } & (
  { permiso: PermisoAdmin; fotos?: undefined } | { fotos: LugarFotos; permiso?: undefined }
)

const contar = (n: number, que: string) => `${n} ${que}${n === 1 ? '' : 's'}`

/** "2 permisos y 4 fotos". */
function resumen(permisos: number, fotos: LugarFotos[]) {
  const cuantas = fotos.reduce((n, l) => n + l.fotos.length, 0)
  return [permisos && contar(permisos, 'permiso'), cuantas && contarFotos(cuantas)]
    .filter(Boolean)
    .join(' y ')
}

export function PermisosPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="permisos" version={version} ancho="completo">
      <Permisos alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Permisos({ alCambiar }: { alCambiar: () => void }) {
  const { client, session } = useAuth()
  const [params] = useSearchParams()
  const [lista, setLista] = useState<PermisoAdmin[]>()
  const [fotos, setFotos] = useState<FotoPorRevisar[]>([])
  const [falla, setFalla] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const [elegido, setElegido] = useEnPestana<string | undefined>(
    `organice.permisos.${session?.user.id}`,
    undefined,
    params.get('ver') ?? undefined,
  )
  const [aviso, setAviso] = useState<Aviso>()
  // En celular se ve una parte a la vez: la cola o el permiso.
  const [viendo, setViendo] = useState(params.has('ver'))
  const cola = useRef<HTMLDivElement>(null)

  const cargar = useCallback(
    () =>
      Promise.all([leerPermisosPorRevisar(client), leerFotosPorRevisar(client)]).then(
        ([l, f]) => {
          setLista(l)
          setFotos(f.filter((x) => x.primera))
          setFalla(false)
        },
        () => setFalla(true),
      ),
    [client],
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  const negocios = useMemo(() => {
    const q = normalizar(busqueda.trim())
    return agruparPermisos(
      (lista ?? []).filter(
        (p) =>
          (filtro === 'todos' || p.obligatorio === (filtro === 'obligatorios')) &&
          (!q ||
            normalizar(
              [p.nombreNegocio, p.servicios, p.requisito, p.lugar].filter(Boolean).join(' '),
            ).includes(q)),
      ),
      filtro === 'todos'
        ? fotos.filter(
            (f) => !q || normalizar(`${f.nombre_negocio} ${f.nombre_servicio} fotos`).includes(q),
          )
        : [],
    )
  }, [lista, fotos, busqueda, filtro])
  const orden = negocios.flatMap((n) =>
    n.servicios.flatMap((x): Renglon[] => {
      const suyo = { negocio: n.negocio, nombreNegocio: n.nombre }
      return [
        ...x.permisos.map((permiso) => ({ ...suyo, id: permiso.id, permiso })),
        ...x.fotos.map((f) => ({ ...suyo, id: `fotos:${f.clave}`, fotos: f })),
      ]
    }),
  )
  const actual = orden.find((p) => p.id === elegido)
  const paginas = usePaginas(
    negocios,
    POR_PAGINA,
    actual ? negocios.findIndex((n) => n.negocio === actual.negocio) : -1,
  )
  // Cada página se empieza a ver desde arriba.
  useEffect(() => {
    if (cola.current) cola.current.scrollTop = 0
  }, [paginas.pagina])

  // Al pasar al siguiente, su renglón se acerca si no se ve.
  useEffect(() => {
    const renglon = cola.current?.querySelector('[aria-current]')
    if (typeof renglon?.scrollIntoView === 'function') renglon.scrollIntoView({ block: 'nearest' })
  }, [actual?.id])

  function elegir(r: Renglon) {
    setElegido(r.id)
    setAbiertos((x) => ({ ...x, [r.negocio]: true }))
  }
  /** Pasa al que sigue en la cola; después del último, al primero. */
  function pasar(desde: Renglon) {
    const otro = orden[orden.indexOf(desde) + 1] ?? orden[0]
    if (otro === desde) return setElegido(undefined)
    // El negocio que se deja atrás se cierra; la cola queda corta.
    if (otro.negocio !== desde.negocio) setAbiertos((x) => ({ ...x, [desde.negocio]: false }))
    elegir(otro)
  }
  function abrirOCerrar(negocio: string, abierto: boolean) {
    setAbiertos((x) => ({ ...x, [negocio]: !abierto }))
    // Al cerrar el negocio que se estaba viendo, la derecha queda en blanco.
    if (abierto && actual?.negocio === negocio) {
      setElegido(undefined)
      setAviso(undefined)
    }
  }

  async function decidir(r: Renglon, p: PermisoAdmin, decision: Decision, nota: string) {
    setAviso(undefined)
    try {
      await revisarPermiso(client, p.id, decision, nota)
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message })
      return
    }
    pasar(r)
    setLista((l) => l?.filter((x) => x.id !== p.id))
    setAviso({
      tipo: 'bien',
      texto: `${decision === 'aprobado' ? 'Aprobaste' : 'Pediste corregir'} "${p.requisito}" de ${r.nombreNegocio}.`,
    })
    alCambiar()
  }

  async function decidirFotos(
    r: Renglon,
    lugar: LugarFotos,
    ids: string[],
    decision: DecisionFotos,
    nota: string,
  ) {
    setAviso(undefined)
    try {
      await revisarFotos(client, ids, decision, nota)
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message })
      return false
    }
    if (ids.length === lugar.fotos.length) pasar(r)
    setFotos((l) => l.filter((f) => !ids.includes(f.id)))
    setAviso({
      tipo: 'bien',
      texto: `${decision === 'aprobado' ? 'Aprobaste' : 'Rechazaste'} ${contarFotos(ids.length)} de ${lugar.nombre}.`,
    })
    alCambiar()
    return true
  }

  if (falla)
    return (
      <div className={s.mensaje} role="alert">
        <p>No pudimos cargar los permisos.</p>
        <Button variant="secondary" onClick={() => void cargar()}>
          Intentar de nuevo
        </Button>
      </div>
    )
  if (!lista) return <div className={a.cargando} aria-busy="true" />
  if (lista.length === 0 && fotos.length === 0)
    return (
      <div className={s.mensaje}>
        {aviso && <p role="status">{aviso.texto}</p>}
        <p>No hay permisos por revisar.</p>
      </div>
    )

  return (
    <div className={s.columnas} data-viendo={(viendo && !!actual) || undefined}>
      <div className={s.cola}>
        <header>
          <h1>Permisos · {orden.length}</h1>
          <p>Documentos y fotos de servicios nuevos</p>
          <input
            type="search"
            aria-label="Buscar permisos"
            placeholder="Buscar negocio, servicio o permiso"
            value={busqueda}
            onChange={(ev) => {
              setBusqueda(ev.target.value)
              paginas.irA(0)
            }}
          />
          <div className={`${e.chips} ${s.filtros}`} role="group" aria-label="Filtrar permisos">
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
                {FILTROS[f]}
              </button>
            ))}
          </div>
        </header>
        <PaginasDeCola paginas={paginas} />
        <div ref={cola} className={s.negocios}>
          {negocios.length === 0 && (
            <p className={s.sinResultados}>No encontramos permisos con esa búsqueda.</p>
          )}
          {paginas.visibles.map((n) => {
            // Al buscar, si quedan pocos negocios ya salen abiertos.
            const abierto =
              abiertos[n.negocio] ??
              (n.negocio === actual?.negocio || (busqueda.trim() !== '' && negocios.length <= 3))
            return (
              <NegocioEnCola
                key={n.negocio}
                nombre={n.nombre}
                detalle={`${resumen(
                  n.permisos,
                  n.servicios.flatMap((x) => x.fotos),
                )} · desde el ${formatDate(n.desde)}`}
                abierto={abierto}
                alAlternar={() => abrirOCerrar(n.negocio, abierto)}
              >
                {n.servicios.map((x) => (
                  <div key={x.nombre} className={s.servicio}>
                    <h2>
                      <span>{x.nombre}</span>
                      <small>{resumen(x.permisos.length, x.fotos)}</small>
                    </h2>
                    <ul>
                      {x.permisos.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            aria-current={p === actual?.permiso || undefined}
                            onClick={() => {
                              setAviso(undefined)
                              elegir({
                                id: p.id,
                                negocio: n.negocio,
                                nombreNegocio: n.nombre,
                                permiso: p,
                              })
                              setViendo(true)
                            }}
                          >
                            {p.requisito}
                            {!p.obligatorio && <small>Opcional</small>}
                          </button>
                        </li>
                      ))}
                      {x.fotos.map((f) => (
                        <li key={f.clave}>
                          <button
                            type="button"
                            aria-current={f.clave === actual?.fotos?.clave || undefined}
                            onClick={() => {
                              setAviso(undefined)
                              elegir({
                                id: `fotos:${f.clave}`,
                                negocio: n.negocio,
                                nombreNegocio: n.nombre,
                                fotos: f,
                              })
                              setViendo(true)
                            }}
                          >
                            {x.fotos.length > 1 ? `Fotos de ${f.nombre}` : 'Fotos'}
                            <small>{contarFotos(f.fotos.length)}</small>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </NegocioEnCola>
            )
          })}
        </div>
      </div>
      {actual?.fotos ? (
        <RevisarFotos
          key={actual.id}
          negocio={{ negocio: actual.negocio, nombre: actual.nombreNegocio }}
          lugar={actual.fotos}
          aviso={aviso}
          alDecidir={(ids, decision, nota) =>
            decidirFotos(actual, actual.fotos, ids, decision, nota)
          }
          alVolver={() => setViendo(false)}
        />
      ) : actual ? (
        <Permiso
          key={actual.id}
          p={actual.permiso}
          aviso={aviso}
          hayOtro={orden.length > 1}
          alDecidir={(decision, nota) => decidir(actual, actual.permiso, decision, nota)}
          alSaltar={() => {
            setAviso(undefined)
            pasar(actual)
          }}
          alVolver={() => setViendo(false)}
        />
      ) : (
        <div className={`${s.mensaje} ${s.enBlanco}`}>
          <p>Elige un permiso de la lista para ver su documento o sus fotos.</p>
        </div>
      )}
    </div>
  )
}

function Permiso({
  p,
  aviso,
  hayOtro,
  alDecidir,
  alSaltar,
  alVolver,
}: {
  p: PermisoAdmin
  aviso?: Aviso
  hayOtro: boolean
  alDecidir: (decision: Decision, nota: string) => Promise<void>
  alSaltar: () => void
  alVolver: () => void
}) {
  const [decision, setDecision] = useState<Decision>('aprobado')
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [vencido, setVencido] = useState(false)
  const corregir = decision === 'correcciones'

  // La calle en grande y lo demás de la dirección debajo.
  const [calle, ...resto] = (p.lugar ?? '').split(', ')
  return (
    <div className={s.permiso}>
      <div className={s.detalle}>
        <button type="button" className={s.volver} onClick={alVolver}>
          Volver a la lista
        </button>
        <div className={s.titulo}>
          <h2>{p.requisito}</h2>
          <span>{p.obligatorio ? 'Obligatorio' : 'Opcional'}</span>
        </div>
        <div className={s.ficha}>
          <dl>
            <div>
              <dt>Negocio</dt>
              <dd>
                <Link to={`/admin/negocios/${p.negocio}`}>{p.nombreNegocio}</Link>
              </dd>
              <dd>{p.servicios || 'Sin servicio todavía'}</dd>
            </div>
            {p.lugar && (
              <div>
                <dt>Aplica a</dt>
                <dd>{calle}</dd>
                {resto.length > 0 && <dd>{resto.join(', ')}</dd>}
              </div>
            )}
            <div>
              <dt>{!p.emisor ? 'Subido' : p.obligatorio ? 'Emite' : 'Sobre este permiso'}</dt>
              <dd>{p.emisor || formatDate(p.subido)}</dd>
              {p.emisor && <dd>Subido el {formatDate(p.subido)}</dd>}
            </div>
          </dl>
        </div>
        <div className={s.documento}>
          <div>
            <strong>{p.archivo ?? 'Documento'}</strong>
            <VerDocumento
              ruta={p.ruta}
              titulo={p.requisito}
              nombre={p.archivo}
              texto="Ver en grande"
              className={s.grande}
            />
          </div>
          <VistaDocumento ruta={p.ruta} titulo={p.requisito} />
        </div>
      </div>

      <div className={s.decision}>
        <h3>Qué revisar</h3>
        <ul>
          <li>Es el documento que pedimos y se lee bien</li>
          {p.lugar && <li>El domicilio coincide con el lugar del servicio</li>}
          <li>Los datos de abajo son los del documento</li>
        </ul>
        <ComprobarPermiso p={p} alComprobar={(c) => setVencido(c.vencido)} />
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            setEnviando(true)
            void alDecidir(decision, corregir ? nota : '').finally(() => setEnviando(false))
          }}
        >
          <fieldset disabled={enviando}>
            <legend>Decisión</legend>
            <label>
              <input
                type="radio"
                name="decision"
                checked={!corregir}
                onChange={() => setDecision('aprobado')}
              />
              <span>
                Aprobar
                <small>
                  {p.obligatorio
                    ? 'El servicio se publica al tener todos los obligatorios'
                    : 'No detiene la publicación del servicio'}
                </small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="decision"
                checked={corregir}
                onChange={() => setDecision('correcciones')}
              />
              <span>
                Pedir corrección
                <small>Con nota; el proveedor la ve</small>
              </span>
            </label>
          </fieldset>
          {corregir && (
            <label className={a.campoNota}>
              <span>¿Qué tiene que corregir?</span>
              <textarea
                rows={3}
                autoFocus
                value={nota}
                maxLength={300}
                placeholder="Ej. La licencia está vencida; sube la vigente."
                onChange={(ev) => setNota(ev.target.value)}
              />
            </label>
          )}
          <Button
            type="submit"
            className={s.enviar}
            loading={enviando}
            disabled={corregir ? nota.trim().length < 5 : vencido}
          >
            {corregir ? 'Pedir corrección' : 'Aprobar permiso'}
          </Button>
          {vencido && !corregir && (
            <p className={s.aviso} data-tipo="error">
              Ya venció: pide la corrección para que suban el vigente.
            </p>
          )}
          {hayOtro && (
            <button type="button" className={s.saltar} disabled={enviando} onClick={alSaltar}>
              Dejar para después
            </button>
          )}
          <p>Le avisamos al proveedor y queda en la bitácora.</p>
          {aviso && (
            <p
              className={s.aviso}
              data-tipo={aviso.tipo}
              role={aviso.tipo === 'error' ? 'alert' : 'status'}
            >
              {aviso.texto}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
