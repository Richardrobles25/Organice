import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { MarcoAdmin } from '../business/MarcoAdmin'
import b from '../business/Admin.module.css'
import { ACCIONES, leerBitacora, nombreRoles, puede, type Registro } from './api'
import { usePermisosEquipo } from './usePanel'
import { Paginacion } from './Paginacion'
import { usePaginas } from './paginas'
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
  const [elegido, setElegido] = useState<string>()
  const paginas = usePaginas(registros, 10)
  const sel = registros?.find((r) => r.id === elegido) ?? paginas.visibles[0]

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
        <div className={s.bitacora}>
          <div className={s.bloque}>
            <Paginacion paginas={paginas} nombre="registros">
              <h2>Registros</h2>
            </Paginacion>
            <ul className={b.lista}>
              {paginas.visibles.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className={s.registro}
                    aria-pressed={r.id === sel?.id}
                    onClick={() => setElegido(r.id)}
                  >
                    <time dateTime={r.cuando}>{formatDateTime(r.cuando)}</time>
                    <div className={b.datos}>
                      <strong>{ACCIONES[r.accion] ?? r.accion}</strong>
                      <span>
                        {r.nombre || r.correo || 'Sistema'}
                        {r.roles.length > 0 ? ` · ${nombreRoles(r.roles)}` : ''}
                      </span>
                      {detalle(r) && <span>{detalle(r)}</span>}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          {sel && <AntesDespues r={sel} />}
        </div>
      )}
    </>
  )
}

/** El registro elegido con el antes y el después de cada campo que cambió. */
function AntesDespues({ r }: { r: Registro }) {
  const campos = [...new Set([...Object.keys(r.antes ?? {}), ...Object.keys(r.despues ?? {})])]
  const texto = (v: unknown) =>
    v === null || v === undefined ? '·' : typeof v === 'object' ? JSON.stringify(v) : String(v)
  return (
    <aside className={s.tarjetaPanel} aria-label="Antes y después">
      <h2 className={s.etiquetaPanel}>{ACCIONES[r.accion] ?? r.accion}</h2>
      <p className={b.atenuado}>
        {r.nombre || r.correo || 'Sistema'}
        {r.roles.length ? ` · ${nombreRoles(r.roles)}` : ''} · {formatDateTime(r.cuando)}
      </p>
      {campos.length === 0 ? (
        <p className={b.atenuado}>Este registro no guarda cambios de campos.</p>
      ) : (
        <>
          <div className={s.cambio}>
            <strong>Campo</strong>
            <strong>Antes</strong>
            <strong>Después</strong>
          </div>
          {campos.map((c) => (
            <div key={c} className={s.cambio}>
              <span>{c}</span>
              <span>{texto(r.antes?.[c])}</span>
              <span>{texto(r.despues?.[c])}</span>
            </div>
          ))}
        </>
      )}
      <p className={b.atenuado}>Nadie puede editar ni borrar este registro.</p>
    </aside>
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
