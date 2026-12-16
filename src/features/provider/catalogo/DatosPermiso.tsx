import { useState } from 'react'
import { Button, Checkbox, TextField } from '@/shared/components'
import type { DatosDePermiso } from './api'
import s from './DatosPermiso.module.css'

// Bloque B1 · RF-062 y RF-085 · Lo que dice un permiso: folio, a nombre de quién está y cuándo vence.
// Lo llena el proveedor al subirlo y, si falta, el equipo al revisarlo. Va dentro de otros
// formularios, por eso no es un <form>.

export function DatosPermiso({
  inicial,
  minimo,
  boton = 'Guardar datos',
  alGuardar,
  alCancelar,
}: {
  inicial?: Partial<DatosDePermiso>
  /** Primer día que se acepta como vencimiento (el proveedor no manda algo vencido). */
  minimo?: string
  boton?: string
  /** Si falla, lanza un error con el mensaje que se muestra. */
  alGuardar: (datos: DatosDePermiso) => Promise<void>
  alCancelar?: () => void
}) {
  const [folio, setFolio] = useState(inicial?.folio ?? '')
  const [titular, setTitular] = useState(inicial?.titular ?? '')
  const [vence, setVence] = useState(inicial?.vence ?? '')
  const [sinVencer, setSinVencer] = useState(!!inicial?.titular && !inicial.vence)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()

  async function guardar() {
    if (titular.trim().length < 2) return setError('Escribe a nombre de quién está el permiso.')
    if (!sinVencer && !vence) return setError('Pon cuándo vence o marca que no vence.')
    if (!sinVencer && minimo && vence < minimo)
      return setError('Este permiso ya venció. Sube el vigente.')
    setError(undefined)
    setGuardando(true)
    try {
      await alGuardar({
        folio: folio.trim() || null,
        titular: titular.trim(),
        vence: sinVencer ? null : vence,
      })
    } catch (err) {
      const m = (err as { message?: string }).message
      setError(m ? `${m.replace(/\.$/, '')}.` : 'No pudimos guardar los datos.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className={s.datos} role="group" aria-label="Datos del permiso">
      <div className={s.campos}>
        <TextField
          label="Folio o número"
          value={folio}
          maxLength={60}
          placeholder="Vacío si no trae"
          autoComplete="off"
          onChange={(e) => setFolio(e.target.value)}
        />
        <TextField
          label="A nombre de"
          value={titular}
          maxLength={160}
          placeholder="Como viene en el documento"
          autoComplete="off"
          onChange={(e) => setTitular(e.target.value)}
        />
        <TextField
          label="Vence el"
          type="date"
          value={sinVencer ? '' : vence}
          min={minimo}
          disabled={sinVencer}
          onChange={(e) => setVence(e.target.value)}
        />
      </div>
      <Checkbox checked={sinVencer} onChange={(e) => setSinVencer(e.target.checked)}>
        No tiene fecha de vencimiento
      </Checkbox>
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
      <div className={s.acciones}>
        <Button variant="secondary" loading={guardando} onClick={() => void guardar()}>
          {boton}
        </Button>
        {alCancelar && (
          <button type="button" disabled={guardando} onClick={alCancelar}>
            Cancelar
          </button>
        )}
      </div>
    </div>
  )
}
