import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { VerDocumento, VistaDocumento } from '@/features/media'
import { Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { agruparPermisos } from './agrupar'
import { leerPermisosPorRevisar, revisarPermiso, type PermisoAdmin } from './api'
import { MarcoAdmin } from './MarcoAdmin'
import e from '../team/Equipo.module.css'
import a from './Admin.module.css'
import s from './Permisos.module.css'

// Bloque B1 · RF-085 · Permisos de servicios por revisar (licencias, Protección Civil, aviso
// sanitario…), en tres columnas (Figma · "Soporte · Revisión de permisos"): a la izquierda la cola,
// por negocio y servicio; en medio el documento a la vista; a la derecha la decisión. Al decidir se
// pasa solo al siguiente. Al aprobar los obligatorios de un servicio, se publica solo.

const FILTROS = { todos: 'Todos', obligatorios: 'Obligatorios', opcionales: 'Opcionales' } as const
type Filtro = keyof typeof FILTROS
type Decision = 'aprobado' | 'correcciones'
type Aviso = { tipo: 'bien' | 'error'; texto: string }

const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const contar = (n: number, que: string) => `${n} ${que}${n === 1 ? '' : 's'}`

export function PermisosPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="permisos" version={version} ancho="completo">
      <Permisos alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Permisos({ alCambiar }: { alCambiar: () => void }) {
  const { client } = useAuth()
  const [lista, setLista] = useState<PermisoAdmin[]>()
  const [falla, setFalla] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const [elegido, setElegido] = useState<string>()
  const [aviso, setAviso] = useState<Aviso>()
  // En celular se ve una parte a la vez: la cola o el permiso.
  const [viendo, setViendo] = useState(false)
  const cola = useRef<HTMLDivElement>(null)

  const cargar = useCallback(
    () =>
      leerPermisosPorRevisar(client).then(
        (l) => {
          setLista(l)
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
    )
  }, [lista, busqueda, filtro])
  const orden = negocios.flatMap((n) => n.servicios.flatMap((x) => x.permisos))
  const actual = orden.find((p) => p.id === elegido) ?? orden[0]

  // Al pasar al siguiente, su renglón se acerca si no se ve.
  useEffect(() => {
    const renglon = cola.current?.querySelector('[aria-current]')
    if (typeof renglon?.scrollIntoView === 'function') renglon.scrollIntoView({ block: 'nearest' })
  }, [actual?.id])

  function elegir(p: PermisoAdmin) {
    setElegido(p.id)
    setAbiertos((x) => ({ ...x, [p.negocio ?? '']: true }))
  }
  /** El que sigue en la cola; después del último, el primero. */
  function pasar() {
    const i = orden.indexOf(actual)
    const otro = orden[i + 1] ?? orden[0]
    if (otro && otro !== actual) {
      // El negocio que se deja atrás se cierra; la cola queda corta.
      if (otro.negocio !== actual.negocio)
        setAbiertos((x) => ({ ...x, [actual.negocio ?? '']: false }))
      elegir(otro)
    }
  }

  async function decidir(decision: Decision, nota: string) {
    setAviso(undefined)
    try {
      await revisarPermiso(client, actual.id, decision, nota)
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message })
      return
    }
    pasar()
    setLista((l) => l?.filter((x) => x.id !== actual.id))
    setAviso({
      tipo: 'bien',
      texto: `${decision === 'aprobado' ? 'Aprobaste' : 'Pediste corregir'} "${actual.requisito}" de ${actual.nombreNegocio}.`,
    })
    alCambiar()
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
  if (lista.length === 0)
    return (
      <div className={s.mensaje}>
        {aviso && <p role="status">{aviso.texto}</p>}
        <p>No hay permisos por revisar.</p>
      </div>
    )

  return (
    <div className={s.columnas} data-viendo={viendo || undefined}>
      <div className={s.cola}>
        <header>
          <h1>Permisos · {orden.length}</h1>
          <p>Por revisar, el más antiguo primero</p>
          <input
            type="search"
            aria-label="Buscar permisos"
            placeholder="Buscar negocio, servicio o permiso"
            value={busqueda}
            onChange={(ev) => setBusqueda(ev.target.value)}
          />
          <div className={`${e.chips} ${s.filtros}`} role="group" aria-label="Filtrar permisos">
            {(Object.keys(FILTROS) as Filtro[]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filtro === f}
                onClick={() => setFiltro(f)}
              >
                {FILTROS[f]}
              </button>
            ))}
          </div>
        </header>
        <div ref={cola} className={s.negocios}>
          {negocios.length === 0 && (
            <p className={s.sinResultados}>No encontramos permisos con esa búsqueda.</p>
          )}
          {negocios.map((n) => {
            const abierto = abiertos[n.negocio] ?? n.negocio === actual.negocio
            return (
              <section key={n.negocio} aria-label={n.nombre}>
                <button
                  type="button"
                  className={s.negocio}
                  aria-expanded={abierto}
                  onClick={() => setAbiertos((x) => ({ ...x, [n.negocio]: !abierto }))}
                >
                  <span>
                    <strong>{n.nombre}</strong>
                    <small>
                      {contar(n.permisos, 'permiso')} · desde el {formatDate(n.desde)}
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
                {abierto &&
                  n.servicios.map((x) => (
                    <div key={x.nombre} className={s.servicio}>
                      <h2>{x.nombre}</h2>
                      <ul>
                        {x.permisos.map((p) => (
                          <li key={p.id}>
                            <button
                              type="button"
                              aria-current={p === actual || undefined}
                              onClick={() => {
                                setAviso(undefined)
                                elegir(p)
                                setViendo(true)
                              }}
                            >
                              {p.requisito}
                              {!p.obligatorio && <small>Opcional</small>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </section>
            )
          })}
        </div>
      </div>
      {actual && (
        <Permiso
          key={actual.id}
          p={actual}
          aviso={aviso}
          hayOtro={orden.length > 1}
          alDecidir={decidir}
          alSaltar={() => {
            setAviso(undefined)
            pasar()
          }}
          alVolver={() => setViendo(false)}
        />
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
  const corregir = decision === 'correcciones'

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
        <dl className={s.datos}>
          <div>
            <dt>Negocio</dt>
            <dd>
              <Link to={`/admin/negocios/${p.negocio}`}>{p.nombreNegocio}</Link>
            </dd>
          </div>
          <div>
            <dt>Servicio</dt>
            <dd>{p.servicios || 'Sin servicio todavía'}</dd>
          </div>
          {p.emisor && (
            <div>
              <dt>{p.obligatorio ? 'Emite' : 'Sobre este permiso'}</dt>
              <dd>{p.emisor}</dd>
            </div>
          )}
          {p.lugar && (
            <div>
              <dt>Aplica a</dt>
              <dd>{p.lugar}</dd>
            </div>
          )}
          <div>
            <dt>Subido</dt>
            <dd>{formatDate(p.subido)}</dd>
          </div>
        </dl>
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

      <form
        className={s.decision}
        onSubmit={(ev) => {
          ev.preventDefault()
          setEnviando(true)
          void alDecidir(decision, corregir ? nota : '').finally(() => setEnviando(false))
        }}
      >
        <h3>Qué revisar</h3>
        <ul>
          <li>El nombre coincide con el negocio</li>
          {p.lugar && <li>El domicilio coincide con el lugar del servicio</li>}
          <li>Está vigente y se lee bien</li>
        </ul>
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
          disabled={corregir && nota.trim().length < 5}
        >
          {corregir ? 'Pedir corrección' : 'Aprobar permiso'}
        </Button>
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
  )
}
