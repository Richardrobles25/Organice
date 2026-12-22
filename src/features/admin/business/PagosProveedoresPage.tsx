import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDate, formatDateTime, formatMoney } from '@/shared/lib/formato'
import t from '../comun/Tabla.module.css'
import { puede } from '../team/api'
import e from '../team/Equipo.module.css'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import { usePermisosEquipo } from '../team/usePanel'
import b from './Admin.module.css'
import { MarcoAdmin } from './MarcoAdmin'
import {
  ESTADO_RECLAMACION,
  leerReclamacionesPago,
  responderReclamacion,
  vencida,
  type ReclamacionPago,
} from './reclamaciones'

// Bloque B5 · Pagos a proveedores (RF-076, Figma 823:11184): Finanzas responde las reclamaciones de
// pago en 24 horas hábiles. Las liberaciones de la pasarela (RF-075) se agregan aquí al conectarla.

type Filtro = 'pendientes' | 'resueltas' | 'todas'
const COLUMNAS = '90px minmax(0, 1.5fr) 100px 110px 110px 130px 120px 50px'

const coincide = (r: ReclamacionPago, f: Filtro) =>
  f === 'todas' ? true : f === 'resueltas' ? r.estado === 'resuelta' : r.estado !== 'resuelta'

let avisos = 0

export function PagosProveedoresPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="pagos" version={version}>
      <Reclamaciones version={version} alCambiar={() => setVersion((n) => n + 1)} />
    </MarcoAdmin>
  )
}

