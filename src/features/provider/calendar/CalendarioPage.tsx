import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Select } from '@/shared/components'
import {
  formatDateLong,
  formatDayMonth,
  formatMonthYear,
  todayIn,
  formatDays,
} from '@/shared/lib/formato'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { dinero, tipoEvento } from '../reservas/reservas'
import {
  bloqueables,
  DIAS_CORTOS,
  diaSemana,
  esDia,
  estaAbierta,
  fechaCorta,
  juntar,
  MESES_ANTICIPACION,
  ocupacion,
  porAbrir,
  rangoDe,
  resumenDia,
  semanaDe,
  sinPago,
  sumarDias,
  sumarMeses,
  textoBloqueo,
  textoCierre,
  textoConflictos,
  textoSemana,
  type Agenda,
  type Bloqueo,
  type Cierre,
  type EventoPropio,
  type FechaAnual,
  type Tarea,
  type Ventana as Anticipacion,
  type Vista,
} from './agenda'
import {
  abrirFechas,
  bloquearFechas,
  cambiarAnticipacion,
  cerrarCadaSemana,
  eliminarEvento,
  eliminarTarea,
  guardarAnuales,
  guardarEvento,
  guardarTarea,
  leerAgenda,
  marcarTarea,
  quitarBloqueo,
} from './api'
import { Agregar, type Nota } from './Agregar'
import { AltoSuave } from './AltoSuave'
import { BloquearFechas, type ModoBloqueo } from './BloquearFechas'
import { ConectarCalendario, TarjetaConectar } from './ConectarCalendario'
import { leerConectados, type Conectados } from './externo'
import { DiaHoras, LeyendaHoras, SemanaHoras } from './Horas'
import { SelectorMes } from './SelectorMes'
import { Proximas, TareasDia } from './Tareas'
import { Ventana } from './Ventana'
import {
  calendarioVisitas,
  guardarDia,
  HorariosVisitas,
  VisitaDelNegocio,
  type CalendarioVisitas,
  type Rango,
  type Visita,
} from '@/features/visits'
import { textoRangos } from '@/features/visits/horas'
import { LeyendaVisitas, PanelVisitas, VistaMesVisitas } from './Visitas'
import {
  Apertura,
  Etiqueta,
  FichaEvento,
  FilaBloqueo,
  FilaExterno,
  Leyenda,
  VistaDia,
  VistaMes,
  VistaSemana,
} from './Vistas'
import s from './calendario.module.css'

// Bloque B2 · RF-064 · Calendario del proveedor (Figma · "Calendario · vista mensual").

const VISTAS: { id: Vista; texto: string }[] = [
  { id: 'mes', texto: 'Mes' },
  { id: 'semana', texto: 'Semana' },
  { id: 'dia', texto: 'Día' },
]

export function CalendarioPage() {
  return (
    <MarcoProveedor seccion="calendario">
      {(negocio) => <Calendario negocio={negocio.id} zona={negocio.zonaHoraria} />}
    </MarcoProveedor>
  )
}

type Aviso = { n: number; tipo: 'success' | 'warning' | 'error'; titulo: string; texto?: string }
/** Lo que se va a quitar, cuando hay que preguntar antes. */
type PorQuitar = {
  id: string
  titulo: string
  semanal: boolean
  anual: boolean
  juntos: number
  soloUno: boolean
}

const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const fechaLarga = (d: string) => `${formatDayMonth(d)} de ${d.slice(0, 4)}`
const mensaje = (e: unknown) =>
  e instanceof Error ? e.message : 'Revisa tu conexión e inténtalo de nuevo.'

