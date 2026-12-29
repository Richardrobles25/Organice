import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, AvisoPrecio } from '@/shared/components'
import {
  AvisoMovil,
  BotonMovil,
  Cuentas,
  FilaMovil,
  HojaMovil,
  HuecoPie,
  ListaMovil,
  OpcionMovil,
  PieMovil,
  TituloMovil,
  movil,
} from '@/shared/components'
import type { PaymentMethod } from '@/shared/contracts'
import { formatDate, formatDays, formatMoney } from '@/shared/lib/formato'
import type { CambioPrecio } from '@/shared/lib/tarifas'
import {
  claveHorario,
  porQueElTotal,
  type Apartado,
  type Evento,
  type ExtraElegido,
  type OpcionExtra,
  type OpcionPaquete,
  type TurnoDia,
} from './api'
import { conceptos } from './cuenta'
import { ElegirExtras } from './Extras'
import { enOracion, nombreAnticipo, tiempoParaPagar, ultimoDiaSaldo, type Cita } from './plazos'
import { ElegirPaquete } from './Paquete'
import s from './celular.module.css'

// Apartar en celular (Figma · Cliente · "2 · CELULAR · Apartar y pagar": 1 Revisa tu reserva,
// 2 Elegir el evento, 4 Apartar con o sin pagar, 5 Elegir cómo pagar, 11 Esa fecha se ocupó).
// Dos pasos: primero revisa lo que aparta, luego elige cómo apartar y con qué paga.

const dinero = (n: number) => formatMoney(n, { cents: false })
const FORMAS: { id: PaymentMethod; nombre: string }[] = [
  { id: 'tarjeta', nombre: 'Tarjeta' },
  { id: 'oxxo', nombre: 'Efectivo en OXXO' },
  { id: 'spei', nombre: 'Transferencia SPEI' },
]

export type PropsApartarCelular = {
  datos: Apartado
  dias: string[]
  seguidos: number
  invitados: number
  eventos: Evento[]
  evento: string
  onEvento: (id: string) => void
  nombre: string
  onNombre: (n: string) => void
  notas: string
  onNotas: (n: string) => void
  exige: boolean
  conPago: boolean
  onPagarAhora: (v: boolean) => void
  forma: PaymentMethod
  onForma: (f: PaymentMethod) => void
  /** RF-063 · Lo que se puede apartar junto y lo que ya eligió. */
  paquetes: OpcionPaquete[]
  juntos: OpcionPaquete[]
  onPaquete: (ids: string[]) => void
  /** RF-063 · Cargos extra que ofrece y los que ya agregó. */
  extras: OpcionExtra[]
  agregados: ExtraElegido[]
  onExtra: (id: string, cantidad: number) => void
  /** Lo que cuesta el servicio sin el paquete. */
  solo: number | null
  total: number | null
  anticipo: number | null
  /** Se paga el total porque ya pasó el plazo del saldo (regla P05). */
  pronto: boolean
  /** Lo que se paga al apartar es todo. */
  completo: boolean
  /** Cuándo empieza lo que aparta. */
  cita: Cita
  /** Hasta cuándo se le devuelve todo. */
  devolucion: string
  enviando: boolean
  error?: string
  ocupado: TurnoDia[] | null
  onOtroTurno: (turno: string) => void
  /** Los días que aparta y los que no cuestan el precio normal. */
  losDias: string[]
  cambios: CambioPrecio[]
  fichaHref: string
  onApartar: () => void
}

