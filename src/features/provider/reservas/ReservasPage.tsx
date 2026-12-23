import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import { leerReservasProveedor, type ReservaProveedor } from './api'
import { Chevron, Estado, Fecha } from './comun'
import { Hoja } from './Hoja'
import {
  dinero,
  estadoProveedor,
  grupoDe,
  lineaAccion,
  TITULOS,
  type Grupo,
  tipoEvento,
} from './reservas'
import { useEsCelular } from './useEsCelular'
import s from './ReservasProveedor.module.css'

// Bloque B3 · Reservas del negocio (RF-069). Escritorio: pestañas, buscador y filas con monto.
// Celular (diseño propio): control segmentado, "Por atender" arriba y filtros en una hoja.

type Pestana = 'proximas' | 'pasadas' | 'canceladas'

export function ReservasPage() {
  return <MarcoProveedor seccion="reservas">{() => <Reservas />}</MarcoProveedor>
}

function Reservas() {
  const { client } = useAuth()
  const celular = useEsCelular()
  const [lista, setLista] = useState<ReservaProveedor[] | null>()
  const [ahora] = useState(() => Date.now())

  useEffect(() => {
    let vigente = true
    leerReservasProveedor(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setLista(null),
    )
    return () => {
      vigente = false
    }
  }, [client])

  if (lista === undefined) return <div className={s.cargando} aria-busy="true" />
  if (lista === null)
    return <p className={s.vacio}>No pudimos cargar tus reservas. Intenta de nuevo.</p>
  return celular ? (
    <ListaCelular lista={lista} ahora={ahora} />
  ) : (
    <ListaEscritorio lista={lista} ahora={ahora} />
  )
}

function enPestana(r: ReservaProveedor, p: Pestana, ahora: number) {
  const g = grupoDe(r, ahora)
  if (p === 'canceladas') return g === 'canceladas'
  if (p === 'pasadas') return g === 'pasadas' || (g === 'por_atender' && r.por_calificar)
  return g === 'proximas' || (g === 'por_atender' && !r.por_calificar)
}

