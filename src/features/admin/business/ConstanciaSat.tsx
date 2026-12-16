import { useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '@/features/auth'
import { consultarSat, type RespuestaSat } from './api'
import { esConstanciaSat, mismoNombre } from './comprobar'
import { TextoQr } from './EnlaceQr'
import { useQr } from './usar-qr'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · La constancia fiscal se consulta sola en el SAT con el enlace de su QR. Si no
// trae QR o el SAT no contesta, quedan el enlace y las cajas (`aMano`) para compararla a mano.

export function ConstanciaSat({
  ruta,
  idNegocio,
  persona,
  negocio,
  dueno,
  aMano,
}: {
  ruta: string
  idNegocio: string
  persona: 'fisica' | 'moral'
  negocio: string
  dueno: string
  aMano: ReactNode
}) {
  const { client } = useAuth()
  const qr = useQr(ruta)
  const enlace = typeof qr === 'object' && qr.tipo === 'oficial' ? qr.url : ''
  const url = esConstanciaSat(enlace) ? enlace : ''
  const [sat, setSat] = useState<RespuestaSat | 'fallo'>()

  useEffect(() => {
    if (!url) return
    let vigente = true
    consultarSat(client, idNegocio, url)
      .then((r) => vigente && setSat(r))
      .catch(() => vigente && setSat('fallo'))
    return () => {
      vigente = false
    }
  }, [client, idNegocio, url])

  if (qr === 'leyendo') return <p aria-busy="true">Buscando el QR de la constancia…</p>
  if (url && !sat) return <p aria-busy="true">Consultando al SAT…</p>

  if (!url || sat === 'fallo' || !sat)
    return (
      <>
        {sat === 'fallo' && (
          <p role="status">El SAT no contestó. Abre la página o compara los datos a mano.</p>
        )}
        {aMano}
        <dl>
          <div>
            <dt>Código QR</dt>
            <dd>
              <TextoQr qr={qr} />
            </dd>
          </div>
        </dl>
      </>
    )

  if (!sat.encontrada)
    return (
      <div className={s.campo}>
        <p role="status" className={s.alerta}>
          El SAT no tiene una constancia con los datos de este QR
        </p>
        <AbrirSat url={url} />
      </div>
    )

  const activo = /^(re)?activ/i.test(sat.situacion)
  const tipoRfc = sat.rfc.length === 12 ? 'moral' : 'fisica'
  const igual = mismoNombre(sat.nombre, dueno)
    ? 'Coincide con el dueño'
    : mismoNombre(sat.nombre, negocio)
      ? 'Coincide con el negocio'
      : null

  return (
    <>
      <dl role="status" aria-label="Respuesta del SAT">
        <div>
          <dt>Nombre en el SAT</dt>
          <dd>{sat.nombre}</dd>
          <dd className={igual ? undefined : s.alerta}>
            {igual ??
              (persona === 'moral'
                ? `No coincide con ${negocio}. Puede ser su razón social: compárala con el acta`
                : `No coincide con ${[dueno, negocio].filter(Boolean).join(' ni con ')}`)}
          </dd>
        </div>
        <div>
          <dt>RFC</dt>
          <dd>{sat.rfc}</dd>
          {tipoRfc !== persona && (
            <dd className={s.alerta}>
              {tipoRfc === 'moral'
                ? 'Es de una empresa y el negocio se registró como persona física'
                : 'Es de una persona física y el negocio se registró como empresa'}
            </dd>
          )}
        </div>
        <div>
          <dt>Situación</dt>
          <dd className={activo ? undefined : s.alerta}>
            {sat.situacion.charAt(0) + sat.situacion.slice(1).toLowerCase()}
          </dd>
        </div>
      </dl>
      <p>Revisa que el nombre y el RFC sean los mismos que se ven en el documento.</p>
      <AbrirSat url={url} />
    </>
  )
}

const AbrirSat = ({ url }: { url: string }) => (
  <a href={url} target="_blank" rel="noopener noreferrer" className={s.enlace}>
    Abrir la página del SAT
  </a>
)
