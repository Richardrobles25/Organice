import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import {
  leerNegocios,
  leerPermisosPorRevisar,
  leerSolicitudes,
  type NegocioAdmin,
  type PermisoAdmin,
  type Solicitud,
} from '../business/api'
import {
  agruparFotos,
  dondeRevisar,
  leerFotosPorRevisar,
  repartirFotos,
  type FotoPorRevisar,
} from '../fotos/api'
import b from '../business/Admin.module.css'
import {
  ACCIONES,
  leerBitacora,
  leerEquipo,
  nombreRoles,
  puede,
  type Miembro,
  type Registro,
} from './api'
import { esDueno, PENDIENTES } from './modulos'
import { usePermisosEquipo } from './usePanel'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
import s from './Equipo.module.css'

// Pieza 1.11 · Donde abre cada rol (Figma · "EQUIPO INTERNO"): la Bandeja de Soporte con todo lo que
// espera revisión, el Resumen de Finanzas y el Inicio del dueño con pendientes, equipo y bitácora.

export function InicioPanelPage() {
  return (
    <MarcoAdmin seccion="inicio">
      <Inicio />
    </MarcoAdmin>
  )
}

function Inicio() {
  const permisos = usePermisosEquipo()
  if (esDueno(permisos)) return <InicioDueno />
  if (puede(permisos, 'aprobar_negocios')) return <Bandeja />
  return <ResumenFinanzas />
}

function Kpi({
  etiqueta,
  valor,
  nota,
  href,
}: {
  etiqueta: string
  valor: string | number
  nota?: string
  /** A dónde se revisa. */
  href?: string
}) {
  const contenido = (
    <>
      <span>{etiqueta}</span>
      <strong>{valor}</strong>
      {nota && <small>{nota}</small>}
    </>
  )
  return href ? (
    <Link to={href} className={s.kpi}>
      {contenido}
    </Link>
  ) : (
    <div className={s.kpi}>{contenido}</div>
  )
}

type Pendiente = {
  id: string
  tipo: 'Negocio' | 'Permiso' | 'Fotos'
  asunto: string
  quien: string
  recibido: string
  estado: string
  href: string
}

function usePendientes() {
  const { client } = useAuth()
  const [datos, setDatos] = useState<{
    sol: Solicitud[]
    per: PermisoAdmin[]
    fotos: FotoPorRevisar[]
  }>()
  useEffect(() => {
    let vigente = true
    Promise.all([
      leerSolicitudes(client),
      leerPermisosPorRevisar(client),
      leerFotosPorRevisar(client).catch(() => []),
    ]).then(
      ([sol, per, fotos]) => vigente && setDatos({ sol, per, fotos }),
      () => vigente && setDatos({ sol: [], per: [], fotos: [] }),
    )
    return () => {
      vigente = false
    }
  }, [client])
  const lista: Pendiente[] | undefined =
    datos &&
    [
      ...datos.sol.map((x) => ({
        id: 's' + x.id,
        tipo: 'Negocio' as const,
        asunto: (x.status === 'pendiente' ? 'Solicitud de alta · ' : 'Correcciones · ') + x.nombre,
        quien: x.dueno || x.correo,
        recibido: x.enviado,
        estado: x.status === 'pendiente' ? 'Por revisar' : 'Esperando correcciones',
        href: `/admin/solicitudes?negocio=${x.id}`,
      })),
      ...datos.per.map((x) => ({
        id: 'p' + x.id,
        tipo: 'Permiso' as const,
        asunto: `${x.requisito} · ${x.nombreNegocio ?? ''}`,
        quien: x.servicios ?? x.nombreNegocio ?? '',
        recibido: x.subido,
        estado: 'Por revisar',
        href: '/admin/permisos',
      })),
      ...agruparFotos(datos.fotos).flatMap((g) =>
        g.lugares.map((l) => ({
          id: 'f' + l.clave,
          tipo: 'Fotos' as const,
          asunto: `${l.fotos.length} ${l.fotos.length === 1 ? 'foto' : 'fotos'} · ${l.nombre}`,
          quien: g.nombre,
          recibido: l.fotos[0].subida,
          estado: 'Por revisar',
          href: dondeRevisar(l),
        })),
      ),
    ].sort((a, c) => a.recibido.localeCompare(c.recibido))
  return { lista, datos }
}