// ------------------------------------------------------------ Escritorio
function ListaEscritorio({ lista, ahora }: { lista: ReservaProveedor[]; ahora: number }) {
  const [pestana, setPestana] = useState<'todas' | Grupo>('todas')
  const [buscar, setBuscar] = useState('')
  const filtradas = useMemo(() => {
    const q = buscar.trim().toLowerCase()
    return lista
      .filter((r) => pestana === 'todas' || grupoDe(r, ahora) === pestana)
      .filter((r) => !q || `${r.cliente} ${r.folio} ${r.servicio}`.toLowerCase().includes(q))
  }, [lista, pestana, buscar, ahora])
  const cuenta = (g: Grupo) => lista.filter((r) => grupoDe(r, ahora) === g).length

  return (
    <>
      <header className={s.encabezado}>
        <div>
          <h1>Reservas</h1>
          <p className={s.atenuado}>
            Todas las reservas de tus servicios. Se confirman solas cuando la fecha está libre.
          </p>
        </div>
      </header>
      <div className={s.aviso}>
        <div>
          <strong>Tienes 24 horas para cancelar sin multa</strong>
          <p>
            Cuentan desde que se confirma la reserva: cuando llega el pago o, si dejas apartar sin
            pagar, cuando el cliente aparta. Después, cancelar tiene multa y baja tu lugar en la
            búsqueda.
          </p>
        </div>
      </div>
      <div className={s.barra}>
        <div className={s.pestanas} role="group" aria-label="Filtrar por estado">
          <button
            type="button"
            aria-pressed={pestana === 'todas'}
            onClick={() => setPestana('todas')}
          >
            Todas<small>{lista.length}</small>
          </button>
          {(['por_atender', 'proximas', 'pasadas', 'canceladas'] as Grupo[]).map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={pestana === g}
              onClick={() => setPestana(g)}
            >
              {TITULOS[g]}
              <small>{cuenta(g)}</small>
            </button>
          ))}
        </div>
        <label className={s.buscador}>
          <input
            type="search"
            placeholder="Buscar por cliente, folio o servicio"
            aria-label="Buscar reservas"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
          />
        </label>
      </div>
      {filtradas.length === 0 ? (
        <p className={s.vacio}>No hay reservas aquí.</p>
      ) : (
        <div className={s.lista}>
          {filtradas.map((r) => {
            const e = estadoProveedor(r)
            return (
              <Link
                key={r.id}
                to={`/proveedor/reservas/${r.id}`}
                className={s.fila}
                data-atencion={grupoDe(r, ahora) === 'por_atender'}
              >
                <Fecha dia={r.dia} />
                <span className={s.nombre}>
                  <strong>{r.cliente}</strong>
                  <span>
                    {tipoEvento(r.tipo_evento)} · {r.folio}
                  </span>
                </span>
                <span className={s.nombre}>
                  <strong style={{ fontWeight: 500 }}>
                    {r.turno ? `${r.turno} · ` : ''}
                    {r.servicio}
                  </strong>
                  <span>
                    {r.dias > 1 ? `${r.dias} días · ` : ''}
                    {r.invitados} invitados
                  </span>
                </span>
                <span className={s.monto}>
                  <small>Total</small>
                  <strong>{dinero(r.total)}</strong>
                </span>
                <span className={s.nombre}>
                  <Estado {...e} />
                  <span>{lineaAccion(r, ahora)}</span>
                </span>
                <span className={s.chev}>
                  <Chevron />
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </>
  )
}

// ------------------------------------------------------------ Celular
const FILTROS_ESTADO = ['Sin pago', 'Anticipo pagado', 'Pagada', 'Completada'] as const

function ListaCelular({ lista, ahora }: { lista: ReservaProveedor[]; ahora: number }) {
  const [pestana, setPestana] = useState<Pestana>('proximas')
  const [hoja, setHoja] = useState(false)
  const [servicio, setServicio] = useState<string | null>(null)
  const [estado, setEstado] = useState<string | null>(null)
  const servicios = [...new Set(lista.map((r) => r.servicio))]
  const visibles = lista
    .filter((r) => enPestana(r, pestana, ahora))
    .filter((r) => !servicio || r.servicio === servicio)
    .filter((r) => !estado || estadoProveedor(r).texto === estado)
  const atender = visibles.filter((r) => grupoDe(r, ahora) === 'por_atender')
  const resto = visibles.filter((r) => grupoDe(r, ahora) !== 'por_atender')
  const filtros = (servicio ? 1 : 0) + (estado ? 1 : 0)

  return (
    <div className={s.celular}>
      <div className={s.cabeceraCel}>
        <h1>Reservas</h1>
        <button
          type="button"
          className={s.botonRedondo}
          onClick={() => setHoja(true)}
          aria-label={filtros ? `Filtros (${filtros})` : 'Filtros'}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
            <path
              d="M3 5h12M5.5 9h7M8 13h2"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </div>
      <div className={s.segmentado} role="group" aria-label="Ver reservas">
        {(['proximas', 'pasadas', 'canceladas'] as Pestana[]).map((p) => (
          <button key={p} type="button" aria-pressed={pestana === p} onClick={() => setPestana(p)}>
            {p === 'proximas' ? 'Próximas' : p === 'pasadas' ? 'Pasadas' : 'Canceladas'}
          </button>
        ))}
      </div>
      {visibles.length === 0 && <p className={s.vacio}>No hay reservas aquí.</p>}
      {atender.length > 0 && (
        <>
          <span className={s.etiqueta}>Por atender · {atender.length}</span>
          <Grupo filas={atender} ahora={ahora} />
        </>
      )}
      {resto.length > 0 && (
        <>
          <span className={s.etiqueta}>
            {pestana === 'proximas' ? 'Próximas' : pestana === 'pasadas' ? 'Pasadas' : 'Canceladas'}
          </span>
          <Grupo filas={resto} ahora={ahora} />
        </>
      )}
      <Hoja abierta={hoja} titulo="Filtros" onCerrar={() => setHoja(false)}>
        <span className={s.etiqueta}>Servicio</span>
        <div className={s.chips}>
          <button type="button" aria-pressed={!servicio} onClick={() => setServicio(null)}>
            Todos
          </button>
          {servicios.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={servicio === x}
              onClick={() => setServicio(x)}
            >
              {x}
            </button>
          ))}
        </div>
        <span className={s.etiqueta}>Estado</span>
        <div className={s.chips}>
          {FILTROS_ESTADO.map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={estado === x}
              onClick={() => setEstado(estado === x ? null : x)}
            >
              {x}
            </button>
          ))}
        </div>
        <button type="button" className={s.botonOscuro} onClick={() => setHoja(false)}>
          Ver {visibles.length} {visibles.length === 1 ? 'reserva' : 'reservas'}
        </button>
        {filtros > 0 && (
          <button
            type="button"
            className={s.enlace}
            onClick={() => {
              setServicio(null)
              setEstado(null)
            }}
          >
            Limpiar filtros
          </button>
        )}
      </Hoja>
    </div>
  )
}

function Grupo({ filas, ahora }: { filas: ReservaProveedor[]; ahora: number }) {
  return (
    <div className={s.grupo}>
      {filas.map((r) => {
        return (
          <Link key={r.id} to={`/proveedor/reservas/${r.id}`} className={s.filaCel}>
            <Fecha dia={r.dia} />
            <span className={s.nombre}>
              <strong>
                {r.cliente} · {tipoEvento(r.tipo_evento)}
              </strong>
              <span>{lineaAccion(r, ahora)}</span>
            </span>
            <Chevron />
          </Link>
        )
      })}
    </div>
  )
}
