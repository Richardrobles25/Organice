import { useRef, useState } from 'react'
import { useAuth } from '@/features/auth'
import { VisorDocumento } from '@/features/media'
import { Button } from '@/shared/components'
import { revisarPermiso, type PermisoAdmin } from './api'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Revisar muchos permisos de corrido: se ve el documento en grande, se decide ahí
// mismo y se pasa solo al siguiente, sin volver a la lista.

export function RevisionSeguida({
  cola,
  alDecidir,
  alCerrar,
}: {
  /** Los permisos por revisar, en orden. Se queda fija mientras la ventana está abierta. */
  cola: PermisoAdmin[]
  alDecidir: (p: PermisoAdmin) => void
  /** Al cerrar o al terminar, con cuántos se decidieron. */
  alCerrar: (decididos: number) => void
}) {
  const { client } = useAuth()
  const [i, setI] = useState(0)
  const [decididos, setDecididos] = useState(0)
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string>()
  const barra = useRef<HTMLDivElement>(null)
  const p = cola[i]

  function siguiente(hechos: number) {
    setCorrigiendo(false)
    setNota('')
    setError(undefined)
    if (i + 1 >= cola.length) return alCerrar(hechos)
    setI(i + 1)
    // Los botones cambian con cada documento: el foco se queda en la barra.
    barra.current?.focus()
  }

  async function decidir(decision: 'aprobado' | 'correcciones') {
    setEnviando(true)
    setError(undefined)
    try {
      await revisarPermiso(client, p.id, decision, nota)
      alDecidir(p)
      setDecididos(decididos + 1)
      siguiente(decididos + 1)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <VisorDocumento
      ruta={p.ruta}
      titulo={`Documento ${i + 1} de ${cola.length}`}
      nombre={p.archivo}
      alCerrar={() => alCerrar(decididos)}
      pie={
        <div ref={barra} className={s.barraRevision} tabIndex={-1}>
          <div className={s.datos}>
            <strong>{p.requisito}</strong>
            <span>{[p.nombreNegocio, p.servicios].filter(Boolean).join(' · ')}</span>
            <span>
              {[p.obligatorio ? 'Obligatorio' : 'Opcional', p.emisor, p.lugar]
                .filter(Boolean)
                .join(' · ')}
            </span>
            {error && <span role="alert">{error}</span>}
          </div>
          {corrigiendo ? (
            <div className={s.corregir}>
              <label>
                <span>¿Qué tiene que corregir?</span>
                <textarea
                  rows={2}
                  autoFocus
                  value={nota}
                  maxLength={300}
                  placeholder="Ej. La licencia está vencida; sube la vigente."
                  onChange={(e) => setNota(e.target.value)}
                  onKeyDown={(e) => {
                    // Escape cancela la nota; no cierra la ventana.
                    if (e.key !== 'Escape') return
                    e.stopPropagation()
                    setCorrigiendo(false)
                  }}
                />
              </label>
              <div className={s.acciones}>
                <button type="button" className={s.enlace} onClick={() => setCorrigiendo(false)}>
                  Cancelar
                </button>
                <Button
                  loading={enviando}
                  disabled={nota.trim().length < 5}
                  onClick={() => void decidir('correcciones')}
                >
                  Enviar al proveedor
                </Button>
              </div>
            </div>
          ) : (
            <div className={s.acciones}>
              <button
                type="button"
                className={s.enlace}
                disabled={enviando}
                onClick={() => siguiente(decididos)}
              >
                {i + 1 < cola.length ? 'Dejar para después' : 'Terminar'}
              </button>
              <Button variant="secondary" disabled={enviando} onClick={() => setCorrigiendo(true)}>
                Pedir corrección
              </Button>
              <Button loading={enviando} onClick={() => void decidir('aprobado')}>
                Aprobar
              </Button>
            </div>
          )}
        </div>
      }
    />
  )
}
