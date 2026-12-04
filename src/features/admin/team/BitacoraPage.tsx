import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import { ACCIONES, leerBitacora, nombreRoles, puede, type Registro } from './api'
import { usePermisosEquipo } from './usePanel'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-124 · Bitácora: qué hizo cada persona del equipo, con qué rol y cuándo. Los dueños
// la ven completa; Finanzas, solo lo de dinero. Nadie la edita ni la borra.

export function BitacoraPage() {
  return (
    <MarcoAdmin seccion="bitacora">
      <Bitacora />
    </MarcoAdmin>
  )
}

function Bitacora() {
  const { client } = useAuth()
  const permisos = usePermisosEquipo()
  const [registros, setRegistros] = useState<Registro[]>()
  const [accion, setAccion] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    let vigente = true
    leerBitacora(client, { accion: accion || undefined }).then(
      (r) => vigente && setRegistros(r),
      () => vigente && setError(true),
    )
    return () => {
      vigente = false
    }
  }, [client, accion])

  return (
    <>
      <header className={b.encabezado}>
        <div>
          <h1>Bitácora</h1>
          <p className={b.atenuado}>
            {puede(permisos, 'ver_bitacora')
              ? 'Todo lo que hace el equipo queda aquí. Nadie lo puede editar ni borrar.'
              : 'Los cambios de dinero que hizo el equipo.'}
          </p>
        </div>
        <label className={s.filtro}>
          <span>Acción</span>
          <select value={accion} onChange={(e) => setAccion(e.target.value)}>
            <option value="">Todas</option>
            {Object.entries(ACCIONES).map(([clave, texto]) => (
              <option key={clave} value={clave}>
                {texto}
              </option>
            ))}
          </select>
        </label>
      </header>
      {error && <Alert type="error" title="No pudimos cargar la bitácora." />}
      {!registros ? (
        <div className={b.cargando} aria-busy="true" />
      ) : registros.length === 0 ? (
        <p className={b.vacio}>Todavía no hay nada anotado.</p>
      ) : (
        <ul className={b.lista}>
          {registros.map((r) => (
            <li key={r.id} className={s.registro}>
              <time dateTime={r.cuando}>{formatDateTime(r.cuando)}</time>
              <div className={b.datos}>
                <strong>{ACCIONES[r.accion] ?? r.accion}</strong>
                <span>
                  {r.nombre || r.correo || 'Sistema'}
                  {r.roles.length > 0 ? ` · ${nombreRoles(r.roles)}` : ''}
                </span>
                {detalle(r) && <span>{detalle(r)}</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

/** Lo más útil de cada cambio, en una línea. */
function detalle(r: Registro): string {
  const d = r.despues ?? {}
  const partes: string[] = []
  if (typeof d.correo === 'string') partes.push(d.correo)
  if (Array.isArray(d.roles)) partes.push(nombreRoles(d.roles as never))
  if (typeof d.status === 'string') partes.push(`Decisión: ${d.status}`)
  if (typeof d.comision === 'number')
    partes.push(`Comisión: ${Math.round(d.comision * 1000) / 10} %`)
  if (d.comision === null && r.accion === 'fijar_comision') partes.push('Volvió a la general')
  if (typeof d.motivo === 'string') partes.push(`Motivo: ${d.motivo}`)
  if (typeof d.nota === 'string') partes.push(`Nota: ${d.nota}`)
  return partes.join(' · ')
}
