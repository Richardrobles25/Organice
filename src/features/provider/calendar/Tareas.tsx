import { useState } from 'react'
import { AltoSuave } from './AltoSuave'
import {
  fechaCorta,
  numeroWhatsapp,
  ordenarTareas,
  tareasDe,
  textoHoras,
  type Agenda,
  type Tarea,
} from './agenda'
import s from './calendario.module.css'

// RF-064 · Citas y pendientes: no ocupan la fecha, solo ayudan a organizarse.

const MAX_ATRASADOS = 3
const MAX_PROXIMAS = 5

type Acciones = {
  ocupado: boolean
  onMarcar: (t: Tarea, hecho: boolean) => void
  onEditar: (t: Tarea) => void
}

/** Llamar o escribir al cliente. */
export function Contacto({ telefono }: { telefono: string }) {
  return (
    <>
      <a className={s.claro} href={`tel:${telefono.replace(/[^\d+]/g, '')}`}>
        Llamar
      </a>
      <a
        className={s.claro}
        href={`https://wa.me/${numeroWhatsapp(telefono)}`}
        target="_blank"
        rel="noreferrer"
      >
        WhatsApp
      </a>
    </>
  )
}

function FilaTarea({
  t,
  hoy,
  conFecha,
  ocupado,
  onMarcar,
  onEditar,
}: Acciones & { t: Tarea; hoy: string; conFecha?: boolean }) {
  const atrasado = t.tipo === 'pendiente' && !t.hecho && t.dia < hoy
  const texto = (
    <span>
      <strong>
        {t.titulo}
        {t.visita && <em className={s.sello}>ORGANICE</em>}
      </strong>
      <small>
        {[
          atrasado && 'Atrasado',
          conFecha && (t.dia === hoy ? 'Hoy' : fechaCorta(t.dia)),
          textoHoras(t),
          t.cliente,
          t.lugar,
        ]
          .filter(Boolean)
          .join(' · ') || 'Pendiente'}
      </small>
    </span>
  )
  return (
    <li
      className={s.tarea}
      data-hecho={t.hecho || undefined}
      data-atrasado={atrasado || undefined}
      data-visita={t.visita ? '' : undefined}
    >
      {t.tipo === 'pendiente' ? (
        <label>
          <input
            type="checkbox"
            checked={t.hecho}
            onChange={(e) => onMarcar(t, e.target.checked)}
          />
          {texto}
        </label>
      ) : (
        <div>
          <i aria-hidden="true" />
          {texto}
        </div>
      )}
      <button
        type="button"
        className={s.claro}
        disabled={ocupado}
        aria-label={t.visita ? `Ver ${t.titulo}` : `Editar ${t.tipo}: ${t.titulo}`}
        onClick={() => onEditar(t)}
      >
        {t.visita ? 'Ver' : 'Editar'}
      </button>
      {!conFecha && t.notas && <p className={s.notas}>{t.notas}</p>}
      {!conFecha && t.telefono && (
        <div className={s.botones}>
          <Contacto telefono={t.telefono} />
        </div>
      )}
    </li>
  )
}

/** Las de un día, con su botón para agregar otra. */
export function TareasDia({
  agenda,
  dia,
  onAgregar,
  ...acciones
}: Acciones & { agenda: Agenda; dia: string; onAgregar: () => void }) {
  const lista = tareasDe(agenda, dia)
  if (!lista.length && dia < agenda.hoy) return null
  return (
    <div className={s.tareasDia}>
      <div className={s.filaTitulo}>
        <h4>Citas y pendientes</h4>
        {dia >= agenda.hoy && (
          <button
            type="button"
            className={s.claro}
            disabled={acciones.ocupado}
            aria-label="Agregar cita o pendiente"
            onClick={onAgregar}
          >
            Agregar
          </button>
        )}
      </div>
      {lista.length > 0 && (
        <ul className={s.tareas}>
          {lista.map((t) => (
            <FilaTarea key={t.id} t={t} hoy={agenda.hoy} {...acciones} />
          ))}
        </ul>
      )}
    </div>
  )
}

/** Lo atrasado y lo que sigue, sin importar qué mes se esté viendo. */
export function Proximas({ agenda, onMarcar, ...acciones }: Acciones & { agenda: Agenda }) {
  // Lo que se acaba de marcar se queda tachado en su lugar, por si fue sin querer.
  const [recien, setRecien] = useState<string[]>([])
  const { hoy } = agenda
  const deja = (t: Tarea) => !t.hecho || recien.includes(t.id)
  const todas = ordenarTareas(agenda.tareas.filter(deja))
  const atrasados = todas.filter((t) => t.tipo === 'pendiente' && t.dia < hoy)
  const ocultos = Math.max(0, atrasados.length - MAX_ATRASADOS)
  const lista = [
    ...atrasados.slice(ocultos),
    ...todas.filter((t) => t.dia >= hoy).slice(0, MAX_PROXIMAS),
  ]
  return (
    <section className={s.tarjeta} aria-labelledby="tareas-proximas">
      <h3 id="tareas-proximas">Lo que sigue</h3>
      <AltoSuave>
        {lista.length === 0 ? (
          <p className={`${s.atenuado} ${s.entra}`}>
            Anota tus visitas, degustaciones y lo que no se te puede olvidar. No ocupan la fecha.
          </p>
        ) : (
          <ul className={s.tareas}>
            {lista.map((t) => (
              <FilaTarea
                key={t.id}
                t={t}
                hoy={hoy}
                conFecha
                {...acciones}
                onMarcar={(x, hecho) => {
                  setRecien((r) => [...r, x.id])
                  onMarcar(x, hecho)
                }}
              />
            ))}
            {ocultos > 0 && (
              <li className={s.atenuado}>
                Tienes {ocultos} {ocultos === 1 ? 'atrasado' : 'atrasados'} más, de antes.
              </li>
            )}
          </ul>
        )}
      </AltoSuave>
    </section>
  )
}
