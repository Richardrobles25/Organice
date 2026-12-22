import { useCallback, useEffect, useState, type CSSProperties, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { diasHasta, faltan } from '@/features/bookings/api'
import { Marco } from '@/features/bookings/Marco'
import { Alert, Button } from '@/shared/components'
import { formatDate, formatDateLong, todayIn } from '@/shared/lib/formato'
import {
  cambiarAvisos,
  leerChecklist,
  leerEventoChecklist,
  leerPlantilla,
  marcar,
  nuevaTarea,
  quitarTarea,
  usarPlantilla,
  type EventoChecklist,
  type Tarea,
  type TareaPlantilla,
} from './api'
import { nombreTipo, TIPOS } from './armador'
import { CampoFecha } from './CampoFecha'
import { avisosDe, primerDiaDeAviso, siguienteAviso } from './checklist'
import s from './checklist.module.css'

// Bloque A4 · RF-028 · Checklist por tipo de evento (Figma · "Checklist del evento" y
// "Checklist · celular"). Parte de una plantilla según el tipo de fiesta; lo que se aparta se
// palomea solo, y se avisa 7, 3 y 1 día antes de la fecha límite de lo pendiente.

const PLANTILLAS = TIPOS

export function ChecklistPage() {
  const { id = '' } = useParams()
  return (
    <Marco titulo="Checklist" plano>
      <Checklist key={id} id={id} />
    </Marco>
  )
}

function Checklist({ id }: { id: string }) {
  const { client } = useAuth()
  const [evento, setEvento] = useState<EventoChecklist | null>()
  const [tareas, setTareas] = useState<Tarea[]>()
  const [error, setError] = useState<string>()
  const [agregando, setAgregando] = useState(false)
  const [porUsar, setPorUsar] = useState<string>()

  const cargar = useCallback(
    () =>
      leerChecklist(client, id).then(setTareas, () =>
        setError('No pudimos cargar el checklist. Revisa tu internet.'),
      ),
    [client, id],
  )
  useEffect(() => {
    let vigente = true
    leerEventoChecklist(client, id).then(
      (e) => vigente && setEvento(e),
      () => vigente && setEvento(null),
    )
    void cargar()
    return () => {
      vigente = false
    }
  }, [client, id, cargar])

  if (evento === undefined) return <div className={s.cargando} aria-busy="true" />
  if (evento === null)
    return (
      <p className={s.vacio}>
        No encontramos ese evento. <Link to="/cuenta/eventos">Ir a Mis eventos</Link>
      </p>
    )

  const hoy = todayIn({ timeZone: evento.zona })
  const lista = tareas ?? []
  const listas = lista.filter((t) => t.done_at).length
  // Desde cuándo todavía puede llegar un aviso (el de hoy ya salió si pasaron las 9 a. m.).
  const desde = primerDiaDeAviso(evento.zona)
  const proximo = evento.avisos ? siguienteAviso(lista, desde) : null
  const titulo = evento.nombre ?? nombreTipo(evento.tipo)
  // La plantilla que está puesta: la del tipo del evento, si quedan tareas de plantilla.
  const aplicada = lista.some((t) => t.source === 'plantilla') ? evento.tipo : null
  const sugerida = PLANTILLAS.find((p) => p.valor === evento.tipo) ?? PLANTILLAS[0]

  // Cambios al momento en la pantalla; si la base falla se vuelve a leer.
  async function hacer(cambio: () => Promise<unknown>, optimista?: (l: Tarea[]) => Tarea[]) {
    setError(undefined)
    if (optimista) setTareas((l) => l && optimista(l))
    try {
      await cambio()
    } catch {
      setError('No pudimos guardar el cambio. Inténtalo de nuevo.')
    }
    await cargar()
  }

  return (
    <div className={s.pagina}>
      <header className={s.cabecera}>
        <div>
          <h1>Checklist · {titulo}</h1>
          <p>
            {evento.fecha
              ? `${formatDateLong(evento.fecha)} · ${faltan(diasHasta(evento.fecha, hoy)).toLowerCase()}`
              : 'Sin fecha todavía'}
          </p>
        </div>
        <div className={s.botones}>
          <Link to={`/eventos/${id}`} className={s.boton}>
            Volver a mi evento
          </Link>
          <Button onClick={() => setAgregando(true)}>+ Agregar tarea</Button>
        </div>
      </header>
      {error && <Alert type="error" title={error} />}

      <div className={s.columnas}>
        <div className={s.izquierda}>
          <section className={s.tarjeta} aria-label="Plantilla y avance">
            <div className={s.plantillas} role="group" aria-label="Plantilla">
              <span>Plantilla</span>
              {PLANTILLAS.map((p) => (
                <button
                  key={p.valor}
                  type="button"
                  aria-pressed={aplicada === p.valor}
                  onClick={() => aplicada !== p.valor && setPorUsar(p.valor)}
                >
                  {p.nombre}
                </button>
              ))}
            </div>
            <div className={s.avance}>
              <strong>Avance del evento</strong>
              <span aria-live="polite">
                {listas} de {lista.length} listas
              </span>
            </div>
            <div
              className={s.barra}
              role="progressbar"
              aria-label="Avance del evento"
              aria-valuemin={0}
              aria-valuemax={lista.length}
              aria-valuenow={listas}
            >
              <span style={{ width: `${lista.length ? (listas / lista.length) * 100 : 0}%` }} />
            </div>
          </section>

          {!tareas ? (
            <div className={s.cargando} aria-busy="true" />
          ) : lista.length === 0 ? (
            <section className={`${s.tarjeta} ${s.empezar}`} aria-labelledby="empezar">
              <h2 id="empezar">Tu checklist está vacío</h2>
              <p className={s.atenuado}>
                Puedes partir de una plantilla con las tareas típicas de una fiesta de{' '}
                {sugerida.nombre}, o ir agregando las tuyas.
              </p>
              <div className={s.acciones}>
                <Button variant="secondary" onClick={() => setAgregando(true)}>
                  Agregar mis tareas
                </Button>
                <Button onClick={() => setPorUsar(sugerida.valor)}>
                  Ver plantilla de {sugerida.nombre}
                </Button>
              </div>
            </section>
          ) : (
            <>
              <Grupo
                titulo="Esenciales"
                tareas={lista.filter((t) => t.essential)}
                hoy={hoy}
                desde={desde}
                avisos={evento.avisos}
                onMarcar={(t, v) =>
                  void hacer(
                    () => marcar(client, t.id, v),
                    (l) =>
                      l.map((x) =>
                        x.id === t.id ? { ...x, done_at: v ? new Date().toISOString() : null } : x,
                      ),
                  )
                }
                onQuitar={(t) =>
                  void hacer(
                    () => quitarTarea(client, t.id),
                    (l) => l.filter((x) => x.id !== t.id),
                  )
                }
              />
              <Grupo
                titulo="Opcionales"
                tareas={lista.filter((t) => !t.essential)}
                hoy={hoy}
                desde={desde}
                avisos={evento.avisos}
                onMarcar={(t, v) =>
                  void hacer(
                    () => marcar(client, t.id, v),
                    (l) =>
                      l.map((x) =>
                        x.id === t.id ? { ...x, done_at: v ? new Date().toISOString() : null } : x,
                      ),
                  )
                }
                onQuitar={(t) =>
                  void hacer(
                    () => quitarTarea(client, t.id),
                    (l) => l.filter((x) => x.id !== t.id),
                  )
                }
              />
            </>
          )}
        </div>

        <aside className={s.derecha}>
          <section className={s.tarjeta} aria-labelledby="recordatorios">
            <h2 id="recordatorios">Recordatorios</h2>
            <label className={s.interruptor}>
              <span>Avisarme 7, 3 y 1 día antes</span>
              <input
                type="checkbox"
                role="switch"
                checked={evento.avisos}
                onChange={(e) => {
                  const avisos = e.target.checked
                  setEvento({ ...evento, avisos })
                  void cambiarAvisos(client, id, avisos).catch(() => {
                    setEvento({ ...evento, avisos: !avisos })
                    setError('No pudimos guardar el cambio. Inténtalo de nuevo.')
                  })
                }}
              />
            </label>
            <p className={s.atenuado}>
              Te llegan a tus notificaciones de ORGANICE.{' '}
              <Link to="/notificaciones">Ver notificaciones</Link>
            </p>
            <p className={s.siguiente}>
              {!evento.avisos
                ? 'Los recordatorios están apagados.'
                : proximo
                  ? `Siguiente aviso: “${proximo.tarea.title}” · ${formatDate(proximo.dia)}`
                  : 'No hay avisos pendientes.'}
            </p>
          </section>
          <div className={s.nota}>
            <span aria-hidden="true">✦</span>
            {aplicada ? (
              <p>
                <strong>Plantilla de {nombreTipo(aplicada)}</strong>
                La lista parte de las tareas típicas de este tipo de fiesta. Puedes quitar, palomear
                o agregar las tuyas. Lo que apartas se palomea solo.
              </p>
            ) : (
              <p>
                <strong>Sin plantilla</strong>
                Elige una arriba para ver sus tareas antes de usarla. Lo que apartas se palomea solo
                si tienes la tarea de esa categoría.
              </p>
            )}
          </div>
        </aside>
      </div>

      {porUsar && (
        <UsarPlantilla
          tipo={porUsar}
          aplicada={aplicada}
          onCerrar={() => setPorUsar(undefined)}
          onUsar={async () => {
            await usarPlantilla(client, id, porUsar)
            setEvento({ ...evento, tipo: porUsar })
            setPorUsar(undefined)
            await cargar()
          }}
        />
      )}

      {agregando && (
        <NuevaTarea
          hoy={hoy}
          limite={evento.fecha}
          onCerrar={() => setAgregando(false)}
          onGuardar={async (datos) => {
            await nuevaTarea(client, id, datos)
            setAgregando(false)
            await cargar()
          }}
        />
      )}
    </div>
  )
}

function Grupo({
  titulo,
  tareas,
  hoy,
  desde,
  avisos,
  onMarcar,
  onQuitar,
}: {
  titulo: string
  tareas: Tarea[]
  hoy: string
  desde: string
  avisos: boolean
  onMarcar: (t: Tarea, lista: boolean) => void
  onQuitar: (t: Tarea) => void
}) {
  if (tareas.length === 0) return null
  const listas = tareas.filter((t) => t.done_at).length
  return (
    <section className={s.tarjeta} aria-label={titulo}>
      <h2 className={s.grupo}>
        {titulo}
        <small>
          {listas} de {tareas.length}
        </small>
      </h2>
      <ul className={s.tareas}>
        {tareas.map((t, i) => {
          const atrasada = !t.done_at && !!t.due_date && t.due_date < hoy
          const aviso = avisos && !t.done_at && t.due_date ? avisosDe(t.due_date, desde) : null
          return (
            <li
              key={t.id}
              data-lista={!!t.done_at}
              style={{ '--i': Math.min(i, 10) } as CSSProperties}
            >
              <label className={s.casilla}>
                <input
                  type="checkbox"
                  checked={!!t.done_at}
                  disabled={t.done_by === 'reserva'}
                  onChange={(e) => onMarcar(t, e.target.checked)}
                />
                <span className={s.texto}>
                  <strong>{t.title}</strong>
                  <small data-atrasada={atrasada || undefined}>
                    {t.detail ??
                      (!t.due_date
                        ? 'Sin fecha'
                        : t.due_date === hoy && !t.done_at
                          ? 'Para hoy'
                          : `${atrasada ? 'Se pasó la fecha: ' : 'Antes del '}${formatDate(t.due_date)}`)}
                  </small>
                </span>
              </label>
              {aviso && (
                <span className={s.aviso}>
                  <Campana />
                  {aviso}
                </span>
              )}
              {t.done_by !== 'reserva' && (
                <button
                  type="button"
                  className={s.quitar}
                  aria-label={`Quitar “${t.title}”`}
                  onClick={() => onQuitar(t)}
                >
                  ×
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function UsarPlantilla({
  tipo,
  aplicada,
  onCerrar,
  onUsar,
}: {
  tipo: string
  aplicada: string | null
  onCerrar: () => void
  onUsar: () => Promise<void>
}) {
  const { client } = useAuth()
  const [items, setItems] = useState<TareaPlantilla[]>()
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    let vigente = true
    leerPlantilla(client, tipo).then(
      (l) => vigente && setItems(l),
      () => vigente && setError('No pudimos leer la plantilla. Revisa tu internet.'),
    )
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', tecla)
    return () => {
      vigente = false
      document.removeEventListener('keydown', tecla)
    }
  }, [client, tipo, onCerrar])

  async function usar() {
    setEnviando(true)
    setError(undefined)
    try {
      await onUsar()
    } catch {
      setError('No pudimos poner la plantilla. Inténtalo de nuevo.')
      setEnviando(false)
    }
  }

  const nombre = nombreTipo(tipo)
  const esenciales = items?.filter((i) => i.esencial).length ?? 0
  return (
    <div className={s.capa}>
      <div className={s.velo} onClick={onCerrar} aria-hidden="true" />
      <div className={s.ventana} role="dialog" aria-label={`Plantilla de ${nombre}`}>
        <h2>¿Usar la plantilla de {nombre}?</h2>
        {!items && !error && <div className={s.cargando} aria-busy="true" />}
        {items && (
          <>
            <p className={s.atenuado}>
              Trae {items.length} tareas, {esenciales}{' '}
              {esenciales === 1 ? 'esencial' : 'esenciales'}. Cada una con su fecha límite antes de
              tu fiesta.
            </p>
            <ul className={s.vistaPrevia}>
              {items.map((i, n) => (
                <li key={i.titulo} style={{ '--i': Math.min(n, 12) } as CSSProperties}>
                  {i.titulo}
                  {i.esencial && <small>Esencial</small>}
                </li>
              ))}
            </ul>
            {aplicada && (
              <p className={s.advertencia}>
                Se quitan las tareas de la plantilla de {nombreTipo(aplicada)} que no has palomeado.
                Lo palomeado y las tareas que agregaste tú se quedan.
              </p>
            )}
          </>
        )}
        {error && <Alert type="error" title={error} />}
        <div className={s.acciones}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={() => void usar()} loading={enviando} disabled={!items}>
            Usar plantilla
          </Button>
        </div>
      </div>
    </div>
  )
}

function NuevaTarea({
  hoy,
  limite,
  onCerrar,
  onGuardar,
}: {
  hoy: string
  limite: string | null
  onCerrar: () => void
  onGuardar: (datos: { titulo: string; esencial: boolean; fecha: string | null }) => Promise<void>
}) {
  const [titulo, setTitulo] = useState('')
  const [esencial, setEsencial] = useState(false)
  const [fecha, setFecha] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [onCerrar])

  async function enviar(e: FormEvent) {
    e.preventDefault()
    if (titulo.trim().length < 3) return setError('Escribe la tarea (al menos 3 letras).')
    if (fecha && limite && fecha > limite) return setError('La fecha debe ser antes de la fiesta.')
    setEnviando(true)
    try {
      await onGuardar({ titulo: titulo.trim(), esencial, fecha: fecha || null })
    } catch {
      setError('No pudimos guardar la tarea. Inténtalo de nuevo.')
      setEnviando(false)
    }
  }

  return (
    <div className={s.capa}>
      <div className={s.velo} onClick={onCerrar} aria-hidden="true" />
      <form
        className={s.ventana}
        role="dialog"
        aria-label="Agregar tarea"
        onSubmit={(e) => void enviar(e)}
        noValidate
      >
        <h2>Agregar tarea</h2>
        <label className={s.campo}>
          Tarea
          <input
            autoFocus
            value={titulo}
            maxLength={120}
            placeholder="Como “Contratar mariachi”"
            onChange={(e) => setTitulo(e.target.value)}
          />
        </label>
        <CampoFecha
          valor={fecha}
          hoy={hoy}
          onCambio={setFecha}
          etiqueta="Fecha límite (opcional)"
        />
        <label className={s.casilla}>
          <input
            type="checkbox"
            checked={esencial}
            onChange={(e) => setEsencial(e.target.checked)}
          />
          <span className={s.texto}>
            <strong>Es esencial</strong>
            <small>Va con lo indispensable de tu fiesta.</small>
          </span>
        </label>
        {error && <Alert type="error" title={error} />}
        <div className={s.acciones}>
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button type="submit" loading={enviando}>
            Agregar
          </Button>
        </div>
      </form>
    </div>
  )
}

function Campana() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2Zm4 4a2 2 0 0 0 4 0"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  )
}
