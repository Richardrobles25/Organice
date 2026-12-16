import { useState } from 'react'
import { TextField } from '@/shared/components'
import { revisarRfc } from './comprobar'
import { EnlaceQr } from './EnlaceQr'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · Comprobar la identificación y la constancia fiscal de un negocio en las páginas
// oficiales, sin costo. Nada de lo que se escribe aquí se guarda ni se manda: son datos sensibles.

/** Consulta pública de vigencia del INE (pide captcha, lo resuelve la persona). */
const CONSULTA_INE = 'https://listanominal.ine.mx/scpln/'

export function ComprobarDocumento({
  tipo,
  ruta,
  persona,
}: {
  tipo: string
  ruta: string
  persona: 'fisica' | 'moral'
}) {
  const [rfc, setRfc] = useState('')
  if (tipo === 'identificacion')
    return (
      <div className={s.panel}>
        <p>
          Si es una INE, escribe sus números en la consulta oficial: ahí sale si está vigente. Un
          pasaporte no aparece en esa página.
        </p>
        <a href={CONSULTA_INE} target="_blank" rel="noopener noreferrer" className={s.enlace}>
          Abrir la consulta del INE
        </a>
      </div>
    )

  const problema = rfc.trim().length >= 12 ? revisarRfc(rfc, persona) : null
  return (
    <div className={s.panel}>
      <dl>
        <div>
          <dt>Código QR</dt>
          <dd>
            <EnlaceQr ruta={ruta} />
          </dd>
        </div>
      </dl>
      <div className={s.rfc}>
        <TextField
          label="RFC del documento"
          value={rfc}
          maxLength={16}
          autoComplete="off"
          spellCheck={false}
          placeholder="Escríbelo o pégalo"
          error={problema ?? undefined}
          onChange={(e) => setRfc(e.target.value.toUpperCase())}
        />
        {rfc.trim().length >= 12 && !problema && (
          <p role="status">Está bien escrito. Compáralo con el que muestra la página del SAT.</p>
        )}
        <p>No guardamos este dato.</p>
      </div>
    </div>
  )
}
