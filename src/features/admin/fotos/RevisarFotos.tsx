import { useState } from 'react'
import { Link } from 'react-router'
import { VisorFotos } from '@/features/media'
import { Button } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import a from '../business/Admin.module.css'
import p from '../business/Permisos.module.css'
import {
  contarFotos as contar,
  type AvisoFotos as Aviso,
  type DecisionFotos as Decision,
  type LugarFotos as Lugar,
} from './api'
import s from './Fotos.module.css'

// RF-094 · Las fotos de un servicio y la decisión. La usan la cola de Fotos y la de Permisos.

export function RevisarFotos({
  negocio,
  lugar,
  aviso,
  alDecidir,
  alVolver,
}: {
  negocio: { negocio: string; nombre: string }
  lugar: Lugar
  aviso?: Aviso
  alDecidir: (ids: string[], decision: Decision, nota: string) => Promise<boolean>
  alVolver: () => void
}) {
  // Se guardan las que se desmarcan: todas empiezan marcadas.
  const [fuera, setFuera] = useState<string[]>([])
  const [viendo, setViendo] = useState<number>()
  const [decision, setDecision] = useState<Decision>('aprobado')
  const [nota, setNota] = useState('')
  const [enviando, setEnviando] = useState(false)
  const ids = lugar.fotos.map((f) => f.id).filter((id) => !fuera.includes(id))
  const rechaza = decision === 'rechazado'

  return (
    <div className={p.permiso}>
      <div className={p.detalle}>
        <button type="button" className={p.volver} onClick={alVolver}>
          Volver a la lista
        </button>
        <div className={p.titulo}>
          <h2>{lugar.nombre}</h2>
          <span>
            {ids.length} de {lugar.fotos.length} marcadas
          </span>
        </div>
        <p className={p.nota}>
          De <Link to={`/admin/negocios/${negocio.negocio}`}>{negocio.nombre}</Link>
        </p>
        <ul className={s.fotos}>
          {lugar.fotos.map((f, i) => (
            <li key={f.id}>
              <button
                type="button"
                className={s.ver}
                aria-label={`Ver foto ${i + 1} en grande`}
                onClick={() => setViendo(i)}
              >
                <img src={fotoChica(f.url)} alt="" loading="lazy" />
              </button>
              <label>
                <input
                  type="checkbox"
                  aria-label={`Foto ${i + 1}`}
                  checked={!fuera.includes(f.id)}
                  onChange={() =>
                    setFuera((x) =>
                      x.includes(f.id) ? x.filter((id) => id !== f.id) : [...x, f.id],
                    )
                  }
                />
                <span>
                  {f.seccion ?? 'Sin sección'}
                  {f.principal && <small> · Portada</small>}
                </span>
              </label>
            </li>
          ))}
        </ul>
        {viendo !== undefined && lugar.fotos[viendo] && (
          <VisorFotos fotos={lugar.fotos} inicio={viendo} alCerrar={() => setViendo(undefined)} />
        )}
      </div>

      <div className={p.decision}>
        <h3>Qué revisar</h3>
        <ul>
          <li>Son del servicio y se ven bien</li>
          <li>No traen teléfono, correo, redes ni enlaces</li>
          <li>No tienen nada ofensivo ni marcas de otra persona</li>
        </ul>
        <form
          onSubmit={(ev) => {
            ev.preventDefault()
            setEnviando(true)
            void alDecidir(ids, decision, nota).then((bien) => {
              setEnviando(false)
              if (!bien) return
              setFuera([])
              setNota('')
              setDecision('aprobado')
            })
          }}
        >
          <fieldset>
            <legend>Con las fotos marcadas</legend>
            <label>
              <input
                type="radio"
                name="decision"
                checked={!rechaza}
                onChange={() => setDecision('aprobado')}
              />
              <span>
                Aprobar
                <small>
                  {lugar.fotos[0]?.primera
                    ? 'Los clientes las ven cuando se publique el servicio.'
                    : 'Los clientes las ven al momento.'}
                </small>
              </span>
            </label>
            <label>
              <input
                type="radio"
                name="decision"
                checked={rechaza}
                onChange={() => setDecision('rechazado')}
              />
              <span>
                No aprobar
                <small>El proveedor recibe el motivo y puede subir otras.</small>
              </span>
            </label>
          </fieldset>
          {rechaza && (
            <label className={a.campoNota}>
              <span>¿Por qué no se aprueban?</span>
              <textarea
                rows={3}
                autoFocus
                placeholder="Ej. Traen un número de teléfono."
                maxLength={300}
                value={nota}
                onChange={(ev) => setNota(ev.target.value)}
              />
            </label>
          )}
          <Button
            type="submit"
            className={p.enviar}
            loading={enviando}
            disabled={ids.length === 0 || (rechaza && nota.trim().length < 5)}
          >
            {rechaza ? 'No aprobar' : 'Aprobar'} {contar(ids.length)}
          </Button>
          <p>Le avisamos al proveedor y queda en la bitácora.</p>
        </form>
        {aviso && (
          <p
            className={p.aviso}
            data-tipo={aviso.tipo}
            role={aviso.tipo === 'error' ? 'alert' : 'status'}
          >
            {aviso.texto}
          </p>
        )}
      </div>
    </div>
  )
}
