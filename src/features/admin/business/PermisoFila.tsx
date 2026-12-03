import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { abrirDocumento, revisarPermiso, type PermisoAdmin } from './api'
import s from './Admin.module.css'

// Bloque B1 · RF-085 · Un permiso por revisar: ver el documento, aprobarlo o pedir corrección con
// una nota. Al aprobar el último obligatorio, el servicio se publica solo.

const ESTADO_PERMISO: Record<PermisoAdmin['status'], string> = {
  en_revision: 'Por revisar',
  aprobado: 'Aprobado',
  correcciones: 'Pidió corrección',
}

export function PermisoFila({
  p,
  conNegocio = false,
  alCambiar,
  alAviso,
}: {
  p: PermisoAdmin
  /** En la lista general se muestra a qué negocio y servicios pertenece. */
  conNegocio?: boolean
  alCambiar: () => void
  alAviso: (tipo: 'success' | 'error', texto: string) => void
}) {
  const { client } = useAuth()
  const [corrigiendo, setCorrigiendo] = useState(false)
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function decidir(decision: 'aprobado' | 'correcciones') {
    setEnviando(true)
    try {
      await revisarPermiso(client, p.id, decision, nota)
      alAviso(
        'success',
        decision === 'aprobado'
          ? `Aprobaste "${p.requisito}".`
          : `Le pedimos corregir "${p.requisito}".`,
      )
      setCorrigiendo(false)
      setNota('')
      alCambiar()
    } catch (e) {
      alAviso('error', (e as Error).message)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <li className={s.permiso}>
      <div className={s.permisoCabeza}>
        <div className={s.datos}>
          <strong>{p.requisito}</strong>
          <span>
            {[p.obligatorio ? 'Obligatorio' : 'Opcional', p.emisor, p.lugar]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {conNegocio && (
            <span>
              <Link to={`/admin/negocios/${p.negocio}`}>{p.nombreNegocio}</Link>
              {p.servicios ? ` · ${p.servicios}` : ''}
            </span>
          )}
          <span>
            {p.archivo ?? 'Documento'} · subido el {formatDate(p.subido)}
          </span>
        </div>
        <span className={s.estado} data-estado={p.status}>
          {ESTADO_PERMISO[p.status]}
        </span>
      </div>
      {p.nota && p.status === 'correcciones' && <p className={s.notaPrevia}>Nota: {p.nota}</p>}
      <div className={s.acciones}>
        <button
          type="button"
          className={s.enlace}
          onClick={() => void abrirDocumento(client, p.ruta, (t) => alAviso('error', t))}
        >
          Ver documento
        </button>
        {p.status === 'en_revision' && !corrigiendo && (
          <>
            <Button variant="secondary" disabled={enviando} onClick={() => setCorrigiendo(true)}>
              Pedir corrección
            </Button>
            <Button loading={enviando} onClick={() => void decidir('aprobado')}>
              Aprobar
            </Button>
          </>
        )}
      </div>
      {corrigiendo && (
        <div className={s.corregir}>
          <label>
            <span>¿Qué tiene que corregir?</span>
            <textarea
              rows={2}
              value={nota}
              maxLength={300}
              placeholder="Ej. La licencia está vencida; sube la vigente."
              onChange={(e) => setNota(e.target.value)}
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
      )}
    </li>
  )
}