function Bandeja() {
  const { lista, datos } = usePendientes()
  const [filtro, setFiltro] = useState<'todo' | Pendiente['tipo']>('todo')
  const filtrados = (lista ?? []).filter((x) => filtro === 'todo' || x.tipo === filtro)
  const paginas = usePaginas(filtrados, 10)
  const solicitudes = datos?.sol.filter((x) => x.status === 'pendiente') ?? []
  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Bandeja</h1>
          <p className={b.atenuado}>Lo que te toca revisar, el más antiguo primero.</p>
        </div>
      </header>
      <div className={s.kpis}>
        <Kpi
          etiqueta="Solicitudes de negocio"
          valor={solicitudes.length}
          nota={
            solicitudes[0]
              ? `La más antigua: ${formatDate(solicitudes[0].enviado)}`
              : 'Ninguna esperando'
          }
        />
        <Kpi
          etiqueta="Permisos por revisar"
          valor={datos ? datos.per.length + repartirFotos(datos.fotos).serviciosNuevos : '·'}
          href="/admin/permisos"
        />
        <Kpi
          etiqueta="Fotos por revisar"
          valor={datos ? repartirFotos(datos.fotos).sueltas : '·'}
          href="/admin/fotos"
        />
        <Kpi
          etiqueta="Esperando correcciones"
          valor={datos ? datos.sol.length - solicitudes.length : '·'}
          nota="Las corrige el proveedor"
        />
      </div>
      <Paginacion paginas={paginas} nombre="pendientes">
        <div className={s.chips} role="group" aria-label="Filtrar">
          {(
            [
              ['todo', `Todo · ${lista?.length ?? 0}`],
              ['Negocio', 'Negocios'],
              ['Permiso', 'Permisos'],
              ['Fotos', 'Fotos'],
            ] as const
          ).map(([k, t]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {t}
            </button>
          ))}
        </div>
      </Paginacion>
      {!lista ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtrados.length === 0 ? (
        <p className={b.vacio}>No hay nada esperando revisión. Buen trabajo.</p>
      ) : (
        <div className={s.tabla} role="table" aria-label="Bandeja">
          <div className={s.filaCab} role="row">
            <span role="columnheader">Tipo</span>
            <span role="columnheader">Asunto</span>
            <span role="columnheader">Quién</span>
            <span role="columnheader">Recibido</span>
            <span role="columnheader">Estado</span>
            <span />
          </div>
          {paginas.visibles.map((x) => (
            <div key={x.id} className={s.filaBandeja} role="row">
              <span role="cell">{x.tipo}</span>
              <strong role="cell">{x.asunto}</strong>
              <span role="cell" className={s.secundario}>
                {x.quien}
              </span>
              <span role="cell" className={s.secundario}>
                {formatDate(x.recibido)}
              </span>
              <span role="cell">
                <span
                  className={b.estado}
                  data-estado={x.estado === 'Por revisar' ? 'pendiente' : 'falta_info'}
                >
                  {x.estado}
                </span>
              </span>
              <Link role="cell" to={x.href} className={b.cambiar}>
                Abrir
              </Link>
            </div>
          ))}
        </div>
      )}
    </>
  )
}

