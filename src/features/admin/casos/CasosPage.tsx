import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert, Button, TextField, Select } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import t from '../comun/Tabla.module.css'
import { Paginacion } from '../team/Paginacion'
import { usePaginas } from '../team/paginas'
import e from '../team/Equipo.module.css'
import {
  CANAL,
  crearCaso,
  ESTADO,
  leerCasos,
  plazo,
  type Canal,
  type Caso,
  type Prioridad,
} from './api'

// Pieza 1.11 · Casos de soporte (Figma · "Soporte · Casos de soporte"): cada problema que llega por
// correo, WhatsApp, teléfono o la app es un caso con responsable y plazo (24 h, o 4 h si es urgente).
// Beige si quedan menos de 2 horas, rojo si ya venció.

type Filtro = 'mios' | 'sin_asignar' | 'por_vencer' | 'abiertos' | 'todos'
const COLUMNAS = 'minmax(0, 1.5fr) minmax(0, 1.2fr) 80px minmax(0, 0.9fr) 140px 124px 32px'

export function CasosPage() {
  return (
    <MarcoAdmin seccion="casos">
      <Casos />
    </MarcoAdmin>
  )
}

function Casos() {
  const { client, session } = useAuth()
  const yo = session?.user.id
  const [lista, setLista] = useState<Caso[]>()
  const [error, setError] = useState(false)
  const [filtro, setFiltro] = useState<Filtro>('abiertos')
  const [nuevo, setNuevo] = useState(false)

  useEffect(() => {
    let vigente = true
    leerCasos(client).then(
      (l) => vigente && setLista(l),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client])

  const coincide = (c: Caso, f: Filtro) => {
    const vivo = c.estado !== 'resuelto'
    if (f === 'mios') return vivo && c.responsable === yo
    if (f === 'sin_asignar') return vivo && !c.responsable
    if (f === 'por_vencer') return plazo(c) !== null
    if (f === 'abiertos') return vivo
    return true
  }
  const filtrados = (lista ?? []).filter((c) => coincide(c, filtro))
  const paginas = usePaginas(filtrados)
  const cuantos = (f: Filtro) => (lista ?? []).filter((c) => coincide(c, f)).length

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Casos de soporte</h1>
          <p className={b.atenuado}>
            Cada problema que llega por correo, WhatsApp, teléfono o la app es un caso con
            responsable y plazo de respuesta.
          </p>
        </div>
        <Button className={t.botonCab} onClick={() => setNuevo(true)}>
          Nuevo caso
        </Button>
      </header>
      {error && <Alert type="error" title="No pudimos cargar los casos." />}
      {nuevo && <NuevoCaso alCancelar={() => setNuevo(false)} />}

      <Paginacion paginas={paginas} nombre="casos">
        <div className={e.chips} role="group" aria-label="Filtrar casos">
          {(
            [
              ['mios', 'Míos'],
              ['sin_asignar', 'Sin asignar'],
              ['por_vencer', 'Por vencer'],
              ['abiertos', 'Abiertos'],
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
            ? 'No hay casos abiertos. Con "Nuevo caso" registras lo que llegue por correo, WhatsApp o teléfono.'
            : 'No hay casos con ese filtro.'}
        </p>
      ) : (
        <div
          className={t.tabla}
          role="table"
          aria-label="Casos de soporte"
          style={{ '--columnas': COLUMNAS } as React.CSSProperties}
        >
          <div className={`${t.fila} ${t.cab}`} role="row">
            <span role="columnheader">Caso</span>
            <span role="columnheader">Persona</span>
            <span role="columnheader">Canal</span>
            <span role="columnheader">Responsable</span>
            <span role="columnheader">Responder antes de</span>
            <span role="columnheader">Estado</span>
            <span role="columnheader" />
          </div>
          {paginas.visibles.map((c) => {
            const p = plazo(c)
            return (
              <div key={c.id} className={t.fila} role="row">
                <span className={t.principal} role="cell">
                  <Link to={`/admin/casos/${c.id}`} className={b.nombreEnlace}>
                    <strong>{c.asunto}</strong>
                  </Link>
                  <small>
                    Folio {c.folio}
                    {c.prioridad === 'urgente' ? ' · Urgente' : ''}
                  </small>
                </span>
                <span className={t.principal} role="cell">
                  <strong>{c.persona ?? c.contacto ?? 'Sin nombre'}</strong>
                  {c.persona && <small>{c.contacto}</small>}
                </span>
                <span role="cell">{CANAL[c.canal]}</span>
                <span role="cell">{c.responsable_nombre ?? 'Sin asignar'}</span>
                <span role="cell">
                  {c.estado === 'abierto' ? formatDateTime(c.vence) : 'Sin plazo'}
                </span>
                <span role="cell">
                  <span
                    className={p ? b.estado : `${b.estado} ${t.plano}`}
                    data-estado={
                      p === 'vencido' ? 'suspendido' : p === 'por_vencer' ? 'pendiente' : undefined
                    }
                  >
                    {p === 'vencido' ? 'Vencido' : ESTADO[c.estado]}
                  </span>
                </span>
                <Link to={`/admin/casos/${c.id}`} className={t.ver} role="cell">
                  Ver
                </Link>
              </div>
            )
          })}
        </div>
      )}
    </>
  )
}

