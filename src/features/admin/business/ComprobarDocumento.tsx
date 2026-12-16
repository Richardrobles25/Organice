import { useState } from 'react'
import { TextField } from '@/shared/components'
import { formatDate, todayIn } from '@/shared/lib/formato'
import { haceMeses } from './comprobar'
import { ConstanciaSat } from './ConstanciaSat'
import { IneLeida } from './IneLeida'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · Comprobar los documentos de un negocio sin costo. La INE se lee sola de la foto
// (`IneLeida`) para copiar sus números en la página del INE, y la constancia fiscal se consulta sola en
// el SAT (`ConstanciaSat`). Nada de lo que se lee o escribe aquí se guarda: son datos sensibles.

type Resultado = { bien: boolean; texto: string }

export function ComprobarDocumento({
  tipo,
  ruta,
  idNegocio,
  persona,
  negocio,
  dueno,
}: {
  tipo: string
  ruta: string
  idNegocio: string
  persona: 'fisica' | 'moral'
  negocio: string
  dueno: string
}) {
  const [fecha, setFecha] = useState('')
  const hoy = todayIn()

  const limite = haceMeses(hoy, 3)

  return (
    <div className={s.campos}>
      {tipo === 'identificacion' && <IneLeida ruta={ruta} dueno={dueno} />}
      {tipo === 'constancia_fiscal' && (
        <ConstanciaSat
          ruta={ruta}
          idNegocio={idNegocio}
          persona={persona}
          negocio={negocio}
          dueno={dueno}
        />
      )}
      {tipo === 'comprobante_domicilio' && (
        <Campo
          resultado={
            !fecha
              ? null
              : fecha > hoy
                ? { bien: false, texto: 'Esa fecha todavía no llega' }
                : fecha < limite
                  ? {
                      bien: false,
                      texto: `Tiene más de 3 meses: debe ser del ${formatDate(limite)} en adelante`,
                    }
                  : { bien: true, texto: 'Tiene menos de 3 meses' }
          }
        >
          <TextField
            label="Fecha del comprobante"
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
          />
        </Campo>
      )}
      <p>Es solo para comparar: no guardamos nada de esto.</p>
    </div>
  )
}

function Campo({
  resultado,
  children,
}: {
  resultado: Resultado | null
  children: React.ReactNode
}) {
  return (
    <div className={s.campo}>
      {children}
      {resultado && (
        <p role="status" className={resultado.bien ? s.bien : s.alerta}>
          {resultado.texto}
        </p>
      )}
    </div>
  )
}
