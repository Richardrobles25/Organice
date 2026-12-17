import { useState } from 'react'
import { useAuth } from '@/features/auth'
import { VerDocumento } from '@/features/media'
import { Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { DOCUMENTOS } from '@/features/provider/registro/documentos'
import { limpiarRostros } from '@/features/provider/rostro/api'
import { revisarNegocio, type Decision, type NegocioRevision } from './api'
import { SE_COMPRUEBA } from './comprobar'
import { ComprobarDocumento } from './ComprobarDocumento'
import { PermisoFila } from './PermisoFila'
import { usePrepararVideo } from './preparar-video'
import { CompararRostro, VistaVideo } from './VideoRostro'
import s from './Admin.module.css'
import c from './Comprobar.module.css'

// Bloque B1 · RF-085 · Pestaña "Documentos y permisos" de un negocio: cada documento se marca "Bien"
// o "Por corregir" y se decide: aprobar, pedir correcciones o rechazar, con una nota que ve el
// proveedor. Abajo, los permisos que subió, por lugar.

type Marca = 'aprobado' | 'rechazado'

export function RevisarDocumentos({
  n,
  recargar,
  avisar,
}: {
  n: NegocioRevision
  recargar: () => Promise<void>
  avisar: (tipo: 'success' | 'error', texto: string) => void
}) {
  const { client } = useAuth()
  usePrepararVideo(n.documentos)
  const [cambios, setCambios] = useState<Record<string, Marca>>({})
  const [nota, setNota] = useState('')
  const [comprobando, setComprobando] = useState<string>()
  const [reabrir, setReabrir] = useState(false)
  const [enviando, setEnviando] = useState<Decision | null>(null)

  const marcas: Record<string, Marca> = Object.fromEntries(
    n.documentos.map((d) => [
      d.id,
      cambios[d.id] ?? (d.status === 'rechazado' ? 'rechazado' : 'aprobado'),
    ]),
  )
  const porCorregir = Object.values(marcas).filter((m) => m === 'rechazado').length
  // Los permisos de un lugar (licencia, Protección Civil) van con el nombre de sus servicios.
  const gruposPermisos = [...new Set(n.permisos.map((p) => p.lugar ?? ''))]
    .sort((a, b) => Number(!a) - Number(!b))
    .map((lugar) => ({
      lugar,
      titulo: !lugar
        ? 'Permisos sin lugar fijo'
        : n.servicios
            .filter((x) => x.lugar === lugar)
            .map((x) => x.nombre)
            .join(', ') || 'Lugar sin servicio',
      permisos: n.permisos.filter((p) => (p.lugar ?? '') === lugar),
    }))
  const aprobado = n.status === 'aprobado'

  async function decidir(decision: Decision) {
    if (decision !== 'aprobado' && nota.trim().length < 5)
      return avisar(
        'error',
        decision === 'rechazado'
          ? 'Escribe por qué se rechaza.'
          : 'Escribe qué tiene que corregir el proveedor.',
      )
    setEnviando(decision)
    try {
      await revisarNegocio(client, n.id, decision, nota, decision === 'falta_info' ? marcas : {})
      void limpiarRostros(client)
      setNota('')
      setReabrir(false)
      await recargar()
      setCambios({})
      avisar(
        'success',
        decision === 'aprobado'
          ? `Aprobaste ${n.nombre}. Le llegó el aviso con su bienvenida.`
          : decision === 'falta_info'
            ? 'Le pedimos las correcciones al proveedor.'
            : 'Se rechazó la solicitud y se avisó al proveedor.',
      )
    } catch (e) {
      avisar('error', (e as Error).message)
    } finally {
      setEnviando(null)
    }
  }

  return (
    <div className={s.principal}>
      <section className={s.tarjeta}>
        <h2>Documentos del negocio</h2>
        <p className={s.atenuado}>
          Ábrelos y revisa que se lean bien y coincidan con el nombre del dueño o de la empresa.
          Marca los que tenga que volver a subir.
        </p>
        {n.documentos.length === 0 && <p className={s.vacio}>Todavía no sube documentos.</p>}
        <ul className={s.documentos}>
          {n.documentos.map((d) => {
            const info = DOCUMENTOS[d.tipo as keyof typeof DOCUMENTOS]
            const esVideo = d.tipo === 'video_rostro'
            return (
              <li key={d.id}>
                <div className={s.datos}>
                  <strong>{info?.titulo ?? d.tipo}</strong>
                  <span>
                    {d.nombre ?? 'Documento'} · subido el {formatDate(d.subido)}
                  </span>
                </div>
                <div className={s.enlaces}>
                  {(esVideo || SE_COMPRUEBA.includes(d.tipo)) && (
                    <button
                      type="button"
                      className={s.enlace}
                      aria-label={`${esVideo ? 'Ver y comparar' : 'Comprobar'}: ${info?.titulo ?? d.tipo}`}
                      aria-expanded={comprobando === d.id}
                      onClick={() => setComprobando((x) => (x === d.id ? undefined : d.id))}
                    >
                      {esVideo ? 'Ver y comparar' : 'Comprobar'}
                    </button>
                  )}
                  {!esVideo && (
                    <VerDocumento
                      ruta={d.ruta}
                      titulo={info?.titulo ?? d.tipo}
                      nombre={d.nombre}
                      className={s.enlace}
                    />
                  )}
                </div>
                <div className={s.marca} role="radiogroup" aria-label={info?.titulo ?? d.tipo}>
                  {(['aprobado', 'rechazado'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={marcas[d.id] === m}
                      data-tipo={m}
                      onClick={() => setCambios((x) => ({ ...x, [d.id]: m }))}
                    >
                      {m === 'aprobado' ? 'Bien' : 'Por corregir'}
                    </button>
                  ))}
                </div>
                {comprobando === d.id && esVideo && (
                  <div className={`${c.panel} ${c.campos} ${c.conVideo}`}>
                    <VistaVideo ruta={d.ruta} />
                    <CompararRostro
                      documento={d.id}
                      ruta={d.ruta}
                      identificacion={n.documentos.find((x) => x.tipo === 'identificacion')?.ruta}
                    />
                  </div>
                )}
                {comprobando === d.id && !esVideo && (
                  <div className={c.panel}>
                    <ComprobarDocumento
                      tipo={d.tipo}
                      ruta={d.ruta}
                      idNegocio={n.id}
                      persona={n.tipoPersona}
                      negocio={n.nombre}
                      dueno={n.dueno}
                    />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {(!aprobado || porCorregir > 0) && (
        <section className={s.tarjeta}>
          <h2>{aprobado ? 'Pedir correcciones a un negocio aprobado' : 'Tu decisión'}</h2>
          {aprobado ? (
            <p className={s.alerta}>
              Mientras corrige y lo vuelves a aprobar, sus servicios dejan de verse y no puede
              entrar a su panel ni a sus reservas. Todavía no se le avisa.
            </p>
          ) : (
            porCorregir > 0 && (
              <p className={s.atenuado}>
                Todavía no se le avisa al proveedor: escribe la nota y pica “Pedir correcciones”.
              </p>
            )
          )}
          <label className={s.campoNota}>
            <span>Nota para el proveedor (para correcciones o rechazo)</span>
            <textarea
              rows={3}
              maxLength={500}
              value={nota}
              placeholder="Ej. La INE se ve borrosa; súbela otra vez por los dos lados."
              onChange={(e) => setNota(e.target.value)}
            />
          </label>
          <div className={s.acciones}>
            {!aprobado && (
              <button
                type="button"
                className={s.rechazar}
                disabled={!!enviando}
                onClick={() => void decidir('rechazado')}
              >
                Rechazar solicitud
              </button>
            )}
            {aprobado && (
              <label className={s.confirmar}>
                <input
                  type="checkbox"
                  checked={reabrir}
                  onChange={(e) => setReabrir(e.target.checked)}
                />
                Entiendo que deja de verse mientras corrige
              </label>
            )}
            {/* Con algo por corregir no se puede aprobar: queda solo "Pedir correcciones". */}
            <Button
              variant={porCorregir ? 'primary' : 'secondary'}
              loading={enviando === 'falta_info'}
              disabled={!!enviando || (aprobado && !reabrir)}
              onClick={() => void decidir('falta_info')}
            >
              Pedir correcciones{porCorregir ? ` (${porCorregir})` : ''}
            </Button>
            {!porCorregir && (
              <Button
                loading={enviando === 'aprobado'}
                disabled={!!enviando || !n.enviado}
                onClick={() => void decidir('aprobado')}
              >
                Aprobar negocio
              </Button>
            )}
          </div>
        </section>
      )}

      {gruposPermisos.length > 0 && (
        <section className={s.tarjeta}>
          <h2>Permisos de sus servicios</h2>
          {gruposPermisos.map((g) => (
            <div key={g.lugar} className={s.grupoServicio}>
              <div className={s.servicioCabeza}>
                <h3>
                  {g.titulo}
                  {g.lugar && <small>{g.lugar}</small>}
                </h3>
              </div>
              <ul>
                {g.permisos.map((p) => (
                  <PermisoFila
                    key={p.id}
                    p={p}
                    alCambiar={() => {
                      void recargar()
                    }}
                    alAviso={avisar}
                  />
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
