import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { categoriaDe, MAX_INVITADOS, type Categoria } from '@/features/search/busqueda'
import { Alert, Button, Icon } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, todayIn } from '@/shared/lib/formato'
import { agregar } from './api'
import { aMiFiesta, nombreTipo, type CambioFiesta } from './armador'
import { CampoFecha } from './CampoFecha'
import {
  aComparar,
  grupos,
  guardarLista,
  MAXIMO,
  soloDiferencias,
  turnosPorApartar,
  type Celda,
  type Columna,
} from './comparador'
import { cargarComparacion, INVITADOS_BASE, type Comparacion } from './comparadorApi'
import s from './comparador.module.css'
import { ElegirComparar } from './ElegirComparar'

// RF-025 · La comparación (Figma · "11 a 13 · Comparar salones"). La usan la pantalla /comparar y
// la ventana que se abre encima de la ficha; cada una guarda a su manera lista, fecha e invitados.

export type CambioComparar = { lista?: string[]; fecha?: string; invitados?: number | null }

type Props = {
  categoria: Categoria
  lista: string[]
  fecha: string
  invitados: number | null
  evento: string | null
  enEvento: boolean
  onCambiar: (cambio: CambioComparar) => void
  /** En la ventana de la ficha: el negocio que se está viendo (va primero y no se quita). */
  viendo?: string
  onCerrar?: () => void
}

