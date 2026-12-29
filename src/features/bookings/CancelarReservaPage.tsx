import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, Checkbox, Select } from '@/shared/components'
import { formatDateTime, formatMoney, formatDays } from '@/shared/lib/formato'
import { activa, cancelarReserva, leerReservas, pagaTodo, type Reserva } from './api'
import { Marco } from './Marco'
import { devolucionDe, devuelveTodo, yaEmpezo } from './plazos'
import s from './Reservas.module.css'

// Bloque A2 · RF-037 · Cancelar una reserva (Figma · "7 · Cancelar reserva"). Durante los 7 días
// después de pagar, y antes de que empiece el evento, se devuelve completo; después depende de la
// política del proveedor (regla X01, por definir). La base hace el cálculo; aquí solo se explica antes de confirmar.

const dinero = (n: number) => formatMoney(n, { cents: false })
const MOTIVOS = [
  'Cambié la fecha del evento',
  'Encontré otro proveedor',
  'Se canceló el evento',
  'El presupuesto ya no alcanza',
  'Otro motivo',
]

export function CancelarReservaPage() {
  return (
    <Marco activo="/reservas" titulo="Cancelar reserva" plano>
      <Cancelar />
    </Marco>
  )
}

function Cancelar() {
  const { id = '' } = useParams()
  const { client } = useAuth()
  const navigate = useNavigate()
  const [r, setR] = useState<Reserva | null>()
  const [motivo, setMotivo] = useState(MOTIVOS[0])
  const [comentario, setComentario] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()
  const [ahora] = useState(() => Date.now())

  useEffect(() => {
    let vigente = true
    leerReservas(client).then(
      (l) => vigente && setR(l.find((x) => x.id === id) ?? null),
      () => vigente && setR(null),
    )
    return () => {
      vigente = false
    }
  }, [client, id])

  if (r === undefined) return <div className={s.cargando} aria-busy="true" />
  if (r === null || !activa(r))
    return <p className={s.vacio}>Esta reserva ya no se puede cancelar.</p>

  if (yaEmpezo(r, ahora))
    return (
      <p className={s.vacio}>
        El evento ya empezó, así que ya no se puede cancelar desde aquí. Si hubo un problema,
        escríbele a Soporte.
      </p>
    )

  const z = { timeZone: r.zona }
  const plazo = devolucionDe(r)
  const hasta = plazo && formatDateTime(plazo.hasta, z)
  const completo = devuelveTodo(r, ahora)

  async function cancelar() {
    setEnviando(true)
    setError(undefined)
    try {
      const res = await cancelarReserva(
        client,
        r!.id,
        comentario.trim() ? `${motivo}. ${comentario.trim()}` : motivo,
      )
      navigate(`/reservas/${r!.id}`, {
        replace: true,
        state: {
          aviso:
            res.refundAmount === null
              ? 'Cancelaste tu reserva. El reembolso depende de la política del proveedor.'
              : res.refundAmount > 0
                ? `Cancelaste tu reserva. Te devolvemos ${dinero(res.refundAmount)} en 5 a 10 días hábiles.`
                : 'Cancelaste tu reserva. La fecha ya quedó libre.',
        },
      })
    } catch (e) {
      setError((e as Error).message)
      setEnviando(false)
    }
  }

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Cancelar reserva</h1>
          <p className={s.atenuado}>
            {r.proveedor} · revisa cuánto te devolvemos antes de confirmar.
          </p>
        </div>
        <Link to={`/reservas/${r.id}`} className={s.boton}>
          Volver al detalle
        </Link>
      </header>
      {error && <Alert type="error" title={error} />}

      <div className={s.dos}>
        <div className={s.columna}>
          <section className={s.tarjeta} aria-labelledby="devolvemos">
            <h2 id="devolvemos">Lo que te devolvemos</h2>
            <p className={s.nota}>
              {r.pagado === 0
                ? 'Todavía no pagas nada, así que no hay nada que devolver.'
                : completo
                  ? `Pagaste ${pagaTodo(r) ? 'el total' : 'el anticipo'} el ${formatDateTime(r.anticipo_pagado_el!, z)}. Si cancelas ahora, te lo devolvemos completo.`
                  : `El plazo para la devolución completa terminó el ${hasta}.`}
            </p>
            {plazo && (
              <dl className={s.filas}>
                <div>
                  <dt>
                    {plazo.porEvento
                      ? `Antes de que empiece tu evento (${hasta})`
                      : `Antes del ${hasta}, 7 días después de pagar`}
                  </dt>
                  <dd>Todo lo que pagaste</dd>
                </div>
                {!plazo.porEvento && (
                  <div>
                    <dt>Después de esa fecha</dt>
                    <dd>Según la política del proveedor</dd>
                  </div>
                )}
              </dl>
            )}
          </section>

          <section className={s.tarjeta} aria-labelledby="que-paso">
            <h2 id="que-paso">Cuéntanos qué pasó</h2>
            <label className={s.campo}>
              Motivo de la cancelación
              <Select
                value={motivo}
                options={MOTIVOS.map((m) => ({ value: m, label: m }))}
                onChange={setMotivo}
              />
            </label>
            <label className={s.campo}>
              Comentarios (opcional)
              <textarea
                value={comentario}
                maxLength={500}
                placeholder="Escribe aquí si quieres darnos más detalles"
                onChange={(e) => setComentario(e.target.value)}
              />
            </label>
            <Checkbox checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)}>
              Entiendo que la cancelación no se puede deshacer y que mi fecha quedará libre para
              otras personas.
            </Checkbox>
          </section>
        </div>

        <aside className={s.columna}>
          <section className={s.tarjeta} aria-labelledby="reembolso">
            <h2 id="reembolso">Tu reembolso</h2>
            <p className={s.atenuado}>
              {r.proveedor} · {r.servicio} · {formatDays(r.dia, r.dias)}
              {r.dias > 1 ? ` (${r.dias} días, se cancelan juntos)` : ''}
              {r.turno ? ` · ${r.turno.toLowerCase()}` : ''}
            </p>
            <dl className={s.filas}>
              <div>
                <dt>Pagado</dt>
                <dd>{dinero(r.pagado)}</dd>
              </div>
              {r.pagado > 0 && (
                <div>
                  <dt>Te devolvemos</dt>
                  <dd>{completo ? '100 %' : 'Según su política'}</dd>
                </div>
              )}
            </dl>
            <div className={s.total}>
              <span>Recibirás</span>
              <strong>{completo || r.pagado === 0 ? dinero(r.pagado) : 'Por definir'}</strong>
            </div>
            {r.pagado > 0 && (
              <p className={s.nota}>
                Se devuelve a tu forma de pago en 5 a 10 días hábiles. Al proveedor le avisamos de
                inmediato.
              </p>
            )}
            <div className={s.botones}>
              <Button
                className={s.peligro}
                variant="secondary"
                disabled={!entiendo}
                loading={enviando}
                onClick={() => void cancelar()}
              >
                Cancelar mi reserva
              </Button>
              <Button onClick={() => navigate(`/reservas/${r.id}`)}>Mantener mi reserva</Button>
            </div>
          </section>
        </aside>
      </div>
    </>
  )
}