function NuevoCaso({ alCancelar }: { alCancelar: () => void }) {
  const { client } = useAuth()
  const navigate = useNavigate()
  const [correo, setCorreo] = useState('')
  const [asunto, setAsunto] = useState('')
  const [canal, setCanal] = useState<Canal>('correo')
  const [prioridad, setPrioridad] = useState<Prioridad>('normal')
  const [mensaje, setMensaje] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()

  async function crear() {
    setGuardando(true)
    setError(undefined)
    try {
      const id = await crearCaso(client, { correo, asunto, canal, prioridad, mensaje })
      navigate(`/admin/casos/${id}`)
    } catch (err) {
      setError((err as Error).message)
      setGuardando(false)
    }
  }

  return (
    <section className={b.tarjeta} aria-labelledby="nuevo-caso">
      <h2 id="nuevo-caso">Nuevo caso</h2>
      {error && <Alert type="error" title={error} />}
      <div className={t.acciones}>
        <TextField
          label="Correo o teléfono de la persona"
          value={correo}
          maxLength={120}
          onChange={(x) => setCorreo(x.target.value)}
        />
        <TextField
          label="Asunto"
          value={asunto}
          maxLength={120}
          placeholder="Como “No me llega el correo de confirmación”"
          onChange={(x) => setAsunto(x.target.value)}
        />
        <label className={t.campoTexto}>
          Canal
          <Select
            variante="compacto"
            value={canal}
            options={(Object.keys(CANAL) as Canal[]).map((k) => ({ value: k, label: CANAL[k] }))}
            onChange={setCanal}
          />
        </label>
        <label className={t.campoTexto}>
          Prioridad
          <Select
            variante="compacto"
            value={prioridad}
            options={[
              { value: 'normal', label: 'Normal · responder en 24 h' },
              { value: 'urgente', label: 'Urgente · responder en 4 h' },
            ]}
            onChange={setPrioridad}
          />
        </label>
        <label className={t.campoTexto}>
          Lo que escribió o dijo la persona
          <textarea value={mensaje} maxLength={4000} onChange={(x) => setMensaje(x.target.value)} />
        </label>
        <div className={b.botones}>
          <Button variant="secondary" onClick={alCancelar}>
            Cancelar
          </Button>
          <Button
            loading={guardando}
            disabled={correo.trim().length < 5 || asunto.trim().length < 3}
            onClick={() => void crear()}
          >
            Crear caso
          </Button>
        </div>
      </div>
    </section>
  )
}
