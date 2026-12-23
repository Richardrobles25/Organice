import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Marco } from '@/features/bookings/Marco'
import {
  DEVOLUCION,
  devolucionAlApartar,
  enOracion,
  tiempoParaPagar,
} from '@/features/bookings/plazos'
import { CATEGORIAS, type Categoria } from '@/features/search/busqueda'
import { Alert, Button, ProviderCard, Select } from '@/shared/components'
import { ContractError, type PaymentMethod } from '@/shared/contracts'
import { formatDate, formatMoney, todayIn } from '@/shared/lib/formato'
import {
  apartarTodo,
  guardarEvento,
  guardarPaso,
  leerBorradores,
  leerElegidos,
  leerEvento,
  leerOpciones,
  quitar,
  type Borrador,
  type Opcion,
} from './api'
import {
  cuentas,
  MOMENTOS,
  nombreTipo,
  PASOS,
  revisar,
  TIPOS,
  type Elegido,
  type Formulario,
} from './armador'
import s from './armador.module.css'
import { AvisoFiesta } from './AvisoFiesta'
import { CampoFecha } from './CampoFecha'
import { aComparar } from './comparador'
import { useCambio } from './useCambio'

// Bloque A4 · RF-027, RF-029 y RF-030 · Armador de fiesta (Figma · "Armador · tu evento",
// "· servicios" y "· resumen"). Tres pasos: los datos de la fiesta, los servicios libres ese día
// y el resumen para apartar todo junto. Todo se guarda solo, así que se puede dejar y retomar.

const dinero = (n: number) => formatMoney(n, { cents: false })
const FORMAS: { id: PaymentMethod; nombre: string }[] = [
  { id: 'tarjeta', nombre: 'Tarjeta' },
  { id: 'oxxo', nombre: 'Efectivo en OXXO' },
  { id: 'spei', nombre: 'Transferencia SPEI' },
]

export function ArmadorPage() {
  const { id } = useParams()
  return (
    <Marco activo="/armar" titulo="Arma tu fiesta">
      {id ? <Armador key={id} id={id} /> : <Nuevo />}
    </Marco>
  )
}

function Cabecera({ titulo, paso }: { titulo: string; paso: number }) {
  return (
    <header className={s.cabecera}>
      <h1>{titulo}</h1>
      <p>
        Paso {paso} de {PASOS.length} · {PASOS[paso - 1]}
      </p>
      <div
        className={s.avance}
        role="progressbar"
        aria-label="Avance del armador"
        aria-valuemin={1}
        aria-valuemax={PASOS.length}
        aria-valuenow={paso}
      >
        <span style={{ width: `${(paso / PASOS.length) * 100}%` }} />
      </div>
    </header>
  )
}

