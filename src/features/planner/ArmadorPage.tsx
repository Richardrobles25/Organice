import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Marco } from '@/features/bookings/Marco'
import { Alert, Button } from '@/shared/components'
import { ContractError, type PaymentMethod } from '@/shared/contracts'
import { formatDate, formatMoney, todayIn } from '@/shared/lib/formato'
import {
  apartarTodo,
  guardarEvento,
  guardarPaso,
  leerBorradores,
  leerElegidos,
  leerEvento,
  quitar,
  type Borrador,
} from './api'
import {
  cuentas,
  GRUPOS,
  MOMENTOS,
  nombreTipo,
  PASO_RESUMEN,
  PASOS,
  pasoDe,
  pasoInicial,
  revisar,
  TIPOS,
  type Elegido,
  type Formulario,
} from './armador'
import s from './armador.module.css'
import { CampoFecha } from './CampoFecha'
import { Pendientes } from './Pendientes'
import { Servicios } from './Servicios'

// Bloque A4 · RF-027 a RF-030 y RF-025 · Armador de fiesta (Figma · "Armador · tu evento",
// "· servicios" y "· resumen"). Seis pasos: los datos de la fiesta; salón, comida, espectáculo y
// extras (solo lo libre ese día, con comparador); y el resumen con los pendientes para apartar
// todo junto. Cualquier paso se puede saltar o retomar, y todo se guarda solo.

const dinero = (n: number) => formatMoney(n, { cents: false })
const FORMAS: { id: PaymentMethod; nombre: string }[] = [
  { id: 'tarjeta', nombre: 'Tarjeta · tienes 15 minutos para pagar' },
  { id: 'oxxo', nombre: 'Efectivo en OXXO · tienes 24 horas para pagar' },
  { id: 'spei', nombre: 'Transferencia SPEI · tienes 24 horas para pagar' },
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

function TuEvento({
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
          <select value={f.tipo} onChange={(e) => cambiar({ tipo: e.target.value })}>
            {TIPOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.nombre}
              </option>
            ))}
          </select>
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

  const paso = pasoInicial(Number(params.get('paso')), evento.paso)
  const grupo = GRUPOS.find((g) => g.paso === paso)
  const irA = (n: number, categoria?: string) => {
    const destino = Math.min(PASO_RESUMEN, Math.max(1, n))
    setParams(categoria ? { paso: String(destino), categoria } : { paso: String(destino) })
    window.scrollTo({ top: 0 })
    void guardarPaso(client, id, destino)
  }
  const titulo =
    paso === 1 ? 'Arma tu fiesta' : paso === PASO_RESUMEN ? 'Resumen de tu fiesta' : grupo!.titulo
  // Un paso de servicios queda palomeado cuando la fiesta ya tiene algo de sus categorías.
  const conServicio = (n: number) =>
    (elegidos ?? []).some((e) =>
      GRUPOS.find((g) => g.paso === n)?.categorias.some((c) => c === e.category_slug),
    )

  return (
    <div className={s.pagina}>
      <Cabecera titulo={titulo} paso={paso} />
      <nav aria-label="Pasos del armador" className={s.pasos}>
        <ol>
          {PASOS.map((nombre, i) => (
            <li key={nombre}>
              <button
                type="button"
                aria-current={i + 1 === paso ? 'step' : undefined}
                onClick={() => irA(i + 1)}
              >
                {nombre}
                {conServicio(i + 1) && (
                  <span className={s.palomita} aria-label="con servicio elegido">
                    {' '}
                    ✓
                  </span>
                )}
              </button>
            </li>
          ))}
        </ol>
      </nav>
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
        {grupo && (
          <Servicios
            evento={evento}
            grupo={grupo}
            elegidos={elegidos ?? []}
            alCambiar={cargarElegidos}
            alIr={irA}
          />
        )}
        {paso === PASO_RESUMEN && (
          <Resumen
            evento={evento}
            elegidos={elegidos}
            alCambiar={cargarElegidos}
            alVolver={(categoria) => irA(pasoDe(categoria), categoria)}
          />
        )}
      </div>
    </div>
  )
}

// ------------------------------------------------------------ Paso 6 · Resumen
function Resumen({
  evento,
  elegidos,
  alCambiar,
  alVolver,
}: {
  evento: Borrador
  elegidos: Elegido[] | undefined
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
        <Pendientes evento={evento.id} tipo={evento.tipo} elegidos={[]} alElegir={alVolver} />
        <Button fullWidth onClick={() => alVolver()}>
          Elegir servicios
        </Button>
      </>
    )

  const c = cuentas(elegidos, evento.presupuesto)
  const conPago = c.exigeAnticipo || pagarAhora
  const hoy = c.anticipo + c.tarifa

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
              <strong>{e.provider_name}</strong>
              <small>
                {e.category_name ?? e.service_name}
                {e.booking_id
                  ? ' · ya apartado'
                  : !e.available
                    ? ' · ya no está libre'
                    : e.deposit !== null
                      ? ` · anticipo ${dinero(e.deposit)}`
                      : ''}
              </small>
              {!e.booking_id && (
                <button
                  type="button"
                  className={s.enlace}
                  aria-label={`Quitar ${e.provider_name}`}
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
            <div>
              <dt>Saldo después</dt>
              <dd>
                <strong>{dinero(c.porApartar - c.anticipo)}</strong>
              </dd>
            </div>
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
              <strong>Apartar y pagar los anticipos</strong>
              Pagas {dinero(hoy)} y todo queda apartado al momento.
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
                Todo queda apartado y tienes 24 horas para pagar los anticipos; si no, se libera.
              </span>
            </label>
          )}
          {conPago && (
            <label className={s.campo}>
              Cómo vas a pagar
              <select value={forma} onChange={(e) => setForma(e.target.value as PaymentMethod)}>
                {FORMAS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nombre}
                  </option>
                ))}
              </select>
            </label>
          )}
        </section>
      )}

      <Pendientes evento={evento.id} tipo={evento.tipo} elegidos={elegidos} alElegir={alVolver} />

      <div className={s.nota}>
        <Escudo />
        <span>
          <strong>Anticipo reembolsable</strong>
          Se devuelve completo si cancelas dentro de 7 días.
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
        <Link to="/cuenta/eventos" className={s.enlace}>
          Guardar y continuar después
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
