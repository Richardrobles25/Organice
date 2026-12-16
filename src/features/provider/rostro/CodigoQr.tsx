import { useMemo } from 'react'
import { encode } from 'uqr'

/** El enlace como código QR, dibujado aquí mismo (no se manda a ningún servicio). */
export function CodigoQr({ enlace, titulo }: { enlace: string; titulo: string }) {
  const { trazo, lado } = useMemo(() => {
    const { data, size } = encode(enlace, { ecc: 'M', border: 2 })
    const puntos = data.flatMap((fila, y) =>
      fila.flatMap((negro, x) => (negro ? [`M${x} ${y}h1v1h-1z`] : [])),
    )
    return { trazo: puntos.join(''), lado: size }
  }, [enlace])
  return (
    <svg viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label={titulo} shapeRendering="crispEdges">
      <path d={`M0 0h${lado}v${lado}H0z`} fill="#fff" />
      <path d={trazo} fill="#000" />
    </svg>
  )
}