export function TablaComparar({
  categoria,
  lista,
  fecha,
  invitados,
  evento,
  enEvento,
  onCambiar: ir,
  viendo,
  onCerrar,
}: Props) {
  const { client, session, loading } = useAuth()
  const navigate = useNavigate()
  const textoLista = lista.join(',')

  const [cargado, setCargado] = useState<{ clave: string; datos?: Comparacion }>()
  const [intento, setIntento] = useState(0)
  const [solo, setSolo] = useState(false)
  // `true`: agregar otro. Con un negocio: cambiarlo por otro. Sin nada que comparar, se abre solo.
  const [eligiendo, setEligiendo] = useState<boolean | string>(lista.length === 0)
  const [copiado, setCopiado] = useState(false)
  const [agregando, setAgregando] = useState<string>()
  const [error, setError] = useState<string>()

  const clave = [categoria, textoLista, fecha, invitados, evento, session?.user.id, intento].join(
    '|',
  )
  useEffect(() => {
    if (loading) return
    let vigente = true
    guardarLista(categoria, textoLista ? textoLista.split(',') : [])
    cargarComparacion(client, {
      categoria,
      lista: textoLista ? textoLista.split(',') : [],
      fecha,
      invitados,
      evento,
    }).then(
      (datos) => vigente && setCargado({ clave, datos }),
      () => vigente && setCargado({ clave }),
    )
    return () => {
      vigente = false
    }
  }, [client, loading, clave, categoria, textoLista, fecha, invitados, evento])

  // Escape cierra la ventana; si está abierto el calendario o la lista, primero cierra eso.
  const escucha = Boolean(onCerrar) && eligiendo === false
  useEffect(() => {
    if (!escucha) return
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('[role=dialog] [aria-expanded=true]'))
        onCerrar?.()
    }
    document.addEventListener('keydown', tecla, true)
    return () => document.removeEventListener('keydown', tecla, true)
  }, [escucha, onCerrar])

  const nombre = categoriaDe(categoria).nombre
  const cargando = cargado?.clave !== clave
  const datos = cargado?.datos
  const fiesta = datos?.fiesta
  const diaDe = evento ? (fiesta?.fecha ?? '') : fecha
  const cuantos = evento ? (fiesta?.invitados ?? null) : invitados
  const conFecha = Boolean(diaDe && (!evento || cuantos))
  // Mientras llega lo nuevo se queda a la vista lo anterior, para que la tabla no parpadee.
  const columnas = lista
    .map((slug) => datos?.columnas.find((c) => c.slug === slug))
    .filter((c) => c !== undefined)
  const faltan = cargando ? lista.length - columnas.length : 0

  async function compartir() {
    // Sin la fiesta: quien reciba el enlace ve la misma comparación, no el evento.
    const url = location.origin + aComparar({ categoria, fecha: diaDe, invitados: cuantos }, lista)
    try {
      if (navigator.share) {
        await navigator.share({ title: `Comparar ${nombre.toLowerCase()} en ORGANICE`, url })
        return
      }
      await navigator.clipboard.writeText(url)
      setCopiado(true)
      setTimeout(() => setCopiado(false), 2500)
    } catch (e) {
      if ((e as Error | undefined)?.name !== 'AbortError')
        setError('No pudimos copiar el enlace. Cópialo de la barra de direcciones.')
    }
  }

  async function agregarAFiesta(c: Columna) {
    if (!evento || !c.opcion) return
    setAgregando(c.slug)
    setError(undefined)
    try {
      await agregar(client, evento, c.opcion)
      const cambio: CambioFiesta = {
        tipo: 'agregado',
        negocio: c.nombre,
        foto: c.foto,
        opcion: c.opcion,
      }
      void navigate(aMiFiesta(evento, categoria, enEvento), { state: { cambio } })
    } catch {
      setError('No pudimos agregarlo a tu fiesta. Inténtalo de nuevo.')
      setAgregando(undefined)
    }
  }

  const boton = columnas.length > 0 && (
    <Button variant="secondary" onClick={() => void compartir()}>
      <span role="status">{copiado ? 'Enlace copiado' : 'Compartir comparación'}</span>
    </Button>
  )
  const resumen = (
    <p>
      {lista.length} de {MAXIMO} elegidos
      {evento && fiesta && (
        <>
          {' '}
          · {fiesta.nombre ?? nombreTipo(fiesta.tipo)} ·{' '}
          {fiesta.fecha ? formatDate(fiesta.fecha) : 'sin fecha'}
          {fiesta.invitados ? ` · ${fiesta.invitados} invitados` : ''}
        </>
      )}
    </p>
  )
  /** En la ventana, todo va debajo de su encabezado con la X. */
  const envolver = (contenido: ReactNode) =>
    onCerrar ? (
      <>
        <header>
          <div>
            <h2 id="comparar-ventana">Comparar {nombre.toLowerCase()}</h2>
            {resumen}
          </div>
          <button
            type="button"
            className={s.cerrar}
            aria-label="Cerrar"
            autoFocus
            onClick={onCerrar}
          >
            ×
          </button>
        </header>
        <div className={s.cuerpo}>{contenido}</div>
      </>
    ) : (
      contenido
    )

  if (cargado && !cargando && !datos)
    return envolver(
      <div className={s.mensaje}>
        <Alert type="error" title="No pudimos cargar la comparación">
          Revisa tu internet y vuelve a intentarlo.
        </Alert>
        <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
          Reintentar
        </Button>
      </div>,
    )
  if (evento && !cargando && !fiesta)
    return envolver(
      <p className={s.mensaje}>
        No encontramos esa fiesta.{' '}
        {session ? (
          <Link to="/cuenta/eventos">Ir a Mis eventos</Link>
        ) : (
          <Link
            to={`/iniciar-sesion?${new URLSearchParams({ desde: aComparar({ categoria, evento, enEvento }, lista) })}`}
          >
            Iniciar sesión
          </Link>
        )}
      </p>,
    )

  const todos = grupos(columnas, { conFecha, invitados: cuantos })
  const visibles = solo && columnas.length > 1 ? soloDiferencias(todos) : todos
  const huecos = columnas.length + faltan < MAXIMO ? 1 : 0
  const relleno = faltan + huecos
  const ancho = 1 + columnas.length + relleno
  const ficha = (c: Columna) =>
    `/negocio/${c.slug}?${new URLSearchParams({
      categoria,
      ...(evento
        ? { evento, ...(enEvento && { desde: 'evento' }) }
        : { ...(fecha && { fecha }), ...(invitados && { invitados: String(invitados) }) }),
    })}`

  const elegir = eligiendo !== false && (
    <ElegirComparar
      key={String(eligiendo)}
      categoria={categoria}
      fecha={diaDe}
      invitados={cuantos}
      evento={evento}
      lista={lista}
      cambiar={typeof eligiendo === 'string' ? eligiendo : undefined}
      parecidoA={columnas[0]}
      dentro={Boolean(onCerrar)}
      onCerrar={() => setEligiendo(false)}
      onListo={(nueva) => {
        setEligiendo(false)
        ir({ lista: nueva })
      }}
    />
  )
  // En la ventana se elige ahí mismo, en vez de abrir otra encima.
  if (onCerrar && elegir) return elegir

  return envolver(
    <>
      {!onCerrar && (
        <>
          <nav className={s.ruta} aria-label="Ruta">
            {evento ? (
              <Link to={aMiFiesta(evento, categoria, enEvento)}>Mi fiesta</Link>
            ) : (
              <Link to="/">Inicio</Link>
            )}{' '}
            / <span aria-current="page">Comparar {nombre.toLowerCase()}</span>
          </nav>
          <header className={s.cabecera}>
            <div>
              <h1>Comparar {nombre.toLowerCase()}</h1>
              {resumen}
            </div>
            {boton}
          </header>
        </>
      )}

      {!evento && (
        <div className={s.datos}>
          <CampoFecha
            valor={fecha}
            hoy={todayIn()}
            etiqueta="Fecha de tu fiesta"
            onCambio={(f) => ir({ fecha: f })}
          />
          <CampoInvitados
            key={invitados}
            valor={invitados}
            onCambio={(n) => ir({ invitados: n })}
          />
          {!fecha && <p>Elige la fecha para ver el precio de ese día y quién está libre.</p>}
        </div>
      )}
      {evento && fiesta && !conFecha && (
        <Alert type="warning" title="A tu fiesta le falta la fecha o los invitados">
          <Link to={aMiFiesta(evento, categoria, enEvento)}>Complétalos</Link> para ver el precio y
          quién está libre.
        </Alert>
      )}
      {error && <Alert type="error" title={error} />}

      {lista.length === 0 ? (
        <section className={s.vacio}>
          <h2>Todavía no eliges a quién comparar</h2>
          <p>Elige hasta {MAXIMO} y velos lado a lado: precio, capacidad, qué incluyen y más.</p>
          <Button onClick={() => setEligiendo(true)}>Elegir {nombre.toLowerCase()}</Button>
        </section>
      ) : (
        <>
          <div className={s.leyenda}>
            <label className={s.interruptor}>
              <input
                type="checkbox"
                role="switch"
                checked={solo}
                disabled={columnas.length < 2}
                onChange={(e) => setSolo(e.target.checked)}
              />
              Mostrar solo diferencias
            </label>
            <p>
              <span className={s.mejor}>Mejor</span> de los elegidos
            </p>
          </div>

          {!cargando && columnas.length < lista.length && (
            <Alert
              type="warning"
              title="Uno de los negocios ya no está publicado en esta categoría"
            >
              <button
                type="button"
                className={s.enlace}
                onClick={() => ir({ lista: columnas.map((c) => c.slug) })}
              >
                Quitarlo de la comparación
              </button>
            </Alert>
          )}

          <div className={s.marco} tabIndex={0} role="region" aria-label="Tabla de comparación">
            <table
              className={s.tabla}
              style={{ '--columnas': ancho - 1 } as CSSProperties}
              aria-busy={cargando}
            >
              <thead>
                <tr>
                  <td />
                  {columnas.map((c, i) => (
                    <td key={c.slug} className={s.negocio} style={{ '--i': i } as CSSProperties}>
                      <Link to={ficha(c)} tabIndex={-1} aria-hidden="true">
                        {c.foto ? <img src={fotoChica(c.foto)} alt="" /> : <span />}
                      </Link>
                    </td>
                  ))}
                  {Array.from({ length: faltan }, (_, i) => (
                    <td key={`f${i}`}>
                      <div className={s.hueso} />
                    </td>
                  ))}
                  {huecos > 0 && (
                    <td className={s.hueco}>
                      <button type="button" onClick={() => setEligiendo(true)}>
                        <span aria-hidden="true">+</span>
                        <strong>Agregar otro</strong>
                        <small>Puedes comparar hasta {MAXIMO}</small>
                      </button>
                    </td>
                  )}
                </tr>
                <tr className={s.nombres}>
                  <td />
                  {columnas.map((c) => (
                    <th key={c.slug} scope="col">
                      <Link to={ficha(c)}>{c.nombre}</Link>
                    </th>
                  ))}
                  {relleno > 0 && <td colSpan={relleno} aria-hidden="true" />}
                </tr>
                <tr className={s.botones}>
                  <td />
                  {columnas.map((c) => (
                    <td key={c.slug}>
                      {c.slug === viendo ? (
                        <span className={s.viendo}>Estás viendo este</span>
                      ) : (
                        <div>
                          <button
                            type="button"
                            aria-label={`Cambiar ${c.nombre}`}
                            onClick={() => setEligiendo(c.slug)}
                          >
                            Cambiar
                          </button>
                          <button
                            type="button"
                            aria-label={`Quitar ${c.nombre}`}
                            onClick={() => ir({ lista: lista.filter((x) => x !== c.slug) })}
                          >
                            Quitar
                          </button>
                        </div>
                      )}
                    </td>
                  ))}
                  {relleno > 0 && <td colSpan={relleno} aria-hidden="true" />}
                </tr>
              </thead>
              {visibles.map((g) => (
                <tbody key={g.nombre}>
                  <tr className={s.grupo}>
                    <th colSpan={ancho} scope="colgroup">
                      <span>
                        {g.nombre === 'Disponibilidad' && diaDe
                          ? `Disponibilidad el ${formatDate(diaDe)}`
                          : g.nombre}
                      </span>
                    </th>
                  </tr>
                  {g.filas.map((f) => (
                    <tr key={f.nombre} data-fuerte={f.fuerte || undefined}>
                      <th scope="row">{f.nombre}</th>
                      {f.celdas.map((c, i) => (
                        <td key={columnas[i].slug} data-tipo={c.tipo}>
                          <Contenido celda={c} />
                        </td>
                      ))}
                      {relleno > 0 && <td colSpan={relleno} aria-hidden="true" />}
                    </tr>
                  ))}
                </tbody>
              ))}
              {visibles.length === 0 && columnas.length > 1 && (
                <tbody>
                  <tr>
                    <td colSpan={ancho} className={s.iguales}>
                      En lo que se compara aquí, son iguales.
                    </td>
                  </tr>
                </tbody>
              )}
              {columnas.length > 0 && (
                <tfoot>
                  <tr>
                    <td />
                    {columnas.map((c) => (
                      <td key={c.slug}>
                        <Acciones
                          columna={c}
                          fecha={conFecha && !evento ? fecha : ''}
                          invitados={cuantos}
                          enFiesta={Boolean(evento)}
                          ficha={c.slug === viendo ? undefined : ficha(c)}
                          ocupado={agregando === c.slug}
                          onAgregar={() => void agregarAFiesta(c)}
                        />
                      </td>
                    ))}
                    {relleno > 0 && <td colSpan={relleno} aria-hidden="true" />}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {conFecha && (
            <p className={s.nota}>
              La disponibilidad y los precios corresponden al {formatDate(diaDe)} para{' '}
              {cuantos ?? INVITADOS_BASE} invitados. Todavía no se cobra nada.
            </p>
          )}
          {onCerrar && boton}
        </>
      )}

      {!onCerrar && elegir}
    </>,
  )
}

function Contenido({ celda }: { celda: Celda }) {
  return (
    <span className={s.celda}>
      {celda.tipo === 'estrella' && <Icon name="star" size={14} />}
      {celda.tipo === 'si' && <i aria-hidden="true">✓</i>}
      {celda.tipo === 'no' && <i aria-hidden="true">–</i>}
      {celda.tipo === 'extra' && <i aria-hidden="true">+</i>}
      {(celda.tipo === 'libre' || celda.tipo === 'parcial' || celda.tipo === 'ocupado') && (
        <i className={s.punto} aria-hidden="true" />
      )}
      {celda.texto}
      {celda.mejor && <span className={s.mejor}>Mejor</span>}
    </span>
  )
}

/** RF-025 · Reservar directo desde la comparación (o agregarlo a la fiesta). */
function Acciones({
  columna: c,
  fecha,
  invitados,
  enFiesta,
  ficha,
  ocupado,
  onAgregar,
}: {
  columna: Columna
  fecha: string
  invitados: number | null
  enFiesta: boolean
  /** Sin ella, el negocio es el que ya se está viendo. */
  ficha?: string
  ocupado: boolean
  onAgregar: () => void
}) {
  if (enFiesta)
    return (
      <div className={s.acciones}>
        {c.puesto ? (
          <p>{c.puesto.booking_id ? '✓ Ya lo apartaste' : '✓ Ya está en tu fiesta'}</p>
        ) : (
          c.opcion && (
            <Button fullWidth loading={ocupado} onClick={onAgregar}>
              Agregar a mi fiesta
            </Button>
          )
        )}
        {ficha && <Link to={ficha}>Ver ficha</Link>}
      </div>
    )
  const turnos = fecha ? turnosPorApartar(c, invitados) : []
  return (
    <div className={s.acciones}>
      {turnos.length > 0 && <small>Apartar turno</small>}
      {turnos.map((t) => (
        <Link
          key={t.id}
          className={s.apartar}
          aria-label={`Apartar turno ${t.nombre} en ${c.nombre}`}
          to={`/reservar?${new URLSearchParams({
            servicio: c.servicio.id,
            turno: t.id,
            fecha,
            invitados: String(
              invitados ?? Math.min(INVITADOS_BASE, c.servicio.capacityMax ?? INVITADOS_BASE),
            ),
          })}`}
        >
          {t.nombre}
        </Link>
      ))}
      {ficha && <Link to={ficha}>Ver ficha</Link>}
    </div>
  )
}

function CampoInvitados({
  valor,
  onCambio,
}: {
  valor: number | null
  onCambio: (n: number | null) => void
}) {
  const [texto, setTexto] = useState(valor ? String(valor) : '')
  const guardar = () => {
    const n = Math.min(Number(texto), MAX_INVITADOS) || null
    if (n !== valor) onCambio(n)
  }
  return (
    <label className={s.campo}>
      Invitados
      <input
        inputMode="numeric"
        value={texto}
        placeholder={String(INVITADOS_BASE)}
        onChange={(e) => setTexto(e.target.value.replace(/\D/g, '').slice(0, 4))}
        onBlur={guardar}
        onKeyDown={(e) => e.key === 'Enter' && guardar()}
      />
    </label>
  )
}
