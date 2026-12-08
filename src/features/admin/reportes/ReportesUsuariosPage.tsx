import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { formatDate, formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import { ESTADO, leerReportes, MOTIVO, resolverReporte, TIPO, urgente, type Reporte } from './api'

// Pieza 1.11 · Reportes de usuarios (Figma · "Soporte · Reportes de usuarios"): perfiles, negocios,
// mensajes y fotos que alguien reportó. Acoso y fraude salen en rojo para atenderlos primero. Cada
// decisión pide un motivo, le avisa a quien reportó y queda en la bitácora.

type Filtro = 'abiertos' | 'cerrados' | 'todos'
const COLUMNAS = 'minmax(0, 1.5fr) 90px minmax(0, 1fr) 100px minmax(0, 1fr) 110px 50px'

const coincide = (r: Reporte, f: Filtro) =>
  f === 'todos' ? true : f === 'abiertos' ? r.estado === 'abierto' : r.estado !== 'abierto'

let avisos = 0

export function ReportesUsuariosPage() {
  return (
    <MarcoAdmin seccion="denuncias">
      <Reportes />
    </MarcoAdmin>
  )
}

function Reportes() {
  const { client } = useAuth()
  const [lista, setLista] = useState<Reporte[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('abiertos')
  const [elegido, setElegido] = useState<string>()
  const [version, setVersion] = useState(0)
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  useEffect(() => {
    let vigente = true
    leerReportes(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, version])

  const filtrados = (lista ?? []).filter((r) => coincide(r, filtro))
  const paginas = usePaginas(filtrados)
  const cuantos = (f: Filtro) => (lista ?? []).filter((r) => coincide(r, f)).length
  const actual = lista?.find((r) => r.id === elegido)

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Reportes de usuarios</h1>
          <p className={b.atenuado}>
            Perfiles, negocios, mensajes y fotos que alguien reportó desde la app. Revisa y decide
            qué hacer con cada uno.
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
      {error && <Alert type="error" title="No pudimos cargar los reportes." />}

      <Paginacion paginas={paginas} nombre="reportes">
        <div className={e.chips} role="group" aria-label="Filtrar reportes">
          {(
            [
              ['abiertos', 'Abiertos'],
              ['cerrados', 'Resueltos'],
              ['todos', 'Todos'],
            ] as const
          ).map(([k, tx]) => (
            <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
              {tx} · {cuantos(k)}
            </button>
          ))}
        </div>
      </Paginacion>

      {!lista && !error ? (
        <div className={b.cargando} aria-busy="true" />
      ) : filtrados.length === 0 ? (
        <p className={b.vacio}>
          {filtro === 'abiertos'
            ? 'No hay reportes abiertos. Cuando alguien reporte algo desde la app, aparece aquí.'
            : 'No hay reportes con ese filtro.'}
        </p>
      ) : (
        <div
          className={t.tabla}
          role="table"
          aria-label="Reportes de usuarios"
          style={{ '--columnas': COLUMNAS } as React.CSSProperties}
        >
          <div className={`${t.fila} ${t.cab}`} role="row">
            <span role="columnheader">Qué se reportó</span>
            <span role="columnheader">Tipo</span>
            <span role="columnheader">Motivo</span>
            <span role="columnheader">Llegó</span>
            <span role="columnheader">Lo reportó</span>
            <span role="columnheader">Estado</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((r) => (
            <div key={r.id} className={t.fila} role="row">
              <span className={t.principal} role="cell">
                <strong>{r.nombre ?? 'Sin nombre'}</strong>
                {r.veces > 1 && <small>Reportado {r.veces} veces</small>}
              </span>
              <span role="cell">{TIPO[r.tipo]}</span>
              <span role="cell">{MOTIVO[r.motivo]}</span>
              <span role="cell">{formatDate(r.llego)}</span>
              <span role="cell">{r.reporto ?? 'Sin nombre'}</span>
              <span role="cell">
                <span
                  className={b.estado}
                  data-estado={
                    r.estado === 'abierto' && urgente(r.motivo) ? 'suspendido' : undefined
                  }
                >
                  {ESTADO[r.estado]}
                </span>
              </span>
              <button
                type="button"
                className={t.ver}
                aria-label={`Ver el reporte de ${r.nombre ?? 'sin nombre'}`}
                onClick={() => setElegido(r.id)}
              >
                Ver
              </button>
            </div>
          ))}
        </div>
      )}

      {actual && (
        <Detalle
          key={actual.id}
          reporte={actual}
          alCerrar={() => setElegido(undefined)}
          alResolver={(texto) => {
            setAviso({ tipo: 'success', texto, clave: ++avisos })
            setVersion((n) => n + 1)
          }}
          alFallar={(texto) => setAviso({ tipo: 'error', texto, clave: ++avisos })}
        />
      )}
    </>
  )
}

function Detalle({
  reporte: r,
  alCerrar,
  alResolver,
  alFallar,
}: {
  reporte: Reporte
  alCerrar: () => void
  alResolver: (texto: string) => void
  alFallar: (texto: string) => void
}) {
  const { client } = useAuth()
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)

  async function decidir(estado: 'resuelto' | 'descartado', accion: 'ninguna' | 'advertencia') {
    setGuardando(true)
    try {
      await resolverReporte(client, r.id, estado, accion, nota)
      alResolver(
        accion === 'advertencia'
          ? 'Le mandamos una advertencia y avisamos a quien reportó.'
          : estado === 'descartado'
            ? 'Descartaste el reporte.'
            : 'Resolviste el reporte.',
      )
    } catch (err) {
      alFallar((err as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className={e.tarjetaPanel} aria-labelledby="reporte-detalle">
      <div className={e.tarjetaCab}>
        <h2 id="reporte-detalle">
          {TIPO[r.tipo]} · {r.nombre ?? 'Sin nombre'}
        </h2>
        <button type="button" className={t.ver} onClick={alCerrar}>
          Cerrar
        </button>
      </div>
      <div className={t.acciones}>
        <p className={t.cita}>
          {MOTIVO[r.motivo]} · lo reportó {r.reporto ?? 'alguien'} el {formatDateTime(r.llego)}
          {r.detalle ? `\n“${r.detalle}”` : ''}
        </p>
        {r.contenido && (
          <div className={t.vista}>
            <strong>{r.tipo === 'mensaje' ? 'El mensaje reportado' : 'La foto reportada'}</strong>
            {r.tipo === 'foto' ? (
              <a href={r.contenido} target="_blank" rel="noreferrer">
                Abrir la foto
              </a>
            ) : (
              <p>{r.contenido}</p>
            )}
          </div>
        )}
        {r.estado !== 'abierto' ? (
          <p className={b.atenuado}>
            {ESTADO[r.estado]}
            {r.resuelto ? ` el ${formatDate(r.resuelto)}` : ''}
            {r.atendio ? ` por ${r.atendio}` : ''}
            {r.accion === 'advertencia' ? ', con advertencia' : ''}. {r.nota}
          </p>
        ) : (
          <>
            <label className={t.campoTexto}>
              Motivo de la decisión (queda en la bitácora)
              <textarea value={nota} maxLength={1000} onChange={(x) => setNota(x.target.value)} />
            </label>
            <div className={b.botones}>
              <Button
                loading={guardando}
                disabled={nota.trim().length < 5}
                onClick={() => void decidir('resuelto', 'advertencia')}
              >
                Advertir y resolver
              </Button>
              <Button
                variant="secondary"
                disabled={nota.trim().length < 5 || guardando}
                onClick={() => void decidir('resuelto', 'ninguna')}
              >
                Resolver sin advertir
              </Button>
              <Button
                variant="secondary"
                disabled={nota.trim().length < 5 || guardando}
                onClick={() => void decidir('descartado', 'ninguna')}
              >
                Descartar
              </Button>
            </div>
            <p className={t.nota}>
              A quien reportó solo le avisamos que ya se revisó. Para suspender la cuenta, usa
              Usuarios.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