function Reclamaciones({ version, alCambiar }: { version: number; alCambiar: () => void }) {
  const { client } = useAuth()
  const [lista, setLista] = useState<ReclamacionPago[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('pendientes')
  const [elegida, setElegida] = useState<string>()
  const [ahora] = useState(() => Date.now())
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leerReclamacionesPago(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  const filtradas = (lista ?? []).filter((r) => coincide(r, filtro))
  const paginas = usePaginas(filtradas)
  const cuantas = (f: Filtro) => (lista ?? []).filter((r) => coincide(r, f)).length
  const actual = lista?.find((r) => r.id === elegida)

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Pagos a proveedores</h1>
          <p className={b.atenuado}>
            Reclamaciones de pagos que no llegaron o no coinciden. Se responden en 24 horas hábiles.
            Las liberaciones de la pasarela aparecerán aquí cuando esté conectada.
          </p>
        </div>
      </header>
      {aviso && (
        <Alert
          key={aviso.clave}
          type={aviso.tipo}
          title={aviso.texto}
          duracion={aviso.tipo === 'success' ? 4000 : undefined}
        />
      )}
      {error && <Alert type="error" title="No pudimos cargar las reclamaciones." />}

      <Paginacion paginas={paginas} nombre="reclamaciones">
        <div className={e.chips} role="group" aria-label="Filtrar reclamaciones">
          {(
            [
              ['pendientes', 'Pendientes'],
              ['resueltas', 'Resueltas'],
              ['todas', 'Todas'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantas(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!lista && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtradas.length === 0 ? (
        <p className={b.vacio}>
          {filtro === 'pendientes'
            ? 'No hay reclamaciones pendientes.'
            : 'No hay reclamaciones con ese filtro.'}
        </p>
      ) : (
        <div
          className={t.tabla}
          role="table"
          aria-label="Reclamaciones de pago"
          style={{ '--columnas': COLUMNAS } as React.CSSProperties}
        >
          <div className={`${t.fila} ${t.cab}`} role="row">
            <span role="columnheader">Folio</span>
            <span role="columnheader">Proveedor</span>
            <span role="columnheader">Evento</span>
            <span role="columnheader">Le toca</span>
            <span role="columnheader">Recibió</span>
            <span role="columnheader">Responder antes</span>
            <span role="columnheader">Estado</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((r) => (
            <div key={r.id} className={t.fila} role="row">
              <span role="cell">{r.folio}</span>
              <span className={t.principal} role="cell">
                <strong>{r.negocio}</strong>
                <small>{r.reservaFolio}</small>
              </span>
              <span role="cell">{formatDate(r.dia)}</span>
              <span role="cell">{formatMoney(r.esperado)}</span>
              <span role="cell">{formatMoney(r.recibido)}</span>
              <span role="cell">
                {r.estado === 'abierta' ? formatDateTime(r.responder) : 'Respondida'}
              </span>
              <span role="cell">
                <span
                  className={b.estado}
                  data-estado={vencida(r, ahora) ? 'suspendido' : undefined}
                >
                  {vencida(r, ahora) ? 'Vencida' : ESTADO_RECLAMACION[r.estado]}
                </span>
              </span>
              <button
                type="button"
                className={t.ver}
                aria-label={`Ver la reclamación ${r.folio}`}
                onClick={() => setElegida(r.id)}
              >
                Ver
              </button>
            </div>
          ))}
        </div>
      )}

      {actual && (
        <Detalle
          key={`${actual.id}-${actual.respondida}`}
          r={actual}
          alCerrar={() => setElegida(undefined)}
          alResponder={(texto) => {
            setAviso({ tipo: 'success', texto, clave: ++avisos })
            alCambiar()
          }}
          alFallar={(texto) => setAviso({ tipo: 'error', texto, clave: ++avisos })}
        />
      )}
    </>
  )
}

function Detalle({
  r,
  alCerrar,
  alResponder,
  alFallar,
}: {
  r: ReclamacionPago
  alCerrar: () => void
  alResponder: (texto: string) => void
  alFallar: (texto: string) => void
}) {
  const { client } = useAuth()
  const permisos = usePermisosEquipo()
  const [respuesta, setRespuesta] = useState('')
  const [guardando, setGuardando] = useState(false)
  const corta = respuesta.trim().length < 5

  async function responder(estado: 'en_proceso' | 'resuelta') {
    setGuardando(true)
    try {
      await responderReclamacion(client, r.id, estado, respuesta)
      alResponder(
        estado === 'resuelta'
          ? `Resolviste la reclamación ${r.folio} y le avisamos al proveedor.`
          : `Le respondimos al proveedor. ${r.folio} sigue en revisión.`,
      )
    } catch (err) {
      alFallar((err as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className={e.tarjetaPanel} aria-labelledby="reclamacion-detalle">
      <div className={e.tarjetaCab}>
        <h2 id="reclamacion-detalle">
          {r.folio} · {r.negocio}
        </h2>
        <button type="button" className={t.ver} onClick={alCerrar}>
          Cerrar
        </button>
      </div>
      <div className={t.acciones}>
        <p className={t.cita}>
          {r.dueno ?? 'El proveedor'} la envió el {formatDateTime(r.creada)} por la reserva{' '}
          {r.reservaFolio}, con evento el {formatDate(r.dia)}. Le tocan {formatMoney(r.esperado)} y
          dice que recibió {formatMoney(r.recibido)}: faltan {formatMoney(r.esperado - r.recibido)}.
          {`\n“${r.descripcion}”`}
        </p>
        <p className={b.atenuado}>
          {r.liberado
            ? 'La pasarela ya liberó este pago. Puede tardar en verse en su banco.'
            : 'La pasarela todavía no registra este pago como liberado.'}
        </p>
        {r.respuesta && (
          <div className={t.vista}>
            <strong>
              {ESTADO_RECLAMACION[r.estado]}
              {r.respondida ? `, ${formatDateTime(r.respondida)}` : ''}
              {r.atendio ? `, por ${r.atendio}` : ''}
            </strong>
            <p>{r.respuesta}</p>
          </div>
        )}
        {r.estado !== 'resuelta' && puede(permisos, 'atender_reclamaciones') && (
          <>
            <label className={t.campoTexto}>
              Respuesta para el proveedor (queda en la bitácora)
              <textarea
                value={respuesta}
                maxLength={1000}
                onChange={(x) => setRespuesta(x.target.value)}
              />
            </label>
            <div className={b.botones}>
              <Button
                loading={guardando}
                disabled={corta}
                onClick={() => void responder('resuelta')}
              >
                Responder y resolver
              </Button>
              <Button
                variant="secondary"
                disabled={corta || guardando}
                onClick={() => void responder('en_proceso')}
              >
                Responder y seguir revisando
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