// ------------------------------------------------------------ Paso 1 · Tu evento
function Nuevo() {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const [borradores, setBorradores] = useState<Borrador[]>([])

  useEffect(() => {
    let vigente = true
    leerBorradores(client).then(
      (l) => vigente && setBorradores(l),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client])

  return (
    <div className={s.pagina}>
      <Cabecera titulo="Arma tu fiesta" paso={1} />
      {borradores.length > 0 && (
        <section className={s.tarjeta} aria-labelledby="guardadas">
          <h2 id="guardadas">Tus fiestas guardadas</h2>
          <ul className={s.guardadas}>
            {borradores.map((b) => (
              <li key={b.id}>
                <span>
                  <strong>{b.nombre ?? nombreTipo(b.tipo)}</strong>
                  {b.fecha ? formatDate(b.fecha) : 'Sin fecha'}
                  {b.invitados ? ` · ${b.invitados} invitados` : ''}
                </span>
                <Link to={`/armar/${b.id}`} className={s.enlaceBoton}>
                  Seguir armando
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <TuEvento
        boton="Ver servicios libres"
        onGuardar={async (datos) => {
          const id = await guardarEvento(client, session!.user.id, datos)
          navigate(`/armar/${id}?paso=2`)
        }}
      />
    </div>
  )
}

export function TuEvento({
  evento,
  boton,
  onGuardar,
}: {
  evento?: Borrador
  boton: string
  onGuardar: (datos: Exclude<ReturnType<typeof revisar>, string>) => Promise<void>
}) {
  const hoy = todayIn()
  const [f, setF] = useState<Formulario>({
    tipo: evento?.tipo ?? 'xv',
    fecha: evento?.fecha ?? '',
    invitados: evento?.invitados ? String(evento.invitados) : '',
    presupuesto: evento?.presupuesto ? String(evento.presupuesto) : '',
    momento: evento?.momento ?? 'noche',
  })
  const [error, setError] = useState<string>()
  const [enviando, setEnviando] = useState(false)
  const cambiar = (campo: Partial<Formulario>) => setF((antes) => ({ ...antes, ...campo }))

  async function enviar(e: FormEvent) {
    e.preventDefault()
    const datos = revisar(f, hoy)
    if (typeof datos === 'string') return setError(datos)
    setError(undefined)
    setEnviando(true)
    try {
      await onGuardar(datos)
    } catch {
      setError('No pudimos guardar tu fiesta. Revisa tu internet e inténtalo de nuevo.')
      setEnviando(false)
    }
  }

  return (
    <form className={s.formulario} onSubmit={(e) => void enviar(e)} noValidate>
      <div className={s.tarjeta}>
        <label className={s.campo}>
          Tipo de evento
          <Select
            value={f.tipo}
            options={TIPOS.map((x) => ({ value: x.valor, label: x.nombre }))}
            onChange={(tipo) => cambiar({ tipo })}
          />
        </label>
        <CampoFecha valor={f.fecha} hoy={hoy} onCambio={(fecha) => cambiar({ fecha })} />
        <label className={s.campo}>
          Invitados
          <input
            inputMode="numeric"
            value={f.invitados}
            placeholder="150"
            onChange={(e) => cambiar({ invitados: e.target.value.replace(/\D/g, '').slice(0, 4) })}
          />
        </label>
        <label className={s.campo}>
          Presupuesto total (opcional)
          <input
            inputMode="numeric"
            value={f.presupuesto}
            placeholder="$120,000"
            onChange={(e) =>
              cambiar({ presupuesto: e.target.value.replace(/[^\d]/g, '').slice(0, 9) })
            }
          />
        </label>
        <fieldset className={s.campo}>
          <legend>Turno</legend>
          <div className={s.pastillas}>
            {MOMENTOS.map((m) => (
              <button
                key={m.valor}
                type="button"
                aria-pressed={f.momento === m.valor}
                onClick={() => cambiar({ momento: m.valor })}
              >
                {m.nombre}
              </button>
            ))}
          </div>
        </fieldset>
      </div>
      <div className={s.nota}>
        <Escudo />
        <span>
          <strong>Solo verás lo libre</strong>
          Mostramos únicamente los servicios disponibles para tu fecha.
        </span>
      </div>
      {error && <Alert type="error" title={error} />}
      <Button type="submit" fullWidth loading={enviando}>
        {boton}
      </Button>
    </form>
  )
}

// ------------------------------------------------------------ Evento ya guardado (pasos 1 a 3)
function Armador({ id }: { id: string }) {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const [evento, setEvento] = useState<Borrador | null>()
  const [elegidos, setElegidos] = useState<Elegido[]>()
  const [error, setError] = useState(false)
  const [cambio, setCambio] = useCambio()

  const cargarElegidos = useCallback(
    () => leerElegidos(client, id).then(setElegidos, () => setError(true)),
    [client, id],
  )
  useEffect(() => {
    let vigente = true
    leerEvento(client, id).then(
      (e) => vigente && setEvento(e),
      () => vigente && setEvento(null),
    )
    void cargarElegidos()
    return () => {
      vigente = false
    }
  }, [client, id, cargarElegidos])

  if (evento === undefined) return <div className={s.cargando} aria-busy="true" />
  if (evento === null)
    return (
      <p className={s.vacio}>
        No encontramos esa fiesta. <Link to="/armar">Armar una nueva</Link>
      </p>
    )

  const pedido = Number(params.get('paso'))
  const paso = pedido >= 1 && pedido <= 3 ? pedido : Math.min(3, Math.max(2, evento.paso))
  const irA = (n: number) => {
    setParams({ paso: String(n) })
    window.scrollTo({ top: 0 })
    void guardarPaso(client, id, n)
  }
  const titulos = ['Arma tu fiesta', 'Elige tus servicios', 'Resumen de tu fiesta']

  return (
    <div className={s.pagina}>
      {cambio && (
        <AvisoFiesta evento={id} cambio={cambio} onCambio={setCambio} alDeshacer={cargarElegidos} />
      )}
      <Cabecera titulo={titulos[paso - 1]} paso={paso} />
      <p className={s.datos}>
        {nombreTipo(evento.tipo)} · {evento.fecha ? formatDate(evento.fecha) : 'sin fecha'} ·{' '}
        {evento.invitados} invitados
        {paso > 1 && (
          <button type="button" className={s.enlace} onClick={() => irA(1)}>
            Cambiar
          </button>
        )}
      </p>
      {error && <Alert type="error" title="No pudimos cargar tu fiesta. Revisa tu internet." />}
      {/* La clave hace que cada paso entre con su animación. */}
      <div key={paso} className={s.paso}>
        {paso === 1 && (
          <TuEvento
            evento={evento}
            boton="Guardar y ver servicios libres"
            onGuardar={async (datos) => {
              await guardarEvento(client, '', datos, id)
              setEvento({ ...evento, ...datos })
              await cargarElegidos()
              irA(2)
            }}
          />
        )}
        {paso === 2 && (
          <Servicios evento={evento} elegidos={elegidos ?? []} alSeguir={() => irA(3)} />
        )}
        {paso === 3 && (
          <Resumen
            evento={evento}
            elegidos={elegidos}
            alCambiar={cargarElegidos}
            alVolver={(categoria) => {
              setParams(categoria ? { paso: '2', categoria } : { paso: '2' })
              void guardarPaso(client, id, 2)
            }}
          />
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------ Paso 2 · Servicios
function Presupuesto({ evento, elegidos }: { evento: Borrador; elegidos: Elegido[] }) {
  const c = cuentas(elegidos, evento.presupuesto)
  const parte = evento.presupuesto ? Math.min(100, (c.total / evento.presupuesto) * 100) : 0
  return (
    <section className={s.presupuesto} aria-label="Presupuesto" data-excedido={c.excedente > 0}>
      <div>
        <strong aria-live="polite">Llevas {dinero(c.total)}</strong>
        {evento.presupuesto !== null && <span>de {dinero(evento.presupuesto)}</span>}
      </div>
      {evento.presupuesto !== null && (
        <div className={s.barra}>
          <span style={{ width: `${parte}%` }} />
        </div>
      )}
      {c.excedente > 0 && (
        <p role="alert">
          Te pasaste por {dinero(c.excedente)}. Las opciones van de menor a mayor precio: prueba con
          una más económica.
        </p>
      )}
    </section>
  )
}

export function Servicios({
  evento,
  elegidos,
  enEvento = false,
  alSeguir,
}: {
  evento: Borrador
  elegidos: Elegido[]
  /** Dentro de la página del evento: sin los pasos del Armador y la ficha regresa al evento. */
  enEvento?: boolean
  alSeguir?: () => void
}) {
  const { client } = useAuth()
  const [params, setParams] = useSearchParams()
  const pedida = params.get('categoria')
  const categoria: Categoria = CATEGORIAS.find((c) => c.slug === pedida)?.slug ?? 'salones'
  const clave = `${categoria}|${evento.fecha}|${evento.invitados}|${evento.momento}`
  const [cargado, setCargado] = useState<{ clave: string; opciones: Opcion[] | null }>()

  useEffect(() => {
    let vigente = true
    leerOpciones(client, evento.id, categoria).then(
      (opciones) => vigente && setCargado({ clave, opciones }),
      () => vigente && setCargado({ clave, opciones: null }),
    )
    return () => {
      vigente = false
    }
  }, [client, evento.id, categoria, clave])

  const opciones = cargado?.clave === clave ? cargado.opciones : undefined
  const lista = (slug: string) => elegidos.some((e) => e.category_slug === slug)
  // Una tarjeta por proveedor, con su servicio más económico (las opciones llegan por precio).
  const vistos = new Set<string>()
  const negocios = (opciones ?? [])
    .filter((o) => !vistos.has(o.provider_id) && vistos.add(o.provider_id))
    .map((o) => ({
      ...o,
      puesto: (opciones ?? []).some(
        (x) =>
          x.provider_id === o.provider_id && elegidos.some((e) => e.service_id === x.service_id),
      ),
    }))

  return (
    <>
      <nav className={s.pastillas} aria-label="Categorías">
        {CATEGORIAS.map((c) => (
          <button
            key={c.slug}
            type="button"
            aria-pressed={c.slug === categoria}
            onClick={() =>
              setParams(enEvento ? { categoria: c.slug } : { paso: '2', categoria: c.slug }, {
                preventScrollReset: true,
              })
            }
          >
            {c.nombre}
            {lista(c.slug) && (
              <span className={s.palomita} aria-label="con servicio elegido">
                ✓
              </span>
            )}
          </button>
        ))}
      </nav>
      <Presupuesto evento={evento} elegidos={elegidos} />

      {opciones === undefined ? (
        <div className={s.cargando} aria-busy="true" />
      ) : opciones === null ? (
        <p className={s.vacio}>No pudimos cargar los servicios. Revisa tu internet.</p>
      ) : opciones.length === 0 ? (
        <p className={s.vacio}>
          No hay nada libre de esta categoría para tu fecha y turno.{' '}
          {enEvento ? (
            'Prueba con otra categoría.'
          ) : (
            <>
              Puedes saltarla o <Link to="?paso=1">cambiar la fecha</Link>.
            </>
          )}
        </p>
      ) : (
        <>
          {/* RF-025 · Comparar lo libre de esta categoría para la fiesta. */}
          {negocios.length > 1 && (
            <Link
              className={s.compararOpciones}
              to={aComparar({ categoria, evento: evento.id, enEvento })}
            >
              Comparar opciones
            </Link>
          )}
          <ul className={s.opciones} key={clave}>
            {negocios.map((n, i) => (
              <li key={n.provider_id} style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
                {/* La misma tarjeta del inicio: abre la ficha del proveedor, ya con esta fiesta. */}
                <ProviderCard
                  name={n.service_name}
                  business={n.provider_name}
                  detail={[n.capacity_max && `Hasta ${n.capacity_max} invitados`, n.colonia]
                    .filter(Boolean)
                    .join(' · ')}
                  href={`/negocio/${n.provider_slug}?${new URLSearchParams({ evento: evento.id, categoria, servicio: n.service_id, ...(enEvento && { desde: 'evento' }) })}`}
                  price={dinero(n.total)}
                  unit="tu fiesta"
                  rating={n.rating_avg ?? undefined}
                  photo={n.photo ?? undefined}
                  status={n.puesto ? { label: '✓ En tu fiesta' } : undefined}
                />
              </li>
            ))}
          </ul>
        </>
      )}

      {!enEvento && (
        <div className={s.pie}>
          <Button variant="secondary" fullWidth onClick={alSeguir}>
            Continuar al resumen
          </Button>
          <Link to="/cuenta/eventos" className={s.enlace}>
            Guardar y continuar después
          </Link>
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------ Paso 3 · Resumen
export function Resumen({
  evento,
  elegidos,
  enEvento = false,
  alCambiar,
  alVolver,
}: {
  evento: Borrador
  elegidos: Elegido[] | undefined
  enEvento?: boolean
  alCambiar: () => Promise<void>
  alVolver: (categoria?: string) => void
}) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [pagarAhora, setPagarAhora] = useState(true)
  const [forma, setForma] = useState<PaymentMethod>('tarjeta')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()

  if (!elegidos) return <div className={s.cargando} aria-busy="true" />
  if (elegidos.length === 0)
    return (
      <>
        <p className={s.vacio}>Todavía no eliges ningún servicio.</p>
        <Button fullWidth onClick={() => alVolver()}>
          Elegir servicios
        </Button>
      </>
    )

  const c = cuentas(elegidos, evento.presupuesto)
  const conPago = c.exigeAnticipo || pagarAhora
  const hoy = c.anticipo + c.tarifa
  /** Falta tan poco que se paga el total de todo, o de algunos servicios (regla P05). */
  const todo = c.pendientes.length > 0 && c.anticipo >= c.porApartar
  const proximos = c.pendientes.some((e) => e.total !== null && e.deposit === e.total)
  // Los plazos corren con lo que empieza primero ese día.
  const primero = [...c.pendientes]
    .filter((e) => e.start_time && e.zona)
    .sort((a, b) => a.start_time!.localeCompare(b.start_time!))[0]
  const cita =
    evento.fecha && primero
      ? { dia: evento.fecha, inicio: primero.start_time, zona: primero.zona! }
      : null

  async function apartar() {
    setEnviando(true)
    setError(undefined)
    try {
      await apartarTodo(client, evento.id, conPago ? forma : undefined)
      navigate(`/eventos/${evento.id}`, { replace: true })
    } catch (e) {
      // Alguien apartó algo un momento antes: se vuelve a leer para marcar cuál ya no está libre.
      await alCambiar()
      setError(
        e instanceof ContractError && e.code === 'date_taken'
          ? 'Un servicio acaba de ocuparse, así que no apartamos nada. Cámbialo y vuelve a intentarlo.'
          : (e as Error).message,
      )
      setEnviando(false)
    }
  }

  return (
    <>
      {c.yaNoLibres.length > 0 && (
        <div className={s.aviso} role="alert">
          <strong>
            {c.yaNoLibres.length === 1
              ? 'Un servicio que guardaste ya no está libre'
              : `${c.yaNoLibres.length} servicios que guardaste ya no están libres`}
          </strong>
          <span>Quítalo y elige otro para poder apartar tu fiesta.</span>
        </div>
      )}
      {c.excedente > 0 && c.masCara && (
        <div className={s.aviso} role="alert">
          <strong>Te pasaste de tu presupuesto por {dinero(c.excedente)}</strong>
          <button type="button" className={s.enlace} onClick={() => alVolver(c.masCara!)}>
            Ver opciones más económicas
          </button>
        </div>
      )}

      <ul className={`${s.tarjeta} ${s.elegidos}`} aria-label="Servicios elegidos">
        {elegidos.map((e, i) => (
          <li
            key={e.item_id}
            data-parado={!e.booking_id && !e.available}
            style={{ '--i': Math.min(i, 8) } as React.CSSProperties}
          >
            <span>
              <strong>{e.service_name}</strong>
              <small>
                {e.provider_name}
                {e.booking_id
                  ? ' · ya apartado'
                  : !e.available
                    ? ' · ya no está libre'
                    : e.deposit !== null
                      ? e.total !== null && e.deposit >= e.total
                        ? ' · se paga completo al apartar'
                        : ` · anticipo ${dinero(e.deposit)}`
                      : ''}
              </small>
              {!e.booking_id && (
                <button
                  type="button"
                  className={s.enlace}
                  aria-label={`Quitar ${e.service_name}`}
                  onClick={() => void quitar(client, e.item_id).then(alCambiar, alCambiar)}
                >
                  Quitar
                </button>
              )}
            </span>
            <b>{e.total !== null && (e.booking_id || e.available) ? dinero(e.total) : '—'}</b>
          </li>
        ))}
      </ul>

      <dl className={`${s.tarjeta} ${s.cuentas}`}>
        {c.porCategoria.length > 1 &&
          c.porCategoria.map((p) => (
            <div key={p.slug} className={s.menor}>
              <dt>{p.nombre}</dt>
              <dd>{dinero(p.total)}</dd>
            </div>
          ))}
        <div>
          <dt>Total de servicios</dt>
          <dd>{dinero(c.total)}</dd>
        </div>
        {evento.presupuesto !== null && (
          <div className={s.menor}>
            <dt>Tu presupuesto</dt>
            <dd>{dinero(evento.presupuesto)}</dd>
          </div>
        )}
        {c.tarifa > 0 && (
          <div>
            <dt>Tarifa de servicio ORGANICE</dt>
            <dd>{dinero(c.tarifa)}</dd>
          </div>
        )}
        {c.pendientes.length > 0 && (
          <>
            <div className={s.raya}>
              <dt>Para apartar hoy</dt>
              <dd>
                <strong>{dinero(hoy)}</strong>
              </dd>
            </div>
            {c.porApartar > c.anticipo && (
              <div>
                <dt>Saldo después</dt>
                <dd>
                  <strong>{dinero(c.porApartar - c.anticipo)}</strong>
                </dd>
              </div>
            )}
          </>
        )}
      </dl>

      {c.pendientes.length > 0 && (
        <section className={s.tarjeta} aria-labelledby="como-apartar">
          <h2 id="como-apartar">¿Cómo quieres apartar?</h2>
          <label className={s.radio}>
            <input
              type="radio"
              name="como"
              checked={conPago}
              onChange={() => setPagarAhora(true)}
            />
            <span>
              <strong>{todo ? 'Apartar y pagar el total' : 'Apartar y pagar los anticipos'}</strong>
              Pagas {dinero(hoy)} y todo queda apartado al momento.
              {proximos &&
                ` Falta poco para tu evento, por eso ${todo ? 'pagas el total' : 'no todo se paga con anticipo'}.`}
            </span>
          </label>
          {!c.exigeAnticipo && (
            <label className={s.radio}>
              <input
                type="radio"
                name="como"
                checked={!conPago}
                onChange={() => setPagarAhora(false)}
              />
              <span>
                <strong>Apartar sin pagar todavía</strong>
                Todo queda apartado y {tiempoParaPagar(cita)} {todo ? 'el total' : 'los anticipos'};
                si no, se libera.
              </span>
            </label>
          )}
          {conPago && (
            <label className={s.campo}>
              Cómo vas a pagar
              <Select
                value={forma}
                options={FORMAS.map((x) => ({ value: x.id, label: x.nombre }))}
                onChange={setForma}
              />
              <small>{enOracion(tiempoParaPagar(cita, forma))}.</small>
            </label>
          )}
        </section>
      )}

      <div className={s.nota}>
        <Escudo />
        <span>
          <strong>Si cancelas</strong>
          {cita ? devolucionAlApartar([cita]) : DEVOLUCION}
        </span>
      </div>
      {error && <Alert type="error" title={error} />}
      <div className={s.pie}>
        {c.pendientes.length > 0 ? (
          <Button
            fullWidth
            loading={enviando}
            disabled={c.yaNoLibres.length > 0}
            onClick={() => void apartar()}
          >
            {conPago ? `Apartar y pagar ${dinero(hoy)}` : 'Apartar sin pagar'}
          </Button>
        ) : (
          <Link to={`/eventos/${evento.id}`} className={s.enlaceBoton}>
            Ver mi evento
          </Link>
        )}
        <Button variant="secondary" fullWidth onClick={() => alVolver()}>
          Agregar más servicios
        </Button>
        <Link to={enEvento ? `/eventos/${evento.id}` : '/cuenta/eventos'} className={s.enlace}>
          {enEvento ? 'Volver a mi evento' : 'Guardar y continuar después'}
        </Link>
      </div>
    </>
  )
}

function Escudo() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 3 5 6v5c0 4.5 3 8.3 7 10 4-1.7 7-5.5 7-10V6l-7-3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
