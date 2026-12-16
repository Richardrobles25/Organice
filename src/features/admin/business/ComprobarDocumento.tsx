import { useState } from 'react'
import { TextField } from '@/shared/components'
import { formatDate, todayIn } from '@/shared/lib/formato'
import { haceMeses, mismoNombre, revisarRfc } from './comprobar'
import { ConstanciaSat } from './ConstanciaSat'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · Comprobar los documentos de un negocio sin costo: se copia lo que dice el
// documento y se compara al momento; la INE y la constancia fiscal, además, en su página oficial.
// Nada de lo que se escribe aquí se guarda ni se manda: son datos sensibles. La constancia fiscal se
// consulta sola en el SAT (`ConstanciaSat`).

/** Consulta pública de vigencia del INE (pide captcha, lo resuelve la persona). */
const CONSULTA_INE = 'https://listanominal.ine.mx/scpln/'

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
  const [nombre, setNombre] = useState('')
  const [rfc, setRfc] = useState('')
  const [anio, setAnio] = useState('')
  const [fecha, setFecha] = useState('')
  const hoy = todayIn()

  let nombreOk: Resultado | null = null
  if (nombre.trim().length > 3) {
    const igual =
      (mismoNombre(nombre, dueno) && 'Coincide con el dueño') ||
      (tipo !== 'identificacion' && mismoNombre(nombre, negocio) && 'Coincide con el negocio')
    nombreOk = {
      bien: !!igual,
      texto:
        igual ||
        (tipo === 'identificacion'
          ? `No coincide con ${dueno || 'el dueño, que no puso su nombre'}`
          : persona === 'moral'
            ? `No coincide con ${negocio}. Puede ser su razón social: compárala con el acta`
            : `No coincide con ${[dueno, negocio].filter(Boolean).join(' ni con ')}`),
    }
  }
  const problemaRfc = rfc.trim().length >= 12 ? revisarRfc(rfc, persona) : null
  const limite = haceMeses(hoy, 3)

  const campoNombre = (
    <Campo resultado={nombreOk}>
      <TextField
        label="Nombre en el documento"
        value={nombre}
        maxLength={160}
        autoComplete="off"
        placeholder="Cópialo como viene"
        onChange={(e) => setNombre(e.target.value)}
      />
    </Campo>
  )

  return (
    <div className={s.campos}>
      {tipo === 'identificacion' && (
        <>
          {campoNombre}
          <Campo
            resultado={
              anio.length === 4
                ? Number(anio) >= Number(hoy.slice(0, 4))
                  ? { bien: true, texto: 'Sigue vigente' }
                  : { bien: false, texto: 'Ya venció' }
                : null
            }
          >
            <TextField
              label="Año en que vence"
              value={anio}
              inputMode="numeric"
              maxLength={4}
              autoComplete="off"
              placeholder={`Ej. ${Number(hoy.slice(0, 4)) + 4}`}
              onChange={(e) => setAnio(e.target.value.replace(/\D/g, ''))}
            />
          </Campo>
          <p>Si es una INE, escribe sus números en la consulta oficial y mira si está vigente.</p>
          <a href={CONSULTA_INE} target="_blank" rel="noopener noreferrer" className={s.enlace}>
            Abrir la consulta del INE
          </a>
        </>
      )}
      {tipo === 'constancia_fiscal' && (
        <ConstanciaSat
          ruta={ruta}
          idNegocio={idNegocio}
          persona={persona}
          negocio={negocio}
          dueno={dueno}
          aMano={
            <>
              <Campo
                resultado={
                  rfc.trim().length < 12
                    ? null
                    : problemaRfc
                      ? { bien: false, texto: problemaRfc }
                      : {
                          bien: true,
                          texto: 'Está bien escrito. Compáralo con el de la página del SAT',
                        }
                }
              >
                <TextField
                  label="RFC"
                  value={rfc}
                  maxLength={16}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="Escríbelo o pégalo"
                  onChange={(e) => setRfc(e.target.value.toUpperCase())}
                />
              </Campo>
              {campoNombre}
            </>
          }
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
      <p>Es solo para comparar: no guardamos estos datos.</p>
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
