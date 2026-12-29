import { aMiFiesta, CompararNegocio, PanelFiesta, VentanaComparar } from '@/features/planner'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { MAS_FOTOS, VisorFotos } from '@/features/media'
import {
  CATEGORIAS,
  Encabezado,
  leerBusqueda,
  PieDePagina,
  type Categoria,
} from '@/features/search'
import { Alert, AvisoPrecio, Button, Icon } from '@/shared/components'
import { formatDays, formatMoney, todayIn } from '@/shared/lib/formato'
import { pesosPor } from '@/shared/lib/tarifas'
import {
  extrasATexto,
  extrasDeTexto,
  extrasElegidos,
  porQueElTotal,
  type ExtraElegido,
} from '@/features/bookings/api'
import { ElegirExtras } from '@/features/bookings/Extras'
import {
  cargarFicha,
  claveTurno,
  type Ficha,
  type Servicio,
  type TurnoDia,
  type Unidad,
} from './api'
import {
  cuentaDeFicha,
  extrasSoloVer,
  precioDelPie,
  preciosPorFecha,
  type CuentaFicha,
} from './cuentaFicha'
import { Disponibilidad } from './Disponibilidad'
import { AgendarVisita, useHorasLibres } from '@/features/visits'
import { Ventana } from '@/features/provider/calendar/Ventana'
import { DondeQueda } from './DondeQueda'
import { verEjemplos } from './ejemplos'
import { AccionesTitulo, ConoceElLugar, Frecuentes, Organizador, QuePreguntar } from './Maqueta'
import { Paquetes } from './Paquetes'
import { DEVOLUCION, DEVOLUCION_DESPUES, SI_CANCELA_PROVEEDOR, textoReserva } from './politicas'
import { PreciosPorFecha } from './PreciosPorFecha'
import { Sugeridos } from './Sugeridos'
import { FichaCelular } from './FichaCelular'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { diasEntre, textoVariosDias, useOpcionesRenta } from './rentas'
import { UltimoDia } from './VariosDias'
import { acomodarFotos } from './fotos'
import { aPerfil } from './perfil/enlace'
import { ResenasNegocio } from '@/features/reviews'
import s from './ficha.module.css'

// RF-020 · Ficha del proveedor. Figma: "Ficha del salón" (escritorio y celular).
// Lo que aún no funciona (chat, video…) está en Maqueta.tsx.

const UNIDAD: Record<Unidad, string> = {
  fijo: 'evento',
  persona: 'persona',
  hora: 'hora',
  dia: 'día',
}
/** El anticipo nunca baja de $500 (regla de negocio). */

const dinero = (n: number) => formatMoney(n, { cents: false })
const nombreCategoria = (slug: string) => CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? ''

type Carga = { slug: string; ficha?: Ficha | null }

export function FichaPage() {
  const { slug = '' } = useParams()
  const { client, session, loading } = useAuth()
  const yo = session?.user.id
  const [carga, setCarga] = useState<Carga>()

  useEffect(() => {
    if (loading) return
    let activo = true
    cargarFicha(client, slug, yo).then(
      (ficha) => activo && setCarga({ slug, ficha }),
      () => activo && setCarga({ slug }),
    )
    return () => {
      activo = false
    }
  }, [client, slug, yo, loading])

  const actual = carga?.slug === slug ? carga : undefined
  // En celular la ficha lleva su propio diseño, con la foto hasta arriba y sin pie de página.
  const celular = useEsCelular()
  const conFicha = Boolean(actual?.ficha)

  return (
    <div className={s.pagina}>
      <Encabezado celular={celular && conFicha ? { oculto: true } : { titulo: '' }} />
      <main className={celular && conFicha ? undefined : s.principal}>
        {!actual ? (
          <p role="status">Cargando…</p>
        ) : actual.ficha === undefined ? (
          <Alert type="error" title="No pudimos cargar este negocio">
            Revisa tu internet y recarga la página.
          </Alert>
        ) : actual.ficha === null ? (
          <div className={s.nada}>
            <h1>Este negocio no está disponible</h1>
            <Link to="/">Ir al inicio</Link>
          </div>
        ) : (
          <Contenido
            key={slug}
            ficha={actual.ficha}
            slug={slug}
            esMio={actual.ficha.dueno === yo}
          />
        )}
      </main>
      {!(celular && conFicha) && <PieDePagina />}
    </div>
  )
}

