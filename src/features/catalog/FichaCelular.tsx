import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useFavoritos } from '@/features/favorites'
import { PanelFiesta } from '@/features/planner'
import { MAS_FOTOS } from '@/features/media'
import {
  AvisoMovil,
  AvisoPrecio,
  BotonMovil,
  CapaMovil,
  Cuentas,
  FilaMovil,
  HojaMovil,
  HuecoPie,
  ListaMovil,
  Pastillas,
  PieMovil,
  Redondo,
  Icon,
} from '@/shared/components'
import { formatDays, formatMoney } from '@/shared/lib/formato'
import type { ExtraElegido, OpcionRenta } from '@/features/bookings/api'
import { ElegirExtras } from '@/features/bookings/Extras'
import type { Ficha, Foto, Servicio, TurnoDia, Unidad } from './api'
import { extrasSoloVer, precioDelPie, preciosPorFecha, type CuentaFicha } from './cuentaFicha'
import { Disponibilidad } from './Disponibilidad'
import { AgendarVisita } from '@/features/visits'
import { ResenasNegocio } from '@/features/reviews'
import { DondeQueda } from './DondeQueda'
import { Paquetes } from './Paquetes'
import { textoVariosDias } from './rentas'
import { UltimoDia } from './VariosDias'
import s from './fichaCelular.module.css'

// Ficha del servicio en celular (Figma · Cliente · "1 · CELULAR · Buscar y ver un servicio":
// 5 El servicio, 6 Al bajar, 7 Elegir fecha y turno, 8 Fotos por sección). Mismos datos que la de
// escritorio; la fecha y el turno se eligen en una capa aparte y el pie lleva el botón principal.

const UNIDAD: Record<Unidad, string> = {
  fijo: 'evento',
  persona: 'persona',
  hora: 'hora',
  dia: 'día',
}
const ANTICIPO_MINIMO = 500
const dinero = (n: number) => formatMoney(n, { cents: false })

export type EstadoFicha = {
  ficha: Ficha
  servicio?: Servicio
  elegirServicio: (id: string) => void
  fecha: string
  onFecha: (f: string) => void
  turno?: TurnoDia
  onTurno: (t?: TurnoDia) => void
  onSinAbrir: (v: boolean) => void
  renta: { opciones: OpcionRenta[]; fallo: boolean }
  /** RF-062 · Lo que cuesta con la fecha, el turno y los extras elegidos. */
  cuenta?: CuentaFicha
  /** AAAA-MM-DD en la hora del negocio. */
  hoy: string
  extras: ExtraElegido[]
  onExtra: (id: string, cantidad: number) => void
  dias: number
  /** Los elegidos en el calendario, aunque todavía falte el turno. */
  diasALaVista: number
  onDias: (d: number) => void
  asistentes: number
  /** Todas, con la portada primero. */
  carrusel: Foto[]
  secciones: { seccion: string | null; fotos: Foto[] }[]
  verFoto: (id: string) => void
  esMio: boolean
  evento: string | null
  colonia: string | null
  /** Dirección del perfil del negocio (RF-127). */
  perfil: string
  aApartar: (
    servicio: string,
    turno: string,
    fecha: string,
    invitados: number,
    dias: number,
    extras: ExtraElegido[],
  ) => string
}

/** Las fotos de arriba: se pasan con el dedo y, al tocar una, se abre la galería. */
function Carrusel({ fotos, alTocar }: { fotos: Foto[]; alTocar: (id: string) => void }) {
  const [i, setI] = useState(0)
  return (
    <>
      <div
        className={s.carrusel}
        onScroll={(e) => {
          const { scrollLeft, clientWidth } = e.currentTarget
          if (clientWidth) setI(Math.round(scrollLeft / clientWidth))
        }}
      >
        {fotos.map((f, n) => (
          <button
            key={f.id}
            type="button"
            className={s.foto}
            aria-label={fotos.length === 1 ? 'Ver la foto' : `Ver las ${fotos.length} fotos`}
            aria-hidden={n !== i}
            tabIndex={n === i ? 0 : -1}
            onClick={() => alTocar(f.id)}
          >
            {/* La que sigue se pide antes de llegar a ella. */}
            <img
              src={f.url}
              alt=""
              loading={Math.abs(n - i) <= 1 ? 'eager' : 'lazy'}
              draggable={false}
            />
          </button>
        ))}
      </div>
      {fotos.length > 1 && (
        <span className={s.cuenta}>
          {i + 1} de {fotos.length}
        </span>
      )}
    </>
  )
}