function ResumenFinanzas() {
  const { client } = useAuth()
  const [negocios, setNegocios] = useState<NegocioAdmin[]>()
  useEffect(() => {
    leerNegocios(client).then(setNegocios, () => setNegocios([]))
  }, [client])
  const fundadores = (negocios ?? []).filter((n) => n.comisionPropia)
  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Resumen</h1>
          <p className={b.atenuado}>
            Comisiones de los negocios. Los cobros llegan con la pasarela.
          </p>
        </div>
      </header>
      <div className={s.kpis}>
        <Kpi
          etiqueta="Negocios publicados"
          valor={(negocios ?? []).filter((n) => n.status === 'aprobado').length}
        />
        <Kpi
          etiqueta="Con comisión de fundador"
          valor={fundadores.length}
          nota="La fija un dueño"
        />
        <Kpi etiqueta="Comisión general" valor="7 %" nota="No hay plan Premium por ahora" />
      </div>
      <p className={s.avisoPanel}>
        Movimientos, reembolsos, pagos a proveedores y problemas de cobro aparecen aquí cuando se
        conecte la pasarela de pagos (bloque A3). El diseño ya está en Figma.
      </p>
      {fundadores.length > 0 && (
        <section className={s.bloque}>
          <h2>Fundadores</h2>
          <ul className={b.lista}>
            {fundadores.map((n) => (
              <li key={n.id} className={s.fila}>
                <div className={b.datos}>
                  <strong>{n.nombre}</strong>
                  <span>{n.dueno || n.correo}</span>
                </div>
                <span className={b.estado}>{Math.round((n.comision ?? 0) * 1000) / 10} %</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function InicioDueno() {
  const { client } = useAuth()
  const { datos } = usePendientes()
  const [equipo, setEquipo] = useState<Miembro[]>()
  const [cambios, setCambios] = useState<Registro[]>()
  useEffect(() => {
    leerEquipo(client).then(setEquipo, () => setEquipo([]))
    leerBitacora(client).then(
      (r) => setCambios(r.slice(0, 5)),
      () => setCambios([]),
    )
  }, [client])
  const sinDosPasos = (equipo ?? []).filter((x) => !x.dosPasos && x.estado === 'activo')
  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Inicio</h1>
          <p className={b.atenuado}>
            Lo que espera el equipo, quién necesita algo y los últimos cambios.
          </p>
        </div>
      </header>
      <div className={s.kpis}>
        <Kpi
          etiqueta="Solicitudes por revisar"
          valor={datos?.sol.filter((x) => x.status === 'pendiente').length ?? '·'}
          nota="Abrir solicitudes"
          href="/admin/solicitudes"
        />
        <Kpi
          etiqueta="Permisos por revisar"
          valor={datos ? datos.per.length + repartirFotos(datos.fotos).serviciosNuevos : '·'}
          nota="Abrir permisos"
          href="/admin/permisos"
        />
        <Kpi
          etiqueta="Fotos por revisar"
          valor={datos ? repartirFotos(datos.fotos).sueltas : '·'}
          nota="Abrir fotos"
          href="/admin/fotos"
        />
        <Kpi
          etiqueta="Equipo activo"
          valor={(equipo ?? []).filter((x) => x.estado === 'activo').length}
        />
        <Kpi
          etiqueta="Sin dos pasos"
          valor={sinDosPasos.length}
          nota={sinDosPasos.length ? 'No pueden entrar al panel' : 'Todos protegidos'}
        />
      </div>
      <div className={s.dosColumnas}>
        <section className={s.tarjetaPanel}>
          <div className={s.tarjetaCab}>
            <h2>Equipo</h2>
            <Link to="/admin/equipo" className={b.cambiar}>
              Ver todo
            </Link>
          </div>
          {(equipo ?? []).map((x) => (
            <Link key={x.id} to={`/admin/equipo/${x.id}`} className={s.renglonPanel}>
              <span>
                <strong>{x.nombre || x.correo}</strong>
                <small>{nombreRoles(x.roles)}</small>
              </span>
              {x.estado === 'suspendido' ? (
                <span className={b.estado} data-estado="suspendido">
                  Suspendido
                </span>
              ) : !x.dosPasos ? (
                <span className={b.estado} data-estado="pendiente">
                  Sin dos pasos
                </span>
              ) : (
                <small>{x.ultimoAcceso ? formatDateTime(x.ultimoAcceso) : 'Aún no entra'}</small>
              )}
            </Link>
          ))}
        </section>
        <section className={s.tarjetaPanel}>
          <div className={s.tarjetaCab}>
            <h2>Últimos cambios</h2>
            <Link to="/admin/bitacora" className={b.cambiar}>
              Abrir bitácora
            </Link>
          </div>
          {(cambios ?? []).length === 0 && <p className={b.atenuado}>Todavía no hay cambios.</p>}
          {(cambios ?? []).map((r) => (
            <div key={r.id} className={s.renglonPanel}>
              <span>
                <strong>{ACCIONES[r.accion] ?? r.accion}</strong>
                <small>
                  {r.nombre || r.correo || 'Sistema'}
                  {r.roles.length ? ` · ${nombreRoles(r.roles)}` : ''}
                </small>
              </span>
              <small>{formatDateTime(r.cuando)}</small>
            </div>
          ))}
        </section>
      </div>
    </>
  )
}

// ============================================================ Módulos que traen otros bloques
export function PendientePage() {
  const { modulo = '' } = useParams()
  const info = PENDIENTES[modulo]
  return (
    <MarcoAdmin seccion={modulo}>
      <header className={b.encabezado}>
        <div>
          <h1>{info?.titulo ?? 'Módulo'}</h1>
          <p className={b.atenuado}>{info?.que}</p>
        </div>
      </header>
      <div className={s.pendiente}>
        <strong>Llega con el bloque {info?.bloque ?? 'que le toca'}</strong>
        <span>
          {info ? `${info.rf} · lo programa ${info.quien}.` : ''} El diseño ya está en Figma, en la
          sección “EQUIPO INTERNO”.
        </span>
      </div>
    </MarcoAdmin>
  )
}