function Contenido({ ficha, slug, esMio }: { ficha: Ficha; slug: string; esMio: boolean }) {
  const [parametros, setParametros] = useSearchParams()
  const lugar = useLocation()
  const navegar = useNavigate()
  const celular = useEsCelular()
  // Si se llega desde una búsqueda, se conserva el servicio de esa categoría y la fecha.
  const [busqueda] = useState(() => leerBusqueda(parametros))
  const [elegido, setElegido] = useState(
    () =>
      (
        ficha.servicios.find((x) => x.id === parametros.get('servicio')) ??
        ficha.servicios.find((x) => x.categoria === parametros.get('categoria')) ??
        ficha.servicios[0]
      )?.id,
  )
  const [fecha, setFecha] = useState(busqueda.fecha)
  const [turno, setTurno] = useState<TurnoDia>()
  // El día elegido está más allá de lo que el proveedor abre.
  const [sinAbrir, setSinAbrir] = useState(false)
  const [invitados, setInvitados] = useState(busqueda.invitados ?? 150)
  const [diasElegidos, setDias] = useState(1)
  const [visor, setVisor] = useState<number>()
  // Bloque A4 · Si se abre desde el Armador (?evento=…) la fecha y los invitados son los de esa
  // fiesta: no se elige fecha aquí, solo se agrega el servicio a la fiesta.
  const evento = parametros.get('evento')
  const servicio = ficha.servicios.find((x) => x.id === elegido)
  const asistentes = Math.min(invitados, servicio?.capacityMax ?? 5000)
  // RF-126 · Varios días seguidos: si en ese turno no caben los que eligió, los más que sí caben.
  // Por horas se renta un solo día: no hay opciones de varios días.
  const renta = useOpcionesRenta(
    servicio,
    fecha,
    turno?.inicio ? undefined : (turno?.shift_id ?? undefined),
    asistentes,
  )
  const opcion = renta.opciones.findLast((o) => o.dias <= diasElegidos)
  const dias = opcion?.dias ?? 1
  // En el calendario se ven los días elegidos aunque todavía falte el turno.
  const diasALaVista = opcion ? dias : diasElegidos
  // RF-063 · Los extras que va agregando; al volver de apartar se conservan.
  const [cantidades, setCantidades] = useState(() => extrasDeTexto(parametros.get('extras')))
  const extras = evento ? [] : extrasElegidos(servicio?.extras ?? [], cantidades)
  const ponerExtra = (id: string, cantidad: number) =>
    setCantidades((c) => ({ ...c, [id]: cantidad }))
  const hoy = todayIn({ timeZone: ficha.timeZone })
  const cuenta =
    servicio &&
    cuentaDeFicha({
      servicio,
      fecha,
      dias: diasALaVista,
      turno,
      invitados: asistentes,
      opcion,
      extras,
      zona: ficha!.timeZone,
    })
  /** Primero se toca el primer día y luego el último; otro toque empieza de nuevo. */
  const elegirDia = (dia: string) => {
    const lleva = diasEntre(fecha, dia)
    if (fecha && !sinAbrir && diasElegidos === 1 && lleva > 0 && lleva < (servicio?.diasMax ?? 1))
      return setDias(lleva + 1)
    setFecha(dia)
    setTurno(undefined)
    setDias(1)
  }
  // RF-025 · La ventana de comparar va en la dirección, para que "atrás" la cierre sin salir de aquí.
  const comparando = parametros.get('comparar') === '1'
  const abrirComparar = () => {
    const p = new URLSearchParams(parametros)
    p.set('comparar', '1')
    setParametros(p, { preventScrollReset: true, state: { comparando: true } })
  }
  const cerrarComparar = () => {
    if ((lugar.state as { comparando?: boolean } | null)?.comparando) return void navegar(-1)
    const p = new URLSearchParams(parametros)
    p.delete('comparar')
    setParametros(p, { replace: true, preventScrollReset: true })
  }
  // Se entra a un servicio: su nombre es el título; el del negocio va debajo.
  const nombre = servicio?.name ?? ficha.name
  // RF-127 · El perfil del negocio conserva la fecha, los invitados y la fiesta.
  const perfil = aPerfil(slug, { fecha, invitados: busqueda.invitados, evento })
  const colonia = servicio?.colonia ?? ficha.colonia
  // Primero las fotos del servicio elegido.
  const { mosaico, carrusel, todas, secciones } = acomodarFotos(
    ficha.fotos,
    elegido,
    servicio?.categoria ?? '',
  )
  // RF-040 · Si el lugar recibe visitas, "Agendar una visita" abre la ventana para elegir la hora.
  const horasVisita = useHorasLibres(!celular && servicio && !esMio ? servicio.id : undefined)
  const [visitando, setVisitando] = useState(false)
  const verVisita = horasVisita.libres ? () => setVisitando(true) : undefined
  const enRevision = todas.filter((f) => f.pendiente).length
  // La portada abre la galería desde arriba; las demás, en la sección de esa foto.
  const verFoto = (id: string) =>
    setVisor(id === carrusel[0]?.id ? 0 : todas.findIndex((f) => f.id === id))

  if (celular)
    return (
      <>
        <FichaCelular
          ficha={ficha}
          servicio={servicio}
          elegirServicio={(id) => {
            setElegido(id)
            setTurno(undefined)
            setDias(1)
          }}
          fecha={fecha}
          onFecha={elegirDia}
          turno={turno}
          onTurno={setTurno}
          onSinAbrir={setSinAbrir}
          renta={renta}
          cuenta={cuenta}
          hoy={hoy}
          extras={extras}
          onExtra={ponerExtra}
          dias={dias}
          diasALaVista={diasALaVista}
          onDias={setDias}
          asistentes={asistentes}
          carrusel={carrusel}
          secciones={secciones}
          verFoto={verFoto}
          esMio={esMio}
          evento={evento}
          colonia={colonia}
          aApartar={aApartar}
          perfil={perfil}
        />
        {visor !== undefined && (
          <VisorFotos recorrido fotos={todas} inicio={visor} alCerrar={() => setVisor(undefined)} />
        )}
      </>
    )

  return (
    <>
      <nav className={s.ruta} aria-label="Ruta">
        {evento ? (
          <Link to={aMiFiesta(evento, servicio?.categoria, parametros.get('desde') === 'evento')}>
            Mi fiesta
          </Link>
        ) : (
          <Link to="/">Inicio</Link>
        )}
        {servicio && (
          <>
            <span aria-hidden="true">/</span>
            {evento ? (
              <span>{nombreCategoria(servicio.categoria)}</span>
            ) : (
              <Link to="/categorias">{nombreCategoria(servicio.categoria)}</Link>
            )}
          </>
        )}
        <span aria-hidden="true">/</span>
        <span aria-current="page">{nombre}</span>
      </nav>

      <header className={s.titulo}>
        <AccionesTitulo
          negocio={{ id: ficha.id, name: ficha.name, photo: mosaico[0]?.url }}
          titulo={nombre}
        />
        <h1>{nombre}</h1>
        <p>
          {servicio && (
            <span>
              De{' '}
              <Link to={perfil} className={s.negocio}>
                {ficha.name}
              </Link>
            </span>
          )}
          {ficha.rating !== null && (
            <span className={s.dato}>
              <Icon name="star" size={14} />
              <span className="solo-lectores">Calificación</span>
              {ficha.rating.toFixed(1)}
            </span>
          )}
          {colonia && <span>{colonia}</span>}
          {ficha.premium && (
            <span className={s.dato}>
              <Icon name="shield" size={14} />
              Verificado Premium
            </span>
          )}
        </p>
      </header>

      {todas.length > 0 && (
        <div className={s.galeria} data-cuantas={mosaico.length}>
          {mosaico.map((f, i) => (
            <button
              key={f.id}
              type="button"
              aria-label={`Ver foto ${i + 1} de ${todas.length}`}
              onClick={() => verFoto(f.id)}
            >
              <img src={f.url} alt="" loading={i ? 'lazy' : 'eager'} />
            </button>
          ))}
          {verEjemplos() && (
            <div className={s.pastillas}>
              <button type="button">Ver video del lugar</button>
              <button type="button">Tour virtual 360°</button>
            </div>
          )}
          <button type="button" className={s.verTodas} onClick={() => setVisor(0)}>
            {todas.length === 1 ? 'Ver la foto' : `Ver las ${todas.length} fotos`}
          </button>
        </div>
      )}
      {secciones.length > 0 && (
        <div className={s.secciones} role="group" aria-label="Fotos por sección">
          {secciones.map((g) => (
            <button
              key={g.seccion ?? ''}
              type="button"
              className={s.pildora}
              onClick={() => verFoto(g.fotos[0].id)}
            >
              {g.seccion ?? MAS_FOTOS} · {g.fotos.length}
            </button>
          ))}
        </div>
      )}
      {esMio && enRevision > 0 && (
        <p className={s.nota}>
          {enRevision === 1
            ? 'Tienes 1 foto en revisión. Por ahora solo la ves tú; saldrá en la búsqueda y la verá el cliente cuando el equipo de ORGANICE la apruebe.'
            : `Tienes ${enRevision} fotos en revisión. Por ahora solo las ves tú; saldrán en la búsqueda y las verá el cliente cuando el equipo de ORGANICE las apruebe.`}
        </p>
      )}
      {visor !== undefined && (
        <VisorFotos recorrido fotos={todas} inicio={visor} alCerrar={() => setVisor(undefined)} />
      )}

      <div className={s.columnas}>
        <div className={s.izquierda}>
          {ficha.description && (
            <section className={s.caja}>
              <h2>Sobre este negocio</h2>
              <p>{ficha.description}</p>
            </section>
          )}

          {servicio && servicio.incluye.length > 0 && (
            <section className={s.caja}>
              <h2>Qué incluye</h2>
              <ul className={s.incluye}>
                {servicio.incluye.map((x) => (
                  <li key={x}>
                    <span aria-hidden="true">✓</span>
                    {x}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {ficha.servicios.length > 0 && (
            <section className={s.caja}>
              <h2>Servicios</h2>
              <ul className={s.servicios}>
                {ficha.servicios.map((x) => (
                  <li key={x.id}>
                    <button
                      type="button"
                      aria-pressed={x.id === elegido}
                      onClick={() => {
                        setElegido(x.id)
                        setTurno(undefined)
                        setDias(1)
                      }}
                    >
                      <strong>{x.name}</strong>
                      <span>
                        {x.precio
                          ? `${x.tarifas.length > 1 ? 'Desde ' : ''}${dinero(x.precio.amount)}`
                          : 'Consultar'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {servicio && <Detalle servicio={servicio} hoy={hoy} fecha={fecha} />}
            </section>
          )}

          {servicio && !evento && !esMio && (
            <Paquetes key={`paquetes-${servicio.id}`} servicio={servicio.id} className={s.caja} />
          )}

          {servicio && !evento && (
            <section className={s.caja} id="disponibilidad">
              <h2>Disponibilidad</h2>
              <p>
                Elige la fecha de tu fiesta para ver los turnos libres.
                {servicio.diasMax > 1 &&
                  ` ${textoVariosDias(servicio)} Toca el primer día y luego el último.`}
              </p>
              <Disponibilidad
                key={servicio.id}
                servicio={servicio.id}
                fecha={fecha}
                dias={diasALaVista}
                diasMax={servicio.diasMax}
                turno={claveTurno(turno)}
                onFecha={elegirDia}
                onTurno={setTurno}
                onSinAbrir={setSinAbrir}
              />
              {servicio.diasMax > 1 && turno && !turno.inicio && (
                <UltimoDia servicio={servicio} {...renta} dias={dias} onDias={setDias} />
              )}
            </section>
          )}

          {servicio && (
            <ElegirExtras
              key={`extras-${servicio.id}`}
              className={s.caja}
              opciones={servicio.extras}
              elegidos={extras}
              onCambio={ponerExtra}
              soloVer={extrasSoloVer(esMio, evento)}
            />
          )}

          {verEjemplos() && <ConoceElLugar fotos={todas} />}
          <section className={s.caja}>
            <h2>Reseñas de {ficha.name}</h2>
            <ResenasNegocio
              proveedor={ficha.id}
              negocio={ficha.name}
              muestra={3}
              todas={`${perfil}#resenas`}
            />
          </section>
        </div>

        <aside className={s.derecha}>
          {servicio && esMio && <EsTuyo servicio={servicio} />}
          {servicio && evento && !esMio && (
            <PanelFiesta evento={evento} servicio={servicio} className={`${s.caja} ${s.resumen}`} />
          )}
          {servicio && !evento && !esMio && (
            <Resumen
              servicio={servicio}
              fecha={fecha}
              turno={turno}
              sinAbrir={sinAbrir}
              invitados={asistentes}
              dias={diasALaVista}
              cuenta={cuenta!}
              extras={extras}
              onInvitados={setInvitados}
              onVisita={verVisita}
            />
          )}
          {servicio && (
            <CompararNegocio
              negocio={slug}
              className={s.caja}
              categoria={servicio.categoria}
              onAbrir={abrirComparar}
            />
          )}
          <Organizador nombre={ficha.name} perfil={perfil} />
          <section className={s.caja}>
            <h2>Políticas</h2>
            <p>Lo que debes saber antes de apartar.</p>
            {servicio && (
              <div className={s.politica}>
                <h3>Reserva y anticipo</h3>
                <p>{textoReserva(servicio)}</p>
              </div>
            )}
            <div className={s.politica}>
              <h3>Cancelación</h3>
              <p>{DEVOLUCION}</p>
              <p>{ficha.politicaCancelacion ?? DEVOLUCION_DESPUES}</p>
              <p>{SI_CANCELA_PROVEEDOR}</p>
            </div>
            <div className={s.politica}>
              <h3>Reprogramación</h3>
              <p>Puedes pedir otra fecha. Depende de que esté libre y de que la acepten.</p>
            </div>
          </section>
          {servicio && (
            <DondeQueda
              key={`lugar-${servicio.id}`}
              servicio={servicio.id}
              categoria={servicio.categoria}
              colonia={colonia}
            />
          )}
          {!esMio && <QuePreguntar onVisita={verVisita} />}
          {verEjemplos() && <Frecuentes />}
        </aside>
      </div>

      {servicio && visitando && (
        <Ventana
          titulo="Agenda una visita"
          tocarAfuera={false}
          onCerrar={() => setVisitando(false)}
        >
          {() => (
            <AgendarVisita
              servicio={servicio.id}
              negocio={ficha.id}
              horas={horasVisita}
              enVentana
            />
          )}
        </Ventana>
      )}
      {servicio && comparando && (
        <VentanaComparar
          negocio={slug}
          categoria={servicio.categoria}
          fecha={fecha}
          invitados={invitados}
          onFecha={(f) => {
            setFecha(f)
            setTurno(undefined)
          }}
          onInvitados={(n) => setInvitados(n ?? 150)}
          evento={evento}
          enEvento={parametros.get('desde') === 'evento'}
          onCerrar={cerrarComparar}
        />
      )}
      {servicio && !evento && (
        <Sugeridos
          categoria={servicio.categoria as Categoria}
          fecha={fecha || todayIn()}
          excepto={ficha.id}
        />
      )}
      {servicio && (
        <div className={s.barraFija}>
          <p>
            <strong>{precioDelPie(cuenta!, Boolean(turno) || extras.length > 0)}</strong>
            <span>
              {esMio
                ? 'Este servicio es tuyo'
                : evento
                  ? 'Para tu fiesta'
                  : fecha
                    ? formatDays(fecha, dias)
                    : 'Elige tu fecha'}
            </span>
          </p>
          {/* Con fecha y turno elegidos lleva a apartar; si no, baja al calendario. */}
          <a
            className={s.ir}
            href={
              (esMio && `/proveedor/servicios/${servicio.id}`) ||
              (evento && '#mi-fiesta') ||
              (fecha && turno && aApartar(servicio.id, turno, fecha, asistentes, dias, extras)) ||
              '#disponibilidad'
            }
          >
            {esMio ? 'Editar servicio' : evento ? 'Agregar a mi fiesta' : 'Apartar fecha'}
          </a>
        </div>
      )}
    </>
  )
}

function Detalle({ servicio, hoy, fecha }: { servicio: Servicio; hoy: string; fecha: string }) {
  const hayPrecios = preciosPorFecha(servicio.tarifas, hoy).length > 0
  const datos = [
    servicio.capacityMax && `Hasta ${servicio.capacityMax} invitados`,
    servicio.durationMin && `${Math.round((servicio.durationMin / 60) * 10) / 10} horas`,
  ].filter(Boolean)
  return (
    <div className={s.detalle}>
      {datos.length > 0 && <p>{datos.join(' · ')}</p>}
      {servicio.description && <p>{servicio.description}</p>}
      {hayPrecios && (
        <>
          <h3>Precios por fecha</h3>
          <PreciosPorFecha tarifas={servicio.tarifas} hoy={hoy} fecha={fecha} />
        </>
      )}
    </div>
  )
}

/** RF-031 · Dirección de la pantalla de apartar (bloque A2), con lo elegido en la ficha. */
function aApartar(
  servicio: string,
  turno: TurnoDia,
  fecha: string,
  invitados: number,
  dias: number,
  extras: ExtraElegido[],
) {
  // RF-067 · Por horas no hay turno: se lleva la hora de inicio.
  const p = new URLSearchParams(
    turno.inicio
      ? { servicio, hora: turno.inicio, fecha, invitados: String(invitados) }
      : { servicio, turno: turno.shift_id ?? '', fecha, invitados: String(invitados) },
  )
  if (dias > 1 && !turno.inicio) p.set('dias', String(dias))
  if (extras.length) p.set('extras', extrasATexto(extras))
  return `/reservar?${p}`
}

/** Nadie aparta en su propio negocio (la base tampoco lo permite). */
function EsTuyo({ servicio }: { servicio: Servicio }) {
  return (
    <section className={`${s.caja} ${s.resumen}`} aria-label="Este servicio es tuyo">
      <p className={s.precio}>
        {servicio.precio ? (
          <>
            Desde <strong>{dinero(servicio.precio.amount)}</strong> / {UNIDAD[servicio.precio.unit]}
          </>
        ) : (
          <strong>Precio a consultar</strong>
        )}
      </p>
      <h2>Este servicio es tuyo</h2>
      <p className={s.nota}>
        Así lo ven tus clientes. No puedes apartarlo porque es de tu negocio. Si ya tienes ocupada
        una fecha, bloquéala en tu calendario.
      </p>
      <Link className={s.accion} data-principal to={`/proveedor/servicios/${servicio.id}`}>
        Editar servicio
      </Link>
      <Link className={s.accion} to="/proveedor/calendario">
        Ir a mi calendario
      </Link>
    </section>
  )
}

type PropsResumen = {
  servicio: Servicio
  fecha: string
  /** RF-126 · Los días marcados en el calendario. */
  dias: number
  turno?: TurnoDia
  sinAbrir: boolean
  invitados: number
  onInvitados: (invitados: number) => void
  cuenta: CuentaFicha
  extras: ExtraElegido[]
  /** RF-040 · Solo si el lugar recibe visitas. */
  onVisita?: () => void
}

function Resumen({
  servicio,
  fecha,
  dias,
  turno,
  sinAbrir,
  invitados,
  onInvitados,
  cuenta,
  extras,
  onVisita,
}: PropsResumen) {
  const navegar = useNavigate()
  // Si se toca "Apartar" sin fecha o turno, se dice qué falta.
  const [falta, setFalta] = useState(false)
  const listo = Boolean(fecha && turno)
  const { total, anticipo, unitario } = cuenta
  const maximo = servicio.capacityMax ?? 5000

  return (
    <section className={`${s.caja} ${s.resumen}`} aria-label="Tu fecha">
      <p className={s.precio}>
        {unitario !== null ? (
          <>
            {fecha ? '' : 'Desde '}
            <strong>{pesosPor(unitario, 'fijo')}</strong> / {UNIDAD[cuenta.unidad]}
          </>
        ) : (
          <strong>{cuenta.sinPrecio ? 'Sin precio para esa fecha' : 'Precio a consultar'}</strong>
        )}
      </p>
      {!fecha && servicio.tarifas.length > 1 && (
        <p className={s.nota}>El precio cambia según la fecha.</p>
      )}
      <AvisoPrecio tarifas={servicio.tarifas} dias={cuenta.losDias} />
      <div className={s.campos}>
        <a href="#disponibilidad">
          <span>Fecha del evento</span>
          {fecha
            ? `${formatDays(fecha, dias)}${turno ? ` · ${turno.shift_name.toLowerCase()}` : sinAbrir ? ' · todavía no abre' : ' · elige un turno'}`
            : 'Elige tu fecha en el calendario'}
        </a>
        <div>
          <p>
            <span>Invitados</span>
            {invitados} personas
          </p>
          <button
            type="button"
            aria-label="Menos invitados"
            onClick={() => onInvitados(Math.max(10, invitados - 10))}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Más invitados"
            onClick={() => onInvitados(Math.min(maximo, invitados + 10))}
          >
            +
          </button>
        </div>
      </div>
      {total !== null && anticipo !== null ? (
        <>
          <dl className={s.cuentas}>
            {cuenta.renglones.map((r) => (
              <div key={r.concepto}>
                <dt>{r.concepto}</dt>
                <dd>{r.monto}</dd>
              </div>
            ))}
            {cuenta.pagos.map((r, i) => (
              <div key={r.concepto} data-corte={i === 0 || undefined}>
                <dt>{r.concepto}</dt>
                <dd>{r.monto}</dd>
              </div>
            ))}
          </dl>
          {cuenta.pronto && <p className={s.nota}>{porQueElTotal(servicio.saldoDias)}</p>}
        </>
      ) : (
        unitario !== null && (
          <p className={s.nota}>
            {turno ? 'Calculando el total…' : 'Elige el turno para ver el total.'}
          </p>
        )
      )}
      <Button
        fullWidth
        onClick={() => {
          if (fecha && turno) {
            void navegar(aApartar(servicio.id, turno, fecha, invitados, dias, extras))
            return
          }
          setFalta(true)
          document.getElementById('disponibilidad')?.scrollIntoView?.({ behavior: 'smooth' })
        }}
      >
        Apartar fecha
      </Button>
      {onVisita && (
        <Button variant="secondary" fullWidth onClick={onVisita}>
          Agendar una visita
        </Button>
      )}
      {falta && !listo ? (
        <p className={s.nota} role="alert">
          {sinAbrir
            ? 'Ese día todavía no abre. Elige otro para apartar o pide que te avisemos.'
            : `${fecha ? 'Elige un turno' : 'Elige la fecha y el turno'} en el calendario para apartar.`}
        </p>
      ) : (
        <p className={s.nota}>Todavía no se cobra nada: en el siguiente paso confirmas.</p>
      )}
    </section>
  )
}