export function FichaCelular(e: EstadoFicha) {
  const { ficha, servicio, fecha, turno, dias, cuenta, extras, esMio, evento } = e
  const navegar = useNavigate()
  const { esFavorito, alternar } = useFavoritos()
  const [eligiendo, setEligiendo] = useState(false)
  const [hoja, setHoja] = useState<'pagos' | 'resenas'>()
  const nombre = servicio?.name ?? ficha.name
  const portada = e.carrusel[0]
  const guardado = esFavorito(ficha.id)
  const listo = Boolean(servicio && fecha && turno)
  const irApartar = () =>
    servicio &&
    turno &&
    navegar(e.aApartar(servicio.id, turno.shift_id, fecha, e.asistentes, dias, extras))

  const compartir = async () => {
    try {
      if (navigator.share) await navigator.share({ title: nombre, url: location.href })
      else await navigator.clipboard.writeText(location.href)
    } catch {
      // Se cerró la hoja de compartir: no pasa nada.
    }
  }

  const precio = servicio?.precio
  const textoPrecio = cuenta ? precioDelPie(cuenta, listo || extras.length > 0) : 'Consultar'
  const cuantosExtras = extras.reduce((n, x) => n + x.cantidad, 0)
  const notaPrecio = listo
    ? `${formatDays(fecha, dias)}, ${turno!.shift_name.toLowerCase()}`
    : precio
      ? `${fecha ? '' : 'Desde, '}por ${UNIDAD[cuenta?.unidad ?? precio.unit]}${fecha ? ' ese día' : ''}`
      : 'Precio a consultar'
  // Los extras se ven en el precio desde que se agregan, aunque falte la fecha o el turno.
  const notaPie =
    cuantosExtras && cuenta?.total != null
      ? `Con ${cuantosExtras} ${cuantosExtras === 1 ? 'extra' : 'extras'}, ${
          listo ? notaPrecio : fecha ? 'en esa fecha' : 'precio desde'
        }`
      : notaPrecio
  const precios = servicio ? preciosPorFecha(servicio.tarifas, e.hoy) : []
  const motivo = servicio && cuenta && (
    <AvisoPrecio tarifas={servicio.tarifas} dias={cuenta.losDias} />
  )

  const datos = servicio
    ? [
        servicio.capacityMax && `Hasta ${servicio.capacityMax} invitados`,
        servicio.durationMin &&
          `${Math.round((servicio.durationMin / 60) * 10) / 10} horas de evento`,
        'Anticipo reembolsable durante 7 días',
        servicio.diasMax > 1 && textoVariosDias(servicio),
      ].filter(Boolean)
    : []

  return (
    <div className={s.pagina}>
      <div className={s.portada}>
        {portada ? (
          <Carrusel key={portada.id} fotos={e.carrusel} alTocar={e.verFoto} />
        ) : (
          <div className={s.foto} />
        )}
        <div className={s.botonesFoto}>
          <Redondo
            trazo="atras"
            etiqueta="Atrás"
            claro
            onClick={() => (window.history.length > 1 ? navegar(-1) : navegar('/'))}
          />
          <span>
            <Redondo
              trazo="compartir"
              etiqueta="Compartir"
              claro
              onClick={() => void compartir()}
            />
            <Redondo
              trazo={guardado ? 'corazonLleno' : 'corazon'}
              etiqueta={guardado ? 'Quitar de favoritos' : 'Guardar en favoritos'}
              claro
              onClick={() => alternar({ id: ficha.id, name: ficha.name, photo: portada?.url })}
            />
          </span>
        </div>
      </div>

      <div className={s.cuerpo}>
        <header className={s.encabezado}>
          <h1>{nombre}</h1>
          <p>
            {servicio && (
              <>
                De{' '}
                <Link to={e.perfil} className={s.negocio}>
                  {ficha.name}
                </Link>
              </>
            )}
            {servicio && e.colonia && ' · '}
            {e.colonia}
          </p>
          {ficha.rating !== null && (
            <p className={s.calificacion}>
              <Icon name="star" size={14} />
              <strong>{ficha.rating.toFixed(1)}</strong>
              <span className="solo-lectores">de calificación</span>
            </p>
          )}
        </header>

        {ficha.servicios.length > 1 && servicio && (
          <Pastillas
            etiqueta="Servicios de este negocio"
            opciones={ficha.servicios.map((x) => ({ valor: x.id, texto: x.name }))}
            valor={servicio.id}
            onCambio={e.elegirServicio}
          />
        )}

        {datos.length > 0 && (
          <ul className={s.datos}>
            {datos.map((d) => (
              <li key={String(d)}>{d}</li>
            ))}
          </ul>
        )}

        {esMio && (
          <AvisoMovil titulo="Este servicio es tuyo">
            Así lo ven tus clientes. No puedes apartarlo porque es de tu negocio.
          </AvisoMovil>
        )}

        {servicio && !evento && !esMio && (
          <button type="button" className={s.elegir} onClick={() => setEligiendo(true)}>
            <span>
              <strong>
                {listo ? notaPrecio : fecha ? formatDays(fecha, dias) : 'Elige tu fecha'}
              </strong>
              <small>
                {listo
                  ? 'Cambiar fecha o turno'
                  : fecha
                    ? 'Falta elegir el turno'
                    : 'Ver días y turnos libres'}
              </small>
            </span>
            <span aria-hidden="true">›</span>
          </button>
        )}

        {!evento && !esMio && motivo}

        {servicio && evento && !esMio && (
          <PanelFiesta evento={evento} servicio={servicio} className={s.panelFiesta} />
        )}

        {servicio && servicio.incluye.length > 0 && (
          <section className={s.bloque}>
            <h2>Qué incluye</h2>
            <ul className={s.incluye}>
              {servicio.incluye.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </section>
        )}

        {servicio?.description && (
          <section className={s.bloque}>
            <h2>Sobre este servicio</h2>
            <p>{servicio.description}</p>
          </section>
        )}

        {precios.length > 0 && (
          <section className={s.bloque}>
            <h2>Precios por fecha</h2>
            <Cuentas renglones={precios} />
          </section>
        )}

        {servicio && (
          <ElegirExtras
            key={`extras-${servicio.id}`}
            className={s.bloque}
            opciones={servicio.extras}
            elegidos={extras}
            onCambio={e.onExtra}
            soloVer={extrasSoloVer(esMio, evento)}
          />
        )}

        {servicio && !esMio && !evento && (
          <Paquetes key={`paquetes-${servicio.id}`} servicio={servicio.id} className={s.bloque} />
        )}

        {servicio && !esMio && (
          <AgendarVisita
            key={`visita-${servicio.id}`}
            servicio={servicio.id}
            negocio={ficha.id}
            className={s.bloque}
          />
        )}

        {servicio && (
          <section className={s.bloque}>
            <DondeQueda
              key={`lugar-${servicio.id}`}
              servicio={servicio.id}
              categoria={servicio.categoria}
              colonia={e.colonia}
            />
          </section>
        )}

        <ListaMovil>
          {e.secciones.map((g) => (
            <FilaMovil
              key={g.seccion ?? ''}
              titulo={`Fotos: ${g.seccion ?? MAS_FOTOS}`}
              detalle={g.fotos.length === 1 ? '1 foto' : `${g.fotos.length} fotos`}
              onClick={() => e.verFoto(g.fotos[0].id)}
            />
          ))}
          <FilaMovil
            titulo="Reseñas"
            detalle={
              ficha.rating !== null ? `${ficha.rating.toFixed(1)} de 5` : 'Todavía no hay reseñas'
            }
            onClick={() => setHoja('resenas')}
          />
          <FilaMovil
            titulo="Pagos y cancelación"
            detalle="Anticipo, saldo y qué se devuelve"
            onClick={() => setHoja('pagos')}
          />
          <FilaMovil
            titulo={`Ver el perfil de ${ficha.name}`}
            detalle={ficha.description ?? 'Sus servicios y sus reseñas'}
            a={e.perfil}
          />
        </ListaMovil>
        <HuecoPie />
      </div>

      {servicio && (
        <PieMovil precio={textoPrecio} nota={notaPie}>
          {esMio ? (
            <BotonMovil a={`/proveedor/servicios/${servicio.id}`}>Editar servicio</BotonMovil>
          ) : evento ? (
            <BotonMovil onClick={() => document.getElementById('mi-fiesta')?.scrollIntoView?.()}>
              Agregar a mi fiesta
            </BotonMovil>
          ) : listo ? (
            <BotonMovil onClick={irApartar}>Apartar</BotonMovil>
          ) : (
            <BotonMovil onClick={() => setEligiendo(true)}>
              {fecha ? 'Elegir turno' : 'Ver fechas'}
            </BotonMovil>
          )}
        </PieMovil>
      )}

      {servicio && (
        <CapaMovil
          abierta={eligiendo}
          titulo="Fecha y turno"
          onCerrar={() => setEligiendo(false)}
          pie={
            <PieMovil
              precio={textoPrecio}
              nota={listo ? notaPie : fecha ? 'Elige un turno' : 'Elige un día y un turno'}
              fijo={false}
            >
              <BotonMovil disabled={!listo} onClick={irApartar}>
                Continuar
              </BotonMovil>
            </PieMovil>
          }
        >
          {servicio.diasMax > 1 && (
            <p className={s.nota}>
              {textoVariosDias(servicio)} Toca el primer día y luego el último.
            </p>
          )}
          <Disponibilidad
            key={servicio.id}
            servicio={servicio.id}
            fecha={fecha}
            dias={e.diasALaVista}
            diasMax={servicio.diasMax}
            turno={turno?.shift_id ?? ''}
            onFecha={e.onFecha}
            onTurno={e.onTurno}
            onSinAbrir={e.onSinAbrir}
          />
          {servicio.diasMax > 1 && turno && (
            <UltimoDia servicio={servicio} {...e.renta} dias={dias} onDias={e.onDias} />
          )}
          {motivo}
        </CapaMovil>
      )}

      <HojaMovil
        abierta={hoja === 'pagos'}
        titulo="Pagos y cancelación"
        onCerrar={() => setHoja(undefined)}
      >
        {servicio && (
          <div className={s.politica}>
            <h3>Para apartar</h3>
            <p>
              {servicio.pideAnticipo
                ? `Pagas un anticipo del ${servicio.anticipoPct} % (mínimo ${dinero(ANTICIPO_MINIMO)}). Te lo devolvemos completo si cancelas en los siguientes 7 días.`
                : `Puedes apartar sin pagar y cubrir el anticipo del ${servicio.anticipoPct} % en las siguientes 24 horas.`}
            </p>
          </div>
        )}
        <div className={s.politica}>
          <h3>Si cancelas</h3>
          <p>
            {ficha.politicaCancelacion ??
              'Si el proveedor cancela, recibes el 100 % de lo que pagaste.'}
          </p>
        </div>
        <div className={s.politica}>
          <h3>Cambiar la fecha</h3>
          <p>Puedes pedir otra fecha. Depende de que esté libre y de que la acepten.</p>
        </div>
        <p className={s.nota}>
          Pagas por la app con tarjeta, OXXO o SPEI. Verás el teléfono del proveedor cuando pagues
          el anticipo.
        </p>
      </HojaMovil>

      <HojaMovil abierta={hoja === 'resenas'} titulo="Reseñas" onCerrar={() => setHoja(undefined)}>
        <ResenasNegocio proveedor={ficha.id} negocio={ficha.name} />
        <Link to="/reservas" className={s.enlace}>
          ¿Ya fuiste? Califica desde Mis reservas
        </Link>
      </HojaMovil>
    </div>
  )
}