export function ApartarCelular(p: PropsApartarCelular) {
  const { datos, seguidos, dias, total, anticipo } = p
  const [paso, setPaso] = useState<1 | 2>(1)
  const [hoja, setHoja] = useState<'evento' | 'nota'>()
  const [otro, setOtro] = useState<string>()
  const primerDia = dias[0]
  const cuantos = seguidos > 1 ? seguidos : dias.length
  const fechaTexto =
    seguidos > 1
      ? `${formatDays(primerDia, seguidos)} (${seguidos} días)`
      : dias.map((d) => formatDate(d)).join(', ')
  const elegido = p.eventos.find((e) => e.id === p.evento)
  const faltaNombre = p.evento === 'nuevo' && p.nombre.trim().length < 3
  const saldo = total !== null && anticipo !== null ? total - anticipo : 0
  const sinPagar = enOracion(tiempoParaPagar(p.cita))

  if (p.ocupado)
    return (
      <div className={movil.pantalla}>
        <TituloMovil
          apoyo={`Otra persona apartó ${cuantos > 1 ? 'uno de esos días' : `el ${formatDate(primerDia)}`} ${datos.porHoras ? 'a esa hora' : 'en ese turno'} mientras reservabas. No se cobró nada.`}
        >
          Esa fecha acaba de ocuparse
        </TituloMovil>
        {p.ocupado.length > 0 ? (
          <div className={s.opciones}>
            <h2 className={s.subtitulo}>
              {datos.porHoras ? 'Otras horas libres ese día' : 'Otros turnos libres ese día'}
            </h2>
            {p.ocupado.map((t) => (
              <OpcionMovil
                key={claveHorario(t)}
                nombre="otro-turno"
                titulo={`${formatDate(t.day)}, ${t.shift_name.toLowerCase()}`}
                elegida={otro === claveHorario(t)}
                onElegir={() => setOtro(claveHorario(t))}
              />
            ))}
          </div>
        ) : (
          <p className={s.nota}>Elige otra fecha en el calendario del proveedor.</p>
        )}
        <HuecoPie />
        <PieMovil>
          {otro ? (
            <BotonMovil onClick={() => p.onOtroTurno(otro)}>
              {datos.porHoras ? 'Continuar con esa hora' : 'Continuar con ese turno'}
            </BotonMovil>
          ) : (
            <BotonMovil a={p.fichaHref}>Elegir otra fecha</BotonMovil>
          )}
        </PieMovil>
      </div>
    )

  if (paso === 2)
    return (
      <div className={movil.pantalla}>
        <button type="button" className={s.volver} onClick={() => setPaso(1)}>
          Volver a tu reserva
        </button>
        {p.error && <Alert type="error" title={p.error} />}
        {!p.exige && (
          <div className={s.opciones}>
            <TituloMovil apoyo="Este proveedor te deja pagar después.">
              ¿Cómo quieres apartar?
            </TituloMovil>
            <OpcionMovil
              nombre="como"
              titulo={p.completo ? 'Pagar el total ahora' : 'Pagar el anticipo ahora'}
              detalle={
                anticipo !== null ? `${dinero(anticipo)}. Tu fecha queda asegurada.` : undefined
              }
              elegida={p.conPago}
              onElegir={() => p.onPagarAhora(true)}
            />
            <OpcionMovil
              nombre="como"
              titulo="Apartar sin pagar todavía"
              detalle={`${sinPagar}. Si no, la fecha se libera.`}
              elegida={!p.conPago}
              onElegir={() => p.onPagarAhora(false)}
            />
          </div>
        )}
        {p.conPago && (
          <div className={s.opciones}>
            {p.exige ? (
              <TituloMovil
                apoyo={`${p.completo ? 'Total' : 'Anticipo'} de ${datos.servicio.nombre}`}
              >
                ¿Cómo quieres pagar?
              </TituloMovil>
            ) : (
              <h2 className={s.subtitulo}>¿Cómo quieres pagar?</h2>
            )}
            {FORMAS.map((f) => (
              <OpcionMovil
                key={f.id}
                nombre="forma"
                titulo={f.nombre}
                detalle={`${enOracion(tiempoParaPagar(p.cita, f.id))}.`}
                elegida={p.forma === f.id}
                onElegir={() => p.onForma(f.id)}
              />
            ))}
          </div>
        )}
        <p className={s.nota}>{p.devolucion} Con el proveedor hablas por el chat.</p>
        <HuecoPie />
        <PieMovil
          precio={p.conPago && anticipo !== null ? dinero(anticipo) : 'Sin pagar'}
          nota={p.conPago ? (p.completo ? 'Total' : 'Anticipo') : sinPagar}
        >
          <BotonMovil disabled={p.enviando} onClick={p.onApartar}>
            {p.enviando ? 'Apartando…' : p.conPago ? 'Apartar y pagar' : 'Apartar'}
          </BotonMovil>
        </PieMovil>
      </div>
    )

  return (
    <div className={movil.pantalla}>
      <div className={s.servicio}>
        <span className={s.miniatura}>{datos.foto && <img src={datos.foto} alt="" />}</span>
        <span>
          <strong>{datos.servicio.nombre}</strong>
          <small>De {datos.proveedor.nombre}</small>
          <small>
            {fechaTexto}, {datos.turno.inicio} a {datos.turno.fin}
          </small>
        </span>
      </div>
      {seguidos > 1 && (
        <p className={s.nota}>
          Entras el primer día a las {datos.turno.inicio} y sales cuando termina el turno del
          último. También son tuyas las noches de en medio.
        </p>
      )}

      <ListaMovil>
        <FilaMovil
          titulo="Evento"
          detalle={
            p.evento === 'nuevo'
              ? p.nombre.trim() || 'Un evento nuevo, ponle nombre'
              : `${elegido?.nombre ?? 'Mi evento'}${elegido?.fecha ? `, ${formatDate(elegido.fecha)}` : ''}`
          }
          accion={{ texto: 'Cambiar', onClick: () => setHoja('evento') }}
        />
        <FilaMovil
          titulo="Invitados"
          detalle={`${p.invitados} personas`}
          accion={{ texto: 'Cambiar', a: p.fichaHref }}
        />
        <FilaMovil
          titulo="Nota para el proveedor"
          detalle={p.notas.trim() || 'Opcional'}
          accion={{ texto: p.notas.trim() ? 'Cambiar' : 'Agregar', onClick: () => setHoja('nota') }}
        />
      </ListaMovil>

      {p.solo !== null && (
        <ElegirPaquete opciones={p.paquetes} juntos={p.juntos} onCambio={p.onPaquete} celular />
      )}
      {p.solo !== null && (
        <ElegirExtras
          className={s.extras}
          opciones={p.extras}
          elegidos={p.agregados}
          onCambio={p.onExtra}
        />
      )}

      {total !== null && <AvisoPrecio tarifas={datos.tarifas} dias={p.losDias} />}
      {total === null || anticipo === null ? (
        <AvisoMovil atencion>
          {seguidos > 1
            ? 'Esos días ya no se pueden rentar seguidos. Elige otros en la página del servicio.'
            : 'Este servicio no tiene precio para esa fecha.'}
        </AvisoMovil>
      ) : (
        <Cuentas
          renglones={[
            ...conceptos({
              nombre: datos.servicio.nombre,
              renta: datos.renta,
              cuantos,
              seguidos,
              solo: p.solo!,
              juntos: p.juntos,
              extras: p.agregados,
              total,
              cambios: p.cambios,
              veces: datos.veces,
            }),
            {
              concepto: nombreAnticipo(total, anticipo, datos.anticipoPct),
              monto: dinero(anticipo),
              fuerte: true,
            },
            ...(saldo > 0
              ? [
                  {
                    concepto: `Saldo, a más tardar el ${ultimoDiaSaldo(p.cita, datos.saldoDias)}`,
                    monto: dinero(saldo),
                  },
                ]
              : []),
          ]}
        />
      )}

      <AvisoMovil>
        {p.pronto && anticipo !== null && <span>{porQueElTotal(datos.saldoDias)}</span>}
        <span>{p.devolucion}</span>
      </AvisoMovil>
      <Link to={p.fichaHref} className={s.enlace}>
        {datos.porHoras ? 'Cambiar fecha u hora' : 'Cambiar fecha o turno'}
      </Link>
      {faltaNombre && <p className={s.nota}>Ponle nombre a tu evento para seguir.</p>}
      <HuecoPie />

      <PieMovil
        precio={anticipo !== null ? dinero(anticipo) : 'Sin precio'}
        nota={p.exige ? 'Hoy, para apartar' : 'Para apartar'}
      >
        <BotonMovil
          disabled={total === null || faltaNombre}
          onClick={() => (faltaNombre ? setHoja('evento') : setPaso(2))}
        >
          Continuar
        </BotonMovil>
      </PieMovil>

      <HojaMovil
        abierta={hoja === 'evento'}
        titulo="¿Para qué evento es?"
        onCerrar={() => setHoja(undefined)}
      >
        {p.eventos.map((e) => (
          <OpcionMovil
            key={e.id}
            nombre="evento"
            titulo={e.nombre ?? 'Mi evento'}
            detalle={[e.fecha && formatDate(e.fecha), e.invitados && `${e.invitados} invitados`]
              .filter(Boolean)
              .join(', ')}
            elegida={p.evento === e.id}
            onElegir={() => p.onEvento(e.id)}
          />
        ))}
        <OpcionMovil
          nombre="evento"
          titulo="Un evento nuevo"
          detalle="Le pones nombre y sigues"
          elegida={p.evento === 'nuevo'}
          onElegir={() => p.onEvento('nuevo')}
        />
        {p.evento === 'nuevo' && (
          <label className={s.campo}>
            <span>Nombre del evento</span>
            <input
              value={p.nombre}
              maxLength={80}
              placeholder='Como "XV años de Camila"'
              onChange={(e) => p.onNombre(e.target.value)}
            />
          </label>
        )}
        <BotonMovil disabled={faltaNombre} onClick={() => setHoja(undefined)}>
          Listo
        </BotonMovil>
      </HojaMovil>

      <HojaMovil
        abierta={hoja === 'nota'}
        titulo="Nota para el proveedor"
        onCerrar={() => setHoja(undefined)}
      >
        <label className={s.campo}>
          <span>Lo que quieras que sepa (opcional)</span>
          <textarea
            value={p.notas}
            maxLength={500}
            rows={4}
            placeholder='Como "Queremos entrar a montar desde las 5 de la tarde"'
            onChange={(e) => p.onNotas(e.target.value)}
          />
        </label>
        <BotonMovil onClick={() => setHoja(undefined)}>Guardar nota</BotonMovil>
      </HojaMovil>
    </div>
  )
}
