import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { DatosPermiso } from '@/features/provider/catalogo/DatosPermiso'
import { formatDate } from '@/shared/lib/formato'
import {
  comprobarPermiso,
  guardarDatosPermiso,
  type ComprobacionPermiso,
  type PermisoAdmin,
} from './api'
import { mismoNombre } from './comprobar'
import { EnlaceQr } from './EnlaceQr'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · Lo que el sistema compara solo de un permiso: vigencia, nombre, folio repetido
// en otro negocio y a dónde lleva su QR. En rojo, lo que no cuadra. Si el proveedor no escribió los
// datos, se capturan aquí leyendo el documento.

export function ComprobarPermiso({
  p,
  alComprobar,
}: {
  p: PermisoAdmin
  alComprobar: (c: ComprobacionPermiso) => void
}) {
  const { client } = useAuth()
  const [c, setC] = useState<ComprobacionPermiso>()
  const [falla, setFalla] = useState(false)
  const [editando, setEditando] = useState(false)

  useEffect(() => {
    let vigente = true
    comprobarPermiso(client, p.id).then(
      (r) => {
        if (!vigente) return
        setC(r)
        alComprobar(r)
      },
      () => vigente && setFalla(true),
    )
    return () => {
      vigente = false
    }
    // Una vez por permiso: la revisión monta este bloque de nuevo con cada uno.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, p.id])

  const coincide =
    c?.titular &&
    ((mismoNombre(c.titular, c.negocio) && 'Coincide con el negocio') ||
      (mismoNombre(c.titular, c.dueno) && 'Coincide con el dueño'))

  return (
    <section className={s.comprobar} aria-label="Comprobación">
      <div className={s.cabeza}>
        <h3>Comprobación</h3>
        {c?.titular && !editando && (
          <button type="button" className={s.enlace} onClick={() => setEditando(true)}>
            Corregir datos
          </button>
        )}
      </div>
      {falla && <p role="alert">No pudimos comprobar este permiso. Recarga la página.</p>}
      {c && (!c.titular || editando) && (
        <>
          {!c.titular && <p>El proveedor no escribió los datos. Cópialos del documento.</p>}
          <DatosPermiso
            inicial={c}
            boton="Comprobar"
            alGuardar={async (datos) => {
              const r = await guardarDatosPermiso(client, p.id, datos)
              setC(r)
              setEditando(false)
              alComprobar(r)
            }}
            alCancelar={c.titular ? () => setEditando(false) : undefined}
          />
        </>
      )}
      <dl>
        {c?.titular && !editando && (
          <>
            <div>
              <dt>Vigencia</dt>
              <dd className={c.vencido ? s.alerta : undefined}>
                {!c.vence
                  ? 'Sin fecha de vencimiento'
                  : `${c.vencido ? 'Venció el' : 'Vigente hasta el'} ${formatDate(c.vence)}`}
              </dd>
            </div>
            <div>
              <dt>A nombre de</dt>
              <dd>
                {c.titular}
                <small className={coincide ? undefined : s.alerta}>
                  {coincide ||
                    `No coincide con ${[c.negocio, c.dueno].filter(Boolean).join(' ni con ')}`}
                </small>
              </dd>
            </div>
            <div>
              <dt>Folio</dt>
              <dd>
                {c.folio ?? 'No trae'}
                {c.folio && (
                  <small className={c.repetido.length ? s.alerta : undefined}>
                    {c.repetido.length
                      ? `También lo usó ${c.repetido.join(', ')}`
                      : 'Ningún otro negocio lo usó'}
                  </small>
                )}
              </dd>
            </div>
          </>
        )}
        <div>
          <dt>Código QR</dt>
          <dd>
            <EnlaceQr ruta={p.ruta} />
          </dd>
        </div>
      </dl>
    </section>
  )
}
