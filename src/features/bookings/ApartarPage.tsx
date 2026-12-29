import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, AvisoPrecio, Button, Select } from '@/shared/components'
import { ContractError, type PaymentMethod } from '@/shared/contracts'
import { addDays, formatDate, formatDays, formatMoney } from '@/shared/lib/formato'
import { cambiosDePrecio, tarifaDeFecha } from '@/shared/lib/tarifas'
import {
  anticipoDe,
  apartar,
  calendarioServicio,
  claveHorario,
  horasLibres,
  extrasATexto,
  extrasDeTexto,
  extrasElegidos,
  leerApartado,
  leerEventos,
  opcionesExtras,
  opcionesPaquete,
  porQueElTotal,
  totalExtras,
  totalPaquete,
  type Apartado,
  type Evento,
  type OpcionExtra,
  type OpcionPaquete,
  type TurnoDia,
} from './api'
import { Marco } from './Marco'
import { ApartarCelular } from './ApartarCelular'
import { conceptos } from './cuenta'
import {
  devolucionAlApartar,
  enOracion,
  nombreAnticipo,
  plazoVencido,
  tiempoParaPagar,
  ultimoDiaSaldo,
  type Cita,
} from './plazos'
import { ElegirExtras } from './Extras'
import { ElegirPaquete } from './Paquete'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import s from './Reservas.module.css'

// Bloque A2 · RF-031 y RF-032 · Apartar (Figma · "4 · Apartar fecha" y "5 · se ocupó"). La fecha,
// el turno y los invitados llegan de la ficha del salón (bloque A1):
//   /reservar?servicio=…&turno=…&fecha=AAAA-MM-DD[,AAAA-MM-DD…]&invitados=…[&dias=3][&extras=id,id:2]
// `dias` (RF-126) son días seguidos desde la fecha: una sola reserva, con un anticipo y un saldo.
// Aquí solo se elige el evento, las notas y si se paga ahora o después. La base confirma al
// instante si el turno sigue libre; si alguien lo apartó un momento antes, avisa y ofrece otros.

const dinero = (n: number) => formatMoney(n, { cents: false })
const FORMAS: { id: PaymentMethod; nombre: string }[] = [
  { id: 'tarjeta', nombre: 'Tarjeta' },
  { id: 'oxxo', nombre: 'Efectivo en OXXO' },
  { id: 'spei', nombre: 'Transferencia SPEI' },
]

export function ApartarPage() {
  return (
    <Marco titulo="Apartar fecha" movil>
      <Apartar />
    </Marco>
  )
}