function Calendario({ negocio, zona }: { negocio: string; zona: string }) {
  const { client } = useAuth()
  const celular = useEsCelular()
  const [params, setParams] = useSearchParams()
  // RF-040 · El mismo calendario, para las visitas: solo por mes.
  const visitas = params.get('modo') === 'visitas'
  const vista = visitas ? 'mes' : (VISTAS.find((v) => v.id === params.get('vista'))?.id ?? 'mes')
  const pedido = params.get('dia')
  const dia = esDia(pedido) ? pedido : todayIn({ timeZone: zona })
  const servicio = params.get('servicio')
  const mes = dia.slice(0, 7)
  const { desde, hasta } = rangoDe(mes)
  const clave = `${mes}|${servicio ?? ''}`

  // Los meses ya leídos: al volver a uno (o pasar al de al lado) sale de inmediato y se actualiza.
  const [leidas, setLeidas] = useState<Record<string, Agenda>>({})
  const [fallo, setFallo] = useState<string>()
  const [vuelta, setVuelta] = useState(0)
  const [ocupado, setOcupado] = useState(false)
  // La pestaña con la que se abre la ventana de bloquear.
  const [bloqueando, setBloqueando] = useState<ModoBloqueo>()
  // El evento, la cita o el pendiente que se está anotando o cambiando.
  const [nota, setNota] = useState<Nota>()
  const [porQuitar, setPorQuitar] = useState<PorQuitar>()
  const [aviso, setAviso] = useState<Aviso>()
  const [visita, setVisita] = useState<Visita>()
  const [horariosVisitas, setHorariosVisitas] = useState(false)
  // RF-066 · Los calendarios de fuera que cierran horas aquí. Si no se pueden leer, no se ofrecen.
  const [conectados, setConectados] = useState<Conectados>()
  const [conectando, setConectando] = useState(false)
  // El horario de visitas de cada mes ya leído.
  const [diasVisitas, setDiasVisitas] = useState<Record<string, CalendarioVisitas>>({})
  const [vueltaVisitas, setVueltaVisitas] = useState(0)

  useEffect(() => {
    if (!visitas) return
    let vigente = true
    calendarioVisitas(client, negocio, desde, hasta).then(
      (c) => vigente && setDiasVisitas((x) => ({ ...x, [mes]: c })),
      () => vigente && setFallo(clave),
    )
    return () => {
      vigente = false
    }
  }, [client, negocio, visitas, desde, hasta, mes, clave, vueltaVisitas])
  const visitasMes = diasVisitas[mes]
  // El panel conserva el último día leído mientras llega el mes nuevo.
  const [diaVisitas, setDiaVisitas] = useState<CalendarioVisitas['dias'][number]>()
  const infoDia = visitasMes?.dias.find((d) => d.dia === dia)
  if (infoDia && infoDia !== diaVisitas) setDiaVisitas(infoDia)

  useEffect(() => {
    let vigente = true
    leerAgenda(client, negocio, desde, hasta, servicio).then(
      (agenda) => {
        if (!vigente) return
        setLeidas((x) => ({ ...x, [clave]: agenda }))
        setFallo(undefined)
        // Se adelantan el mes anterior y el siguiente. Si fallan, se leen al llegar a ellos.
        for (const n of [-1, 1]) {
          const otro = sumarMeses(`${mes}-01`, n).slice(0, 7)
          const r = rangoDe(otro)
          leerAgenda(client, negocio, r.desde, r.hasta, servicio).then(
            (a) => vigente && setLeidas((x) => ({ ...x, [`${otro}|${servicio ?? ''}`]: a })),
            () => undefined,
          )
        }
      },
      () => vigente && setFallo(clave),
    )
    return () => {
      vigente = false
    }
  }, [client, negocio, desde, hasta, servicio, mes, clave, vuelta])

  useEffect(() => {
    let vigente = true
    leerConectados(client, negocio).then(
      (c) => vigente && Array.isArray(c?.calendarios) && setConectados(c),
      () => undefined,
    )
    return () => {
      vigente = false
    }
  }, [client, negocio, vuelta])

  // Al cambiar de mes, los días nuevos salen vacíos hasta que llegan; nunca con datos de otro mes.
  const agenda = leidas[clave] as Agenda | undefined
  // Lo último que se mostró completo: el panel de al lado lo conserva mientras llega lo nuevo.
  const [firme, setFirme] = useState<{ agenda: Agenda; dia: string }>()
  if (agenda && (firme?.agenda !== agenda || firme.dia !== dia)) setFirme({ agenda, dia })
  const general = agenda ?? firme?.agenda

  const ir = useCallback(
    (cambios: { vista?: Vista; dia?: string; servicio?: string | null; modo?: 'visitas' | null }) =>
      setParams(
        (p) => {
          const n = new URLSearchParams(p)
          for (const [k, v] of Object.entries(cambios)) {
            if (v) n.set(k, v)
            else n.delete(k)
          }
          return n
        },
        // Cambiar de vista se puede deshacer con "atrás"; moverse de día, no llena el historial.
        { replace: !cambios.vista && !('modo' in cambios) },
      ),
    [setParams],
  )

  const avisar = (tipo: Aviso['tipo'], titulo: string, texto?: string) =>
    setAviso((a) => ({ n: (a?.n ?? 0) + 1, tipo, titulo, texto }))
  const guardarDiaVisitas = async (d: string, horarios: Rango[] | null) => {
    setOcupado(true)
    try {
      const r = await guardarDia(client, negocio, d, horarios)
      setDiasVisitas((x) => {
        const c = x[mes]
        return c ? { ...x, [mes]: { ...c, dias: c.dias.map((y) => (y.dia === r.dia ? r : y)) } } : x
      })
      avisar(
        'success',
        horarios === null
          ? 'Volvió a tu horario de siempre'
          : horarios.length
            ? 'Horario de este día guardado'
            : 'Este día no recibes visitas',
        `${mayuscula(formatDateLong(d))}${r.horarios.length ? `, de ${textoRangos(r.horarios)}` : ''}.${
          general?.tareas.some((x) => x.visita && x.dia === d)
            ? ' Las visitas que ya estaban agendadas se quedan.'
            : ''
        }`,
      )
      return true
    } catch (e) {
      avisar('error', 'No se guardó', mensaje(e))
      return false
    } finally {
      setOcupado(false)
    }
  }
  const recargar = () => {
    // Los otros meses pudieron cambiar también: se olvidan y se vuelven a leer.
    setLeidas((x) => (x[clave] ? { [clave]: x[clave] } : {}))
    setVuelta((n) => n + 1)
  }

  const avisarBloqueo = (
    r: { hechas: number; conflictos: string[] },
    unico = 'Fecha bloqueada',
  ) => {
    const choque = r.conflictos.length
      ? `${textoConflictos(r.conflictos)}, así que quedó como estaba. Si no puedes atender una reserva, cancélala en Reservas.`
      : undefined
    if (r.hechas)
      avisar(
        choque ? 'warning' : 'success',
        r.hechas === 1 ? unico : `${r.hechas} fechas bloqueadas`,
        choque ?? 'Nadie podrá apartar en ORGANICE lo que bloqueaste.',
      )
    else if (choque) avisar('warning', 'No se bloqueó', choque)
    else avisar('success', 'Ya estaba bloqueado', 'No hizo falta cambiar nada.')
  }

  async function hacer(accion: () => Promise<void>) {
    setOcupado(true)
    try {
      await accion()
    } catch (e) {
      avisar('error', 'No se guardó', mensaje(e))
    }
    setOcupado(false)
    recargar()
  }

  const bloquearTurno = (turno: string) =>
    hacer(async () => {
      const r = await bloquearFechas(client, negocio, {
        fechas: [dia],
        turno,
        servicio,
        tipo: 'cerrado',
        motivo: '',
      })
      avisarBloqueo({ hechas: r.blocked.length, conflictos: r.conflicts }, 'Horario bloqueado')
    })

  // El día completo o, si ya tiene una reserva, solo los horarios que quedan libres.
  const bloquearDia = (turnos: (string | null)[]) =>
    hacer(async () => {
      let hechas = 0
      const conflictos = new Set<string>()
      for (const turno of turnos) {
        const r = await bloquearFechas(client, negocio, {
          fechas: [dia],
          turno,
          servicio,
          tipo: 'cerrado',
          motivo: '',
        })
        hechas += r.blocked.length
        r.conflicts.forEach((c) => conflictos.add(c))
      }
      avisarBloqueo(
        { hechas: Math.min(hechas, 1), conflictos: hechas ? [] : [...conflictos] },
        turnos[0] ? 'Bloqueaste lo que quedaba libre' : undefined,
      )
    })

  const quitar = (id: string, todas: boolean) =>
    hacer(async () => {
      await quitarBloqueo(client, id, todas)
      avisar('success', 'Bloqueo quitado', 'Ya se puede apartar, si no tiene otro bloqueo.')
    })

  const abrir = (fechas: string[], si: boolean) =>
    hacer(async () => {
      await abrirFechas(client, negocio, fechas, si)
      const una = fechas.length === 1
      avisar(
        'success',
        si
          ? una
            ? 'Fecha abierta'
            : `${fechas.length} fechas abiertas`
          : una
            ? 'Fecha cerrada'
            : 'Fechas cerradas',
        si
          ? una
            ? 'Los clientes ya la pueden apartar.'
            : 'Los clientes ya las pueden apartar.'
          : 'Si ya tenía una reserva, la conserva.',
      )
    })

  const cambiarMeses = (meses: number) =>
    hacer(async () => {
      const v = await cambiarAnticipacion(client, negocio, meses)
      avisar(
        'success',
        `Recibes reservas hasta ${meses} meses antes`,
        `Hoy te pueden apartar hasta el ${fechaLarga(v.hasta)}. Las reservas que ya tienes no cambian.`,
      )
    })

  // Se marca al instante en los meses ya leídos; si no se guarda, regresa como estaba.
  const marcar = async (t: Tarea, hecho: boolean) => {
    const poner = (h: boolean) =>
      setLeidas((x) =>
        Object.fromEntries(
          Object.entries(x).map(([k, a]) => [
            k,
            { ...a, tareas: a.tareas.map((y) => (y.id === t.id ? { ...y, hecho: h } : y)) },
          ]),
        ),
      )
    poner(hecho)
    try {
      await marcarTarea(client, t.id, hecho)
    } catch (e) {
      poner(!hecho)
      avisar('error', 'No se guardó', mensaje(e))
    }
  }
  const editarEvento = (e: EventoPropio) => setNota({ tipo: 'evento', evento: e, dia: e.dia })
  const tareas = {
    ocupado,
    onMarcar: (t: Tarea, hecho: boolean) => void marcar(t, hecho),
    onEditar: (t: Tarea) =>
      t.visita ? setVisita(t.visita) : setNota({ tipo: t.tipo, tarea: t, dia: t.dia }),
  }

  const pedirQuitar = (b: Bloqueo) => {
    if (!b.semanal && !b.anual && b.juntos === 1) return void quitar(b.id, false)
    setPorQuitar({ ...b, titulo: textoBloqueo(b), soloUno: !b.semanal })
  }
  const pedirQuitarCierre = (c: Cierre) =>
    setPorQuitar({
      id: c.id,
      titulo: `${textoBloqueo(c)} · ${textoCierre(c)}`,
      semanal: c.semana.length > 0,
      anual: false,
      juntos: c.fechas,
      soloUno: false,
    })

  const mover = (n: number) =>
    ir({
      dia:
        vista === 'mes'
          ? `${sumarMeses(`${mes}-01`, n).slice(0, 7)}-01`
          : sumarDias(dia, vista === 'semana' ? n * 7 : n),
    })
  const hoy = general?.hoy ?? todayIn({ timeZone: zona })
  const semana = semanaDe(dia)
  const periodo =
    vista === 'mes'
      ? mayuscula(formatMonthYear(`${mes}-01`))
      : vista === 'semana'
        ? textoSemana(semana)
        : mayuscula(formatDateLong(dia))
  // Hacia dónde se movió: lo nuevo entra desde ese lado.
  const tramo = vista === 'mes' ? mes : vista === 'semana' ? semana[0] : dia
  const [paso, setPaso] = useState({ vista, tramo, lado: 0 })
  if (paso.vista !== vista || paso.tramo !== tramo)
    setPaso({ vista, tramo, lado: paso.vista !== vista ? 0 : tramo > paso.tramo ? 1 : -1 })
  const unidad = { mes: 'Mes', semana: 'Semana', dia: 'Día' }[vista]

  const ahora = new Intl.DateTimeFormat('en-GB', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
  const sinServicios = agenda && agenda.servicios.length === 0

  const tareasDelDia = agenda &&
    (dia >= agenda.hoy || agenda.tareas.some((t) => t.dia === dia)) && (
      <section className={s.tarjeta}>
        <TareasDia
          agenda={agenda}
          dia={dia}
          onAgregar={() => setNota({ tipo: 'cita', dia })}
          {...tareas}
        />
      </section>
    )

  return (
    <>
      <header className={s.encabezado}>
        <div>
          {/* Va junto al título: no se mueve al cambiar entre reservas y visitas. */}
          <div className={s.titulo}>
            <h1>Calendario</h1>
            <div className={s.segmentos} role="group" aria-label="Qué ver en el calendario">
              <button
                type="button"
                aria-pressed={!visitas}
                onClick={() => visitas && ir({ modo: null })}
              >
                Reservas
              </button>
              <button
                type="button"
                aria-pressed={visitas}
                onClick={() => !visitas && ir({ modo: 'visitas', vista: undefined })}
              >
                Visitas
              </button>
            </div>
          </div>
          <p>
            {visitas
              ? 'Los días y horas en que recibes visitas al lugar. Toca un día para abrirlo, cambiarlo o cerrarlo.'
              : 'Tus reservas de ORGANICE salen solas. Agrega lo que vendas por tu cuenta y los días que no trabajas.'}
          </p>
        </div>
        <div className={s.acciones}>
          {visitas ? (
            <button type="button" className={s.oscuro} onClick={() => setHorariosVisitas(true)}>
              Horario de siempre
            </button>
          ) : (
            <>
              <div className={s.segmentos} role="group" aria-label="Vista del calendario">
                {VISTAS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={vista === v.id}
                    onClick={() => vista !== v.id && ir({ vista: v.id, dia })}
                  >
                    {v.texto}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className={s.contorno}
                disabled={!general || general.servicios.length === 0}
                onClick={() => setBloqueando('fechas')}
              >
                Bloquear fechas
              </button>
              <button
                type="button"
                className={s.oscuro}
                disabled={!general}
                onClick={() =>
                  setNota({ tipo: general?.servicios.length ? 'evento' : 'cita', dia })
                }
              >
                Agregar
              </button>
            </>
          )}
        </div>
      </header>

      <div className={s.barra}>
        <div className={s.periodo} data-vista={vista}>
          <button
            type="button"
            className={s.redondo}
            aria-label={`${unidad} anterior`}
            onClick={() => mover(-1)}
          >
            ‹
          </button>
          {vista === 'mes' ? (
            <SelectorMes
              mes={mes}
              hoy={hoy}
              texto={periodo}
              // En el mes actual queda elegido el día de hoy; en otro, el primero.
              onElegir={(m) => ir({ dia: m === hoy.slice(0, 7) ? hoy : `${m}-01` })}
            />
          ) : (
            <h2 key={periodo} aria-live="polite">
              {periodo}
            </h2>
          )}
          <button
            type="button"
            className={s.redondo}
            aria-label={`${unidad} siguiente`}
            onClick={() => mover(1)}
          >
            ›
          </button>
          <button type="button" className={s.claro} onClick={() => ir({ dia: hoy })}>
            Hoy
          </button>
        </div>
        {!visitas && general && general.servicios.length > 1 && (
          <label className={s.filtro}>
            <span>Servicio</span>
            <Select
              variante="compacto"
              value={servicio ?? ''}
              options={[
                { value: '', label: 'Todos' },
                ...general.servicios.map((x) => ({ value: x.id, label: x.nombre })),
              ]}
              onChange={(v) => ir({ servicio: v || null })}
            />
          </label>
        )}
      </div>

      {sinServicios && (
        <Alert type="info" title="Aún no tienes servicios publicados">
          Publica uno y aquí podrás llevar su agenda.{' '}
          <Link to="/proveedor/servicios">Ir a Servicios</Link>
        </Alert>
      )}

      {fallo === clave && !agenda ? (
        <div className={s.vacio}>
          <p>No pudimos cargar tu calendario.</p>
          <button
            type="button"
            className={s.contorno}
            onClick={() => {
              setFallo(undefined)
              recargar()
            }}
          >
            Intentar de nuevo
          </button>
        </div>
      ) : (
        <div
          className={s.columnas}
          data-vista={vista}
          style={{ '--lado': paso.lado } as CSSProperties}
        >
          {/* En mes y semana la tarjeta se queda quieta y solo cambia lo de adentro. */}
          <div key={vista === 'dia' ? `dia|${dia}` : vista} className={s.principal}>
            {visitas ? (
              <div className={s.tarjeta}>
                <LeyendaVisitas />
                <AltoSuave>
                  <VistaMesVisitas
                    agenda={agenda}
                    dias={visitasMes?.dias}
                    mes={mes}
                    desde={desde}
                    hasta={hasta}
                    hoy={hoy}
                    elegido={dia}
                    onElegir={(d) => ir({ dia: d })}
                  />
                </AltoSuave>
              </div>
            ) : vista === 'mes' ? (
              <div className={s.tarjeta}>
                <Leyenda
                  porHoras={!!firme?.agenda.porHoras}
                  sinAbrir={!!firme && porAbrir(firme.agenda, firme.dia.slice(0, 7)).length > 0}
                />
                <AltoSuave>
                  <VistaMes
                    agenda={agenda}
                    mes={mes}
                    desde={desde}
                    hasta={hasta}
                    elegido={dia}
                    onElegir={(d) => ir({ dia: d })}
                  />
                </AltoSuave>
              </div>
            ) : !agenda ? (
              <div className={s.espera} aria-busy="true" />
            ) : vista === 'semana' ? (
              <div className={s.tarjeta}>
                {agenda.porHoras ? (
                  <LeyendaHoras agenda={agenda} celular={celular} tareas />
                ) : (
                  <Leyenda sinAbrir={semana.some((d) => !estaAbierta(agenda.ventana, d))} />
                )}
                <div key={semana[0]} className={s.pasa}>
                  {agenda.porHoras ? (
                    <SemanaHoras
                      agenda={agenda}
                      dia={dia}
                      ahora={ahora}
                      celular={celular}
                      onElegir={(d) => ir({ vista: 'dia', dia: d })}
                    />
                  ) : (
                    <VistaSemana
                      agenda={agenda}
                      dia={dia}
                      celular={celular}
                      onElegir={(d) => ir({ vista: 'dia', dia: d })}
                    />
                  )}
                </div>
              </div>
            ) : (
              <>
                {agenda.porHoras ? (
                  <DiaHoras
                    agenda={agenda}
                    dia={dia}
                    ahora={ahora}
                    ocupado={ocupado}
                    onBloquear={() => void bloquearDia([null])}
                    onQuitar={pedirQuitar}
                    onAgregar={(inicio) => setNota({ tipo: 'evento', dia, inicio })}
                    onEditar={editarEvento}
                    onAbrir={(f, si) => void abrir(f, si)}
                    tareas={tareasDelDia}
                  />
                ) : (
                  <VistaDia
                    agenda={agenda}
                    dia={dia}
                    ocupado={ocupado}
                    onBloquear={(t) => void bloquearTurno(t)}
                    onQuitar={pedirQuitar}
                    onAgregar={(t) => setNota({ tipo: 'evento', dia, turno: t })}
                    onEditar={editarEvento}
                    onAbrir={(f, si) => void abrir(f, si)}
                    tareas={tareasDelDia}
                  />
                )}
              </>
            )}
          </div>
          {visitas && (
            <aside className={s.lado}>
              {diaVisitas && (
                <PanelVisitas
                  agenda={general}
                  info={diaVisitas}
                  hoy={hoy}
                  ocupado={ocupado || !visitasMes}
                  onGuardar={guardarDiaVisitas}
                  onVer={setVisita}
                />
              )}
              {general && <Proximas agenda={general} {...tareas} />}
            </aside>
          )}
          {!visitas && vista !== 'semana' && (
            <aside className={s.lado}>
              {vista === 'mes' && firme && (
                <PanelDia
                  agenda={firme.agenda}
                  dia={firme.dia}
                  ocupado={ocupado || !agenda}
                  onBloquear={(t) => void bloquearDia(t)}
                  onEditar={editarEvento}
                  onQuitar={pedirQuitar}
                  onAbrir={(f, si) => void abrir(f, si)}
                  onVer={() => ir({ vista: 'dia', dia })}
                  tareas={
                    <TareasDia
                      agenda={firme.agenda}
                      dia={firme.dia}
                      onAgregar={() => setNota({ tipo: 'cita', dia: firme.dia })}
                      {...tareas}
                    />
                  }
                />
              )}
              {general && <Proximas agenda={general} {...tareas} />}
              {vista === 'mes' && firme && (
                <Ocupacion
                  agenda={firme.agenda}
                  mes={firme.dia.slice(0, 7)}
                  onIr={(d) => ir({ dia: d })}
                />
              )}
              {general && (
                <Anticipada
                  ventana={general.ventana}
                  // Solo en la vista de mes se ofrece abrir el mes completo.
                  faltan={
                    vista === 'mes' && firme ? porAbrir(firme.agenda, firme.dia.slice(0, 7)) : []
                  }
                  mes={firme?.dia.slice(0, 7) ?? mes}
                  ocupado={ocupado || !agenda}
                  onIr={(d) => ir({ dia: d })}
                  onMeses={(n) => void cambiarMeses(n)}
                  onAbrir={(f, si) => void abrir(f, si)}
                />
              )}
              {conectados && general && general.servicios.length > 0 && (
                <TarjetaConectar conectados={conectados} onAbrir={() => setConectando(true)} />
              )}
              {general && (
                <Cierres
                  cierres={general.cierres}
                  anuales={general.anuales.filter((f) => f.activo)}
                  ocupado={ocupado}
                  onQuitar={pedirQuitarCierre}
                  onAnuales={() => setBloqueando('anio')}
                />
              )}
            </aside>
          )}
        </div>
      )}

      {nota && general && (
        <Agregar
          agenda={general}
          nota={nota}
          servicio={servicio}
          onCerrar={() => setNota(undefined)}
          onTarea={async (d) => {
            const t = await guardarTarea(client, negocio, d)
            const nombre = t.tipo === 'cita' ? 'Cita' : 'Pendiente'
            avisar(
              'success',
              `${nombre} ${d.id ? 'actualizad' : 'agregad'}${t.tipo === 'cita' ? 'a' : 'o'}`,
              `${mayuscula(formatDateLong(t.dia))}${t.inicio ? `, ${t.inicio}` : ''}. Esa fecha se puede seguir apartando.`,
            )
            recargar()
            if (t.dia !== dia) ir({ dia: t.dia })
          }}
          onEliminarTarea={async (t) => {
            await eliminarTarea(client, t.id)
            avisar('success', t.tipo === 'cita' ? 'Cita eliminada' : 'Pendiente eliminado')
            recargar()
          }}
          onEvento={async (d) => {
            const e = await guardarEvento(client, negocio, d)
            avisar(
              'success',
              d.id ? 'Evento actualizado' : 'Evento agregado',
              `${mayuscula(formatDateLong(e.dia))}, de ${e.inicio} a ${e.fin}.`,
            )
            recargar()
            // Si quedó en otra fecha, el calendario va a ella.
            if (e.dia !== dia) ir({ dia: e.dia })
          }}
          onEliminarEvento={async (id) => {
            await eliminarEvento(client, id)
            avisar('success', 'Evento eliminado', 'Ese espacio quedó libre en tu calendario.')
            recargar()
          }}
        />
      )}

      {bloqueando && general && (
        <BloquearFechas
          agenda={general}
          dia={dia}
          servicio={servicio}
          modo={bloqueando}
          onEvento={(d) => {
            setBloqueando(undefined)
            setNota({ tipo: 'evento', dia: d })
          }}
          onAnuales={async (f) => {
            const r = await guardarAnuales(client, negocio, f)
            avisar(
              r.conflicts.length ? 'warning' : 'success',
              r.guardadas
                ? 'Tus fechas de cada año quedaron guardadas'
                : 'Quitaste tus fechas de cada año',
              r.conflicts.length
                ? `${textoConflictos(r.conflicts)} y no se cancela sola. Si no puedes atender una reserva, cancélala en Reservas.`
                : r.guardadas
                  ? 'Nadie podrá apartar esos días.'
                  : undefined,
            )
            recargar()
          }}
          onCerrar={() => setBloqueando(undefined)}
          onFechas={async (d) => {
            const r = await bloquearFechas(client, negocio, d)
            avisarBloqueo({ hechas: r.blocked.length, conflictos: r.conflicts })
            recargar()
          }}
          onSemanal={async (d) => {
            const r = await cerrarCadaSemana(client, negocio, d)
            avisar(
              r.conflicts.length ? 'warning' : 'success',
              r.groupId ? 'Cierre semanal guardado' : 'Ese cierre ya existía',
              r.conflicts.length
                ? `${textoConflictos(r.conflicts)} y no se cancela sola. Si no puedes atender una reserva, cancélala en Reservas.`
                : undefined,
            )
            recargar()
          }}
        />
      )}

      {conectando && conectados && general && (
        <ConectarCalendario
          client={client}
          negocio={negocio}
          servicios={general.servicios}
          conectados={conectados}
          onCambio={async () => {
            setConectados(await leerConectados(client, negocio).catch(() => conectados))
            recargar()
          }}
          onCerrar={() => setConectando(false)}
        />
      )}

      {visita && (
        <Ventana
          titulo={`Visita de ${visita.cliente ?? 'un cliente'}`}
          onCerrar={() => setVisita(undefined)}
        >
          {(cerrar) => (
            <VisitaDelNegocio
              visita={visita}
              onCancelada={() => {
                cerrar()
                recargar()
                avisar('success', 'Visita cancelada', 'Le avisamos al cliente.')
              }}
            />
          )}
        </Ventana>
      )}
      {horariosVisitas && (
        <Ventana
          titulo="Horario de siempre"
          tocarAfuera={false}
          onCerrar={() => setHorariosVisitas(false)}
        >
          {(cerrar) => (
            <HorariosVisitas
              negocio={negocio}
              onGuardado={(a) => {
                cerrar()
                // Los meses ya leídos cambian con el horario nuevo.
                setDiasVisitas({})
                setVueltaVisitas((n) => n + 1)
                avisar(
                  'success',
                  'Horarios guardados',
                  a.horarios.length
                    ? 'Los clientes ya pueden agendar una visita desde tus servicios.'
                    : 'Ya no recibirás visitas nuevas. Las que ya están agendadas siguen en pie.',
                )
              }}
            />
          )}
        </Ventana>
      )}
      {porQuitar && (
        <Ventana titulo="¿Quitar este bloqueo?" onCerrar={() => setPorQuitar(undefined)}>
          {(cerrar) => {
            const quitarY = (todas: boolean) => {
              void quitar(porQuitar.id, todas)
              cerrar()
            }
            return (
              <div className={s.formulario}>
                <p>
                  <strong>{porQuitar.titulo}</strong>
                </p>
                <p className={s.atenuado}>
                  {porQuitar.semanal
                    ? 'Se repite cada semana. Al quitarlo, esos días se podrán apartar otra vez.'
                    : porQuitar.anual
                      ? 'Está en tus fechas de cada año. Puedes abrir solo este año o quitarla de tu lista.'
                      : porQuitar.juntos > 1
                        ? `Son ${porQuitar.juntos} fechas que bloqueaste juntas. Al quitarlas, se podrán apartar otra vez.`
                        : 'Al quitarlo, esa fecha se podrá apartar otra vez.'}
                </p>
                {porQuitar.soloUno && (
                  <button type="button" className={s.oscuro} onClick={() => quitarY(false)}>
                    Solo el {fechaCorta(dia)}
                    {porQuitar.anual && ` ${dia.slice(0, 4)}`}
                  </button>
                )}
                <button
                  type="button"
                  className={porQuitar.soloUno ? s.contorno : s.oscuro}
                  onClick={() => quitarY(true)}
                >
                  {porQuitar.semanal
                    ? 'Quitar cierre semanal'
                    : porQuitar.anual
                      ? 'Quitarla de todos los años'
                      : porQuitar.juntos > 1
                        ? `Las ${porQuitar.juntos} fechas`
                        : 'Quitar bloqueo'}
                </button>
                <button type="button" className={s.claro} onClick={cerrar}>
                  Dejarlo como está
                </button>
              </div>
            )
          }}
        </Ventana>
      )}

      {aviso &&
        createPortal(
          <div className={s.aviso}>
            <Alert
              key={aviso.n}
              type={aviso.tipo}
              title={aviso.titulo}
              duracion={aviso.tipo === 'success' ? 5000 : undefined}
              onCerrar={() => setAviso(undefined)}
            >
              {aviso.texto}
            </Alert>
          </div>,
          document.body,
        )}
    </>
  )
}

// ------------------------------------------------------------ Columna derecha
function PanelDia({
  agenda,
  dia,
  ocupado,
  onBloquear,
  onQuitar,
  onAbrir,
  onEditar,
  onVer,
  tareas,
}: {
  agenda: Agenda
  dia: string
  ocupado: boolean
  onBloquear: (turnos: (string | null)[]) => void
  onQuitar: (b: Bloqueo) => void
  onAbrir: (fechas: string[], abrir: boolean) => void
  onEditar: (e: EventoPropio) => void
  onVer: () => void
  /** Citas y pendientes de ese día. */
  tareas: ReactNode
}) {
  const info = agenda.dias.find((d) => d.dia === dia)
  if (!info) return null
  const r = resumenDia(agenda, info)
  const libres = bloqueables(info)
  const completo = r.reservas.length === 0
  const vacio = completo && r.eventos.length === 0
  return (
    <section className={s.tarjeta} aria-labelledby="dia-elegido">
      <AltoSuave>
        <div key={dia} className={s.contenido}>
          <div className={s.filaTitulo}>
            <h3 id="dia-elegido">{mayuscula(formatDateLong(dia))}</h3>
            <Etiqueta estado={r.estado} />
          </div>
          {r.reservas.map((x) => (
            <div key={x.id} className={s.reserva}>
              <strong>
                {tipoEvento(x.tipoEvento)} · {x.cliente}
              </strong>
              <dl>
                {x.turno && (
                  <div>
                    <dt>Horario</dt>
                    <dd>{x.turno}</dd>
                  </div>
                )}
                {x.dias > 1 && (
                  <div>
                    <dt>Días</dt>
                    <dd>
                      {formatDays(x.dia, x.dias)} ({x.dias} días)
                    </dd>
                  </div>
                )}
                <div>
                  <dt>Horas</dt>
                  <dd>
                    {x.inicio} a {x.fin}
                  </dd>
                </div>
                <div>
                  <dt>Invitados</dt>
                  <dd>{x.invitados}</dd>
                </div>
                <div>
                  <dt>Pagado</dt>
                  <dd>{sinPago(x) ? 'Nada todavía' : dinero(x.pagado)}</dd>
                </div>
              </dl>
              <Link className={s.oscuro} to={`/proveedor/reservas/${x.id}`}>
                Ver reserva
              </Link>
            </div>
          ))}
          {r.eventos.map((e) => (
            <FichaEvento key={e.id} agenda={agenda} e={e} ocupado={ocupado} onEditar={onEditar} />
          ))}
          {r.bloqueos.map((b) => (
            <FilaBloqueo key={b.id} agenda={agenda} b={b} ocupado={ocupado} onQuitar={onQuitar} />
          ))}
          {r.externos.map((e) => (
            <FilaExterno key={e.id} e={e} />
          ))}
          {r.pasado && vacio && !r.bloqueos.length && (
            <p className={s.atenuado}>Este día ya pasó.</p>
          )}
          <Apertura agenda={agenda} dia={dia} ocupado={ocupado} onAbrir={onAbrir} />
          {/* Más allá del límite no se bloquea: se deja sin abrir. */}
          {libres.length > 0 && dia <= agenda.ventana.hasta && (!agenda.porHoras || completo) && (
            <button
              type="button"
              className={s.contorno}
              disabled={ocupado}
              onClick={() => onBloquear(completo ? [null] : libres.map((t) => t.turno))}
            >
              {vacio && !r.parcial ? 'Bloquear esta fecha' : 'Bloquear lo que queda libre'}
            </button>
          )}
          <button type="button" className={s.claro} onClick={onVer}>
            {agenda.porHoras ? 'Ver por horas' : 'Ver por horario'}
          </button>
          {tareas}
        </div>
      </AltoSuave>
    </section>
  )
}

function Ocupacion({
  agenda,
  mes,
  onIr,
}: {
  agenda: Agenda
  mes: string
  onIr: (dia: string) => void
}) {
  const o = ocupacion(agenda, mes)
  const proximas = [
    ...agenda.reservas.map((r) => ({
      id: r.id,
      dia: r.dia,
      inicio: r.inicio,
      texto: `${tipoEvento(r.tipoEvento)} · ${r.cliente}`,
      propio: false,
    })),
    ...agenda.eventos.map((e) => ({
      id: e.id,
      dia: e.dia,
      inicio: e.inicio,
      texto: `${e.titulo} · ${e.cliente}`,
      propio: true,
    })),
  ]
    .filter((x) => x.dia >= agenda.hoy)
    .sort((a, b) => `${a.dia}${a.inicio}`.localeCompare(`${b.dia}${b.inicio}`))
    .slice(0, 4)
  const partes = [
    o.conEspacio > 0 && `${o.conEspacio} con eventos y horas libres`,
    o.reservados > 0 && `${o.reservados} ${agenda.porHoras ? 'llenas' : 'con reserva'}`,
    o.pendientes > 0 && `${o.pendientes} sin pago`,
    o.propios > 0 && `${o.propios} con evento tuyo`,
    o.bloqueados > 0 && `${o.bloqueados} ${o.bloqueados === 1 ? 'bloqueada' : 'bloqueadas'}`,
    o.sinAbrir > 0 && `${o.sinAbrir} sin abrir`,
  ].filter(Boolean)
  return (
    <section className={s.tarjeta}>
      <AltoSuave>
        <div className={s.contenido}>
          <div className={s.filaTitulo}>
            <h3>Ocupación del mes</h3>
            <small key={mes}>
              {o.ocupados} de {o.dias} días
            </small>
          </div>
          <div className={s.avance} aria-hidden="true">
            <span style={{ transform: `scaleX(${o.dias ? o.ocupados / o.dias : 0})` }} />
          </div>
          <p key={mes} className={s.atenuado}>
            {partes.length ? partes.join(' · ') : 'Todo el mes está libre.'}
          </p>
          {proximas.length > 0 && (
            <ul key={`p${mes}`} className={s.proximas}>
              {proximas.map((x) => {
                const contenido = (
                  <>
                    <strong>
                      {DIAS_CORTOS[diaSemana(x.dia)]} {fechaCorta(x.dia)}
                    </strong>
                    <span>{x.texto}</span>
                  </>
                )
                return (
                  <li key={x.id}>
                    {x.propio ? (
                      <button type="button" onClick={() => onIr(x.dia)}>
                        {contenido}
                      </button>
                    ) : (
                      <Link to={`/proveedor/reservas/${x.id}`}>{contenido}</Link>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </AltoSuave>
    </section>
  )
}

function Anticipada({
  ventana,
  faltan,
  mes,
  ocupado,
  onIr,
  onMeses,
  onAbrir,
}: {
  ventana: Anticipacion
  faltan: string[]
  mes: string
  ocupado: boolean
  onIr: (dia: string) => void
  onMeses: (meses: number) => void
  onAbrir: (fechas: string[], abrir: boolean) => void
}) {
  const { meses, hasta, abiertas } = ventana
  // Primero las que más gente espera.
  const esperan = [...ventana.esperan].sort((a, b) => b.personas - a.personas).slice(0, 5)
  return (
    <section className={s.tarjeta}>
      <h3>Hasta cuándo recibes reservas</h3>
      <label className={s.campo}>
        <span>Te pueden apartar</span>
        <Select
          value={meses}
          disabled={ocupado}
          options={MESES_ANTICIPACION.map((n) => ({ value: n, label: `Hasta ${n} meses antes` }))}
          onChange={onMeses}
        />
      </label>
      <p key={hasta} className={`${s.atenuado} ${s.entra}`}>
        Hoy, hasta el {fechaLarga(hasta)}. Avanza solo cada día.
        {meses < 12 &&
          ` No sales en la búsqueda de quien planea una fiesta con más de ${meses} meses; las bodas y los XV años suelen apartarse con un año.`}
      </p>
      {esperan.length > 0 && (
        <div className={s.esperan}>
          <strong>Te piden estas fechas</strong>
          <ul>
            {esperan.map((x) => (
              <li key={x.dia}>
                <button type="button" onClick={() => onIr(x.dia)}>
                  <span>
                    {fechaCorta(x.dia)} {x.dia.slice(0, 4)}
                  </span>
                  <small>
                    {x.personas} {x.personas === 1 ? 'espera' : 'esperan'}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {faltan.length > 0 && (
        <button
          type="button"
          className={s.contorno}
          disabled={ocupado}
          onClick={() => onAbrir(faltan, true)}
        >
          {faltan.length === 1
            ? `Abrir el ${fechaCorta(faltan[0])}`
            : `Abrir ${faltan.length} fechas de ${formatMonthYear(`${mes}-01`)}`}
        </button>
      )}
      {abiertas.length > 0 && (
        <div className={s.filaReserva}>
          <div>
            <strong>
              {abiertas.length === 1
                ? `Abriste el ${fechaCorta(abiertas[0])} ${abiertas[0].slice(0, 4)}`
                : `Abriste ${abiertas.length} fechas más`}
            </strong>
            <small>Más allá de tu límite.</small>
          </div>
          <button
            type="button"
            className={s.claro}
            disabled={ocupado}
            onClick={() => onAbrir(abiertas, false)}
          >
            {abiertas.length === 1 ? 'Cerrarla' : 'Cerrarlas'}
          </button>
        </div>
      )}
    </section>
  )
}

function Cierres({
  cierres,
  anuales,
  ocupado,
  onQuitar,
  onAnuales,
}: {
  cierres: Cierre[]
  /** Festivos y días propios que cierra cada año. */
  anuales: FechaAnual[]
  ocupado: boolean
  onQuitar: (c: Cierre) => void
  onAnuales: () => void
}) {
  return (
    <section className={s.tarjeta}>
      <h3>Fechas bloqueadas</h3>
      {cierres.length === 0 ? (
        <p className={s.atenuado}>
          No tienes ninguna. Usa “Bloquear fechas” para tus vacaciones o tus días de descanso.
        </p>
      ) : (
        <ul className={s.cierres}>
          {cierres.map((c) => (
            <li key={c.id}>
              <div>
                <strong>{textoCierre(c)}</strong>
                <small>{[textoBloqueo(c), c.turno, c.servicio].filter(Boolean).join(' · ')}</small>
              </div>
              <button
                type="button"
                className={s.redondo}
                disabled={ocupado}
                aria-label={`Quitar: ${textoCierre(c)}`}
                onClick={() => onQuitar(c)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={s.filaReserva}>
        <div>
          <strong>Cada año</strong>
          <small>
            {anuales.length === 0
              ? 'Navidad, Semana Santa, tu aniversario… elige los días que no trabajas.'
              : anuales.length > 4
                ? `${anuales
                    .slice(0, 3)
                    .map((f) => f.nombre)
                    .join(', ')} y ${anuales.length - 3} más`
                : juntar(anuales.map((f) => f.nombre))}
          </small>
        </div>
        <button type="button" className={s.contorno} disabled={ocupado} onClick={onAnuales}>
          {anuales.length ? 'Editar' : 'Elegir días'}
        </button>
      </div>
    </section>
  )
}