function Apartar() {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const servicio = params.get('servicio') ?? ''
  const turno = params.get('turno') ?? ''
  // RF-067 · Por horas llega la hora de inicio en lugar del turno.
  const hora = /^\d{2}:\d{2}$/.test(params.get('hora') ?? '') ? params.get('hora')! : ''
  const horario = turno || hora
  const seguidos = Math.min(30, Math.max(1, Math.floor(Number(params.get('dias')) || 1)))
  const fechas = (params.get('fecha') ?? '').split(',').filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
  const dias = seguidos > 1 ? fechas.slice(0, 1) : fechas
  const invitados = Math.max(1, Number(params.get('invitados') ?? 1) || 1)

  const [datos, setDatos] = useState<Apartado | null>()
  const [eventos, setEventos] = useState<Evento[]>([])
  const [evento, setEvento] = useState('nuevo')
  const [nombre, setNombre] = useState('')
  const [notas, setNotas] = useState('')
  const [pagarAhora, setPagarAhora] = useState(true)
  const [forma, setForma] = useState<PaymentMethod>('tarjeta')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()
  const [ocupado, setOcupado] = useState<TurnoDia[] | null>(null)
  const [paquetes, setPaquetes] = useState<OpcionPaquete[]>([])
  const [marcados, setMarcados] = useState<string[]>([])
  const [extras, setExtras] = useState<OpcionExtra[]>([])
  const [cantidades, setCantidades] = useState(() => extrasDeTexto(params.get('extras')))
  const [intentos, setIntentos] = useState(0)
  const celular = useEsCelular()

  const primerDia = dias[0] ?? ''
  useEffect(() => {
    if (!servicio || !horario || !primerDia) return
    let vigente = true
    leerApartado(client, servicio, turno, primerDia, invitados, seguidos, hora || undefined).then(
      (d) => vigente && setDatos(d),
      () => vigente && setDatos(null),
    )
    leerEventos(client).then(
      (l) =>
        vigente && setEventos(l.filter((e) => e.estado === 'activo' || e.estado === 'borrador')),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, servicio, turno, hora, horario, primerDia, invitados, seguidos])

  // RF-063 · Lo que se puede apartar junto con descuento. Solo para una fecha (o una renta seguida).
  const unaFecha = dias.length === 1
  useEffect(() => {
    // Un paquete se aparta en un turno fijo: por horas no hay paquete.
    if (!servicio || !turno || hora || !primerDia || !unaFecha) return
    let vigente = true
    opcionesPaquete(client, servicio, primerDia, turno, invitados, seguidos).then(
      (l) => vigente && setPaquetes(l),
      // Si falla, se aparta el servicio solo, como siempre.
      () => vigente && setPaquetes([]),
    )
    return () => {
      vigente = false
    }
  }, [client, servicio, turno, hora, primerDia, unaFecha, invitados, seguidos, intentos])

  // RF-063 · Cargos extra con precio fijo, también solo para una fecha (o una renta seguida).
  useEffect(() => {
    if (!servicio || !unaFecha) return
    let vigente = true
    opcionesExtras(client, servicio).then(
      (l) => vigente && setExtras(l),
      () => vigente && setExtras([]),
    )
    return () => {
      vigente = false
    }
  }, [client, servicio, unaFecha, intentos])

  if (!servicio || !horario || dias.length === 0)
    return (
      <p className={s.vacio}>
        Para apartar, elige primero la fecha y el horario en la página del servicio.{' '}
        <Link to="/buscar">Buscar proveedores</Link>
      </p>
    )
  if (datos === undefined) return <div className={s.cargando} aria-busy="true" />
  if (datos === null) return <p className={s.vacio}>No encontramos ese servicio.</p>
  if (datos.proveedor.dueno === session?.user.id)
    return (
      <p className={s.vacio}>
        Este servicio es tuyo, así que no puedes apartarlo.{' '}
        <Link to={`/proveedor/servicios/${servicio}`}>Editar servicio</Link>
      </p>
    )

  const exige = datos.exigeAnticipo
  const conPago = exige || pagarAhora
  const totalDia = datos.totalPorDia
  // Con fechas sueltas, cada una con su precio (una puede caer en un día más caro).
  const costoDia = (d: string) => {
    const tarifa = d === primerDia ? undefined : tarifaDeFecha(datos.tarifas, d)
    return tarifa ? tarifa.monto * datos.veces : (totalDia ?? 0)
  }
  const renta = datos.renta
  const solo =
    seguidos > 1
      ? (renta?.total ?? null)
      : totalDia === null
        ? null
        : dias.reduce((t, d) => t + costoDia(d), 0)
  const juntos = paquetes.filter((o) => o.libre && marcados.includes(o.servicio))
  const agregados = unaFecha ? extrasElegidos(extras, cantidades) : []
  const cambiarExtra = (id: string, cantidad: number) =>
    setCantidades((c) => ({ ...c, [id]: cantidad }))
  const total =
    solo === null
      ? null
      : (juntos.length ? totalPaquete(solo, juntos) : solo) + totalExtras(agregados)
  const cuantos = seguidos > 1 ? seguidos : dias.length
  // Regla P05 · Si el plazo del saldo ya pasó para alguno de los días, ese día se paga completo.
  const cita = (dia: string): Cita => ({
    dia,
    inicio: datos.turno.inicio,
    zona: datos.proveedor.zona,
  })
  const vencido = (d: string) => plazoVencido(cita(d), datos.saldoDias)
  const pronto = dias.every(vencido)
  const anticipo =
    total !== null && juntos.length + agregados.length > 0
      ? pronto
        ? total
        : anticipoDe(total, datos.anticipoPct)
      : seguidos > 1
        ? (renta?.anticipo ?? null)
        : totalDia === null
          ? null
          : dias.reduce(
              (t, d) => t + (vencido(d) ? costoDia(d) : anticipoDe(costoDia(d), datos.anticipoPct)),
              0,
            )
  /** Lo que se paga al apartar es todo (por la fecha o porque cuesta menos que el anticipo mínimo). */
  const completo = total !== null && anticipo !== null && anticipo >= total
  const devolucion = devolucionAlApartar(dias.map(cita))
  const plazoSinPagar = tiempoParaPagar(cita(primerDia))
  // Todos los días que aparta, para decir cuáles no cuestan el precio normal.
  const losDias =
    seguidos > 1 ? Array.from({ length: seguidos }, (_, i) => addDays(primerDia, i)) : dias
  const cambios = cambiosDePrecio(datos.tarifas, losDias)
  // Al volver a la página del servicio se conserva lo que ya eligió.
  const ficha = new URLSearchParams({ servicio, fecha: primerDia, invitados: String(invitados) })
  if (agregados.length) ficha.set('extras', extrasATexto(agregados))
  const fichaHref = `/negocio/${datos.proveedor.slug}?${ficha}`

  /** Cambia al turno u hora libre que eligió tras encontrar ocupado el suyo. */
  function otroHorario(clave: string) {
    const p = new URLSearchParams(params)
    if (clave.startsWith('hora:')) {
      p.set('hora', clave.slice(5))
      p.delete('turno')
    } else {
      p.set('turno', clave)
      p.delete('hora')
    }
    navigate(`/reservar?${p.toString()}`, { replace: true })
    setOcupado(null)
  }

  async function enviar() {
    setEnviando(true)
    setError(undefined)
    setOcupado(null)
    try {
      const res = await apartar(client, {
        servicio,
        dias,
        seguidos,
        turno,
        hora: hora || undefined,
        invitados,
        notas: notas.trim() || undefined,
        evento: evento === 'nuevo' ? undefined : evento,
        nombreEvento: evento === 'nuevo' ? nombre.trim() || undefined : undefined,
        formaDePago: conPago ? forma : undefined,
        paquete: juntos.map((o) => o.servicio),
        extras: agregados,
      })
      navigate(`/reservas/${res.bookings[0].id}`, {
        replace: true,
        state: {
          aviso: conPago
            ? `¡Tu fecha está apartada! Paga ${res.depositTotal >= res.total ? 'el total' : 'el anticipo'} de ${dinero(res.depositTotal)} para conservarla.`
            : `¡Tu fecha está apartada! ${enOracion(plazoSinPagar)} ${res.depositTotal >= res.total ? 'el total' : 'el anticipo'} de ${dinero(res.depositTotal)}.`,
        },
      })
    } catch (e) {
      if (e instanceof ContractError && e.code === 'date_taken') {
        // Con varios días, otro turno libre el primero no basta: se elige de nuevo en la ficha.
        const libres =
          seguidos > 1
            ? []
            : hora
              ? await horasLibres(client, servicio, primerDia).catch(() => [])
              : await calendarioServicio(client, servicio, primerDia, primerDia).catch(() => [])
        setOcupado(libres.filter((t) => t.state === 'libre'))
      } else {
        setError((e as Error).message)
        // Quizá se ocupó uno del paquete o cambió el precio de un extra: se vuelven a leer.
        setIntentos((n) => n + 1)
      }
      setEnviando(false)
    }
  }

  if (celular)
    return (
      <ApartarCelular
        datos={datos}
        dias={dias}
        seguidos={seguidos}
        invitados={invitados}
        eventos={eventos}
        evento={evento}
        onEvento={setEvento}
        nombre={nombre}
        onNombre={setNombre}
        notas={notas}
        onNotas={setNotas}
        exige={exige}
        conPago={conPago}
        onPagarAhora={setPagarAhora}
        forma={forma}
        onForma={setForma}
        paquetes={paquetes}
        juntos={juntos}
        onPaquete={setMarcados}
        extras={unaFecha ? extras : []}
        agregados={agregados}
        onExtra={cambiarExtra}
        solo={solo}
        total={total}
        anticipo={anticipo}
        pronto={pronto}
        completo={completo}
        cita={cita(primerDia)}
        devolucion={devolucion}
        enviando={enviando}
        error={error}
        ocupado={ocupado}
        onOtroTurno={otroHorario}
        losDias={losDias}
        cambios={cambios}
        fichaHref={fichaHref}
        onApartar={() => void enviar()}
      />
    )

  return (
    <>
      <p className={s.migas}>
        <Link to={fichaHref}>{datos.servicio.nombre}</Link> / Apartar fecha
      </p>
      <header className={s.encabezado}>
        <div>
          <h1>Apartar fecha</h1>
          <p className={s.atenuado}>
            {datos.proveedor.nombre} · {datos.servicio.nombre}
            {datos.servicio.capacidad ? ` · hasta ${datos.servicio.capacidad} invitados` : ''}
          </p>
        </div>
      </header>
      {error && <Alert type="error" title={error} />}

      <div className={s.dos}>
        <div className={s.columna}>
          {ocupado && (
            <div className={s.aviso} data-tono="error" role="alert">
              <strong>Esa fecha acaba de ocuparse</strong>
              <span>
                Otra persona apartó{' '}
                {cuantos > 1 ? 'uno de esos días' : `el ${formatDate(primerDia)}`}{' '}
                {hora ? 'a esa hora' : 'en ese turno'} hace un momento, así que no apartamos nada.
                {ocupado.length > 0
                  ? hora
                    ? ' Estas horas siguen libres ese día:'
                    : ' Estos turnos siguen libres ese día:'
                  : ' Elige otra fecha en el calendario.'}
              </span>
              {ocupado.length > 0 && (
                <div className={s.chips}>
                  {ocupado.map((t) => (
                    <button
                      key={claveHorario(t)}
                      type="button"
                      onClick={() => otroHorario(claveHorario(t))}
                    >
                      {formatDate(t.day)} · {t.shift_name.toLowerCase()}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <section className={s.tarjeta} aria-labelledby="para-evento">
            <h2 id="para-evento">¿Para qué evento es?</h2>
            <label className={s.campo}>
              Evento
              <Select
                value={evento}
                options={[
                  { value: 'nuevo', label: 'Un evento nuevo' },
                  ...eventos.map((e) => ({
                    value: e.id,
                    label: (e.nombre ?? 'Mi evento') + (e.fecha ? ` · ${formatDate(e.fecha)}` : ''),
                  })),
                ]}
                onChange={setEvento}
              />
            </label>
            {evento === 'nuevo' && (
              <label className={s.campo}>
                Nombre del evento
                <input
                  value={nombre}
                  maxLength={80}
                  placeholder='Como "XV años de Camila"'
                  onChange={(e) => setNombre(e.target.value)}
                />
              </label>
            )}
            <div className={s.campo}>
              Lo que elegiste
              <span className={s.opcion} style={{ cursor: 'default' }}>
                <span>
                  <strong>
                    {seguidos > 1
                      ? `${formatDays(primerDia, seguidos)} (${seguidos} días)`
                      : dias.map((d) => formatDate(d)).join(', ')}{' '}
                    · {datos.turno.nombre.toLowerCase()} · {invitados} invitados
                  </strong>
                  {seguidos > 1
                    ? `Entras el primer día a las ${datos.turno.inicio} y sales cuando termina el turno del último (${datos.turno.fin}), hora del lugar. También son tuyas las noches de en medio.`
                    : `${datos.turno.inicio} a ${datos.turno.fin}, hora del lugar.`}{' '}
                  <Link to={fichaHref}>Cambiar</Link>
                </span>
              </span>
            </div>
            <label className={s.campo}>
              Notas para el proveedor (opcional)
              <textarea
                value={notas}
                maxLength={500}
                placeholder='Como "Queremos entrar a montar desde las 5 de la tarde"'
                onChange={(e) => setNotas(e.target.value)}
              />
            </label>
          </section>

          {solo !== null && (
            <ElegirPaquete opciones={paquetes} juntos={juntos} onCambio={setMarcados} />
          )}
          {solo !== null && unaFecha && (
            <ElegirExtras
              className={s.tarjeta}
              opciones={extras}
              elegidos={agregados}
              onCambio={cambiarExtra}
            />
          )}

          <section className={s.tarjeta} aria-labelledby="como-reservar">
            <h2 id="como-reservar">¿Cómo quieres reservar?</h2>
            <label className={s.opcion}>
              <input
                type="radio"
                name="como"
                checked={conPago}
                onChange={() => setPagarAhora(true)}
              />
              <span>
                <strong>
                  {completo ? 'Apartar y pagar el total' : 'Apartar y pagar el anticipo'}
                </strong>
                {anticipo === null
                  ? 'La fecha queda apartada al momento.'
                  : `Pagas ${dinero(anticipo)} y la fecha queda apartada al momento.${pronto ? ` ${porQueElTotal(datos.saldoDias)}` : ''}`}
              </span>
            </label>
            {!exige && (
              <label className={s.opcion}>
                <input
                  type="radio"
                  name="como"
                  checked={!conPago}
                  onChange={() => setPagarAhora(false)}
                />
                <span>
                  <strong>Apartar sin pagar todavía</strong>
                  La fecha queda apartada al momento y {plazoSinPagar}{' '}
                  {completo ? 'el total' : 'el anticipo'}; si no, se libera.
                </span>
              </label>
            )}
            {conPago && (
              <label className={s.campo}>
                {completo ? 'Cómo vas a pagar' : 'Cómo vas a pagar el anticipo'}
                <Select
                  value={forma}
                  options={FORMAS.map((f) => ({ value: f.id, label: f.nombre }))}
                  onChange={setForma}
                />
                <small>{enOracion(tiempoParaPagar(cita(primerDia), forma))}.</small>
              </label>
            )}
          </section>
        </div>

        <aside className={s.columna}>
          <section className={s.tarjeta} aria-label="Resumen">
            <div className={s.ficha}>
              <div>
                <h2>{datos.proveedor.nombre}</h2>
                <p className={s.atenuado}>
                  {datos.porHoras ? '' : 'Turno '}
                  {datos.turno.nombre.toLowerCase()} · {invitados} invitados
                </p>
              </div>
            </div>
            {total !== null && <AvisoPrecio tarifas={datos.tarifas} dias={losDias} />}
            {total === null ? (
              <p className={s.nota}>
                {seguidos > 1
                  ? 'Esos días ya no se pueden rentar seguidos. Elige otros en la página del servicio.'
                  : 'Este servicio no tiene precio para esa fecha.'}
              </p>
            ) : (
              <dl className={s.filas}>
                {conceptos({
                  nombre: datos.servicio.nombre,
                  renta,
                  cuantos,
                  seguidos,
                  solo: solo!,
                  juntos,
                  extras: agregados,
                  total,
                  cambios,
                  veces: datos.veces,
                }).map((c) => (
                  <div key={c.concepto}>
                    <dt>{c.concepto}</dt>
                    <dd>{c.monto}</dd>
                  </div>
                ))}
                <div data-corte>
                  <dt>{nombreAnticipo(total, anticipo!, datos.anticipoPct)}</dt>
                  <dd>{dinero(anticipo!)}</dd>
                </div>
                {total - anticipo! > 0 && (
                  <div>
                    <dt>
                      {dias.length === 1
                        ? `Saldo, a más tardar el ${ultimoDiaSaldo(cita(primerDia), datos.saldoDias)}`
                        : `Saldo, hasta ${datos.saldoDias} ${datos.saldoDias === 1 ? 'día' : 'días'} antes de cada fecha`}
                    </dt>
                    <dd>{dinero(total - anticipo!)}</dd>
                  </div>
                )}
              </dl>
            )}
            <Button
              disabled={total === null || (evento === 'nuevo' && nombre.trim().length < 3)}
              loading={enviando}
              onClick={() => void enviar()}
            >
              {conPago && anticipo !== null
                ? `Apartar y pagar ${dinero(anticipo)}`
                : 'Apartar sin pagar'}
            </Button>
            {evento === 'nuevo' && nombre.trim().length < 3 && (
              <p className={s.nota}>Escribe el nombre del evento para apartar.</p>
            )}
          </section>
          <div className={s.aviso}>
            <strong>Cancelación con reembolso</strong>
            <span>{devolucion}</span>
          </div>
        </aside>
      </div>
    </>
  )
}
