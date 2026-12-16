import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { formatDate, todayIn } from '@/shared/lib/formato'
import { casiMismoNombre } from './comprobar'
import { noCuadra, type DatosIne } from './datos-ine'
import s from './IneLeida.module.css'
import c from './Comprobar.module.css'

// Bloque B1 · RF-085 · Los datos de la identificación, leídos de la foto, listos para copiarse en la
// consulta del INE. Se lee en esta computadora y no se guarda ni se manda nada. Es una sugerencia:
// cada cuadro se puede corregir antes de copiarlo.

/** Consulta pública de vigencia del INE (pide captcha, lo resuelve la persona). */
const CONSULTA_INE = 'https://listanominal.ine.mx/scpln/'

/** Consulta oficial y gratuita de la CURP: contesta con el nombre completo (también pide captcha). */
const CONSULTA_CURP = 'https://www.gob.mx/curp/'

type Campo = 'cic' | 'identificador' | 'ocr' | 'clave' | 'emision' | 'curp'

const CAMPOS: Record<Campo, { nombre: string; largo: number }> = {
  cic: { nombre: 'CIC', largo: 9 },
  identificador: { nombre: 'Identificador del ciudadano', largo: 9 },
  ocr: { nombre: 'OCR', largo: 13 },
  clave: { nombre: 'Clave de elector', largo: 18 },
  emision: { nombre: 'Número de emisión', largo: 2 },
  curp: { nombre: 'CURP', largo: 18 },
}

/** Lo que pide la consulta del INE según el modelo de la credencial. */
function queCampos(d: DatosIne | null): Campo[] {
  if (d?.documento === 'pasaporte') return []
  if (d?.documento === 'ine_anterior') return ['clave', 'emision', 'ocr']
  // Las del modelo D (de 2013 a 2014, venció a más tardar en 2024) piden el OCR en vez del identificador.
  if (d?.vence && d.vence < '2025') return ['cic', 'identificador', 'ocr', 'clave']
  return ['cic', 'identificador', 'clave']
}

type Estado = { paso: 'leyendo' } | { paso: 'falla' } | { paso: 'listo'; datos: DatosIne | null }

export function IneLeida({ ruta, dueno }: { ruta: string; dueno: string }) {
  const { client } = useAuth()
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState<Estado>({ paso: 'leyendo' })
  const [textos, setTextos] = useState<Partial<Record<Campo, string>>>({})

  useEffect(() => {
    let vigente = true
    async function leer() {
      const [{ leerIne }, { data, error }] = await Promise.all([
        import('./leer-ine'),
        client.storage.from('privado').download(ruta),
      ])
      if (error || !data) throw error ?? new Error('archivo')
      const datos = await leerIne(data)
      if (!vigente) return
      setTextos(datos ?? {})
      setEstado({ paso: 'listo', datos })
    }
    leer().catch(() => vigente && setEstado({ paso: 'falla' }))
    return () => {
      vigente = false
    }
  }, [client, ruta, intento])

  // Al salir de la revisión se libera la memoria del lector.
  useEffect(() => () => void import('./leer-ine').then((m) => m.soltarLector()), [])

  const datos = estado.paso === 'listo' ? estado.datos : null
  const campos = queCampos(datos)
  const faltan = campos.some((k) => !textos[k])
  const avisos = noCuadra({
    curp: (textos.curp ?? '').trim(),
    clave: (textos.clave ?? '').trim(),
    nombre: datos?.nombre ?? '',
  })

  return (
    <>
      {estado.paso === 'leyendo' && (
        <p role="status" aria-busy="true">
          Leyendo la identificación…
        </p>
      )}
      {estado.paso !== 'leyendo' && (
        <>
          {datos && <Comparado datos={datos} dueno={dueno} />}
          {campos.length > 0 && (
            <div className={s.lista}>
              {campos.map((k) => (
                <Copiable
                  key={k}
                  {...CAMPOS[k]}
                  valor={textos[k] ?? ''}
                  alCambiar={(v) => setTextos((t) => ({ ...t, [k]: v }))}
                />
              ))}
            </div>
          )}
          <p role="status">
            {estado.paso === 'falla'
              ? 'No pudimos leer la imagen. Escribe los números tú.'
              : datos?.documento === 'pasaporte'
                ? 'Es un pasaporte: no se consulta en el INE.'
                : datos?.documento === 'ine_anterior'
                  ? 'Parece un modelo anterior (A, B o C), que ya no es vigente. Confírmalo con la foto.'
                  : faltan
                    ? 'No se alcanzó a leer todo. Puede verse borrosa o faltar la vuelta.'
                    : datos?.seguro
                      ? 'Los dígitos de control cuadran. Dales una mirada antes de copiarlos.'
                      : 'Compáralos con la foto antes de copiarlos: algún número puede estar mal leído.'}
          </p>
          {estado.paso === 'falla' && (
            <button
              type="button"
              className={c.enlace}
              onClick={() => {
                setEstado({ paso: 'leyendo' })
                setIntento((n) => n + 1)
              }}
            >
              Leer otra vez
            </button>
          )}
        </>
      )}
      {datos?.documento !== 'pasaporte' && (
        <a href={CONSULTA_INE} target="_blank" rel="noopener noreferrer" className={c.enlace}>
          Abrir la consulta del INE
        </a>
      )}
      {estado.paso !== 'leyendo' && (
        <>
          {datos?.documento !== 'pasaporte' && (
            <p>La clave de elector que conteste el INE debe ser igual a la de arriba.</p>
          )}
          <div className={s.lista}>
            <Copiable
              {...CAMPOS.curp}
              valor={textos.curp ?? ''}
              alCambiar={(v) => setTextos((t) => ({ ...t, curp: v }))}
            />
          </div>
          {avisos.map((t) => (
            <p key={t} className={c.alerta}>
              {t}
            </p>
          ))}
          <p>La consulta contesta con el nombre completo: debe ser el de la identificación.</p>
          <a href={CONSULTA_CURP} target="_blank" rel="noopener noreferrer" className={c.enlace}>
            Abrir la consulta de la CURP
          </a>
        </>
      )}
    </>
  )
}

function Comparado({ datos, dueno }: { datos: DatosIne; dueno: string }) {
  const igual = casiMismoNombre(datos.nombre, dueno)
  const vigente = datos.vence >= todayIn()
  return (
    <dl>
      <div>
        <dt>Nombre</dt>
        <dd>{datos.nombre || 'No se alcanzó a leer'}</dd>
        {datos.nombre && (
          <dd className={igual ? undefined : c.alerta}>
            {igual
              ? 'Coincide con el dueño'
              : `No coincide con ${dueno || 'el dueño, que no puso su nombre'}. Revísalo en la foto`}
          </dd>
        )}
      </div>
      <div>
        <dt>Vence</dt>
        <dd>{datos.vence ? formatDate(datos.vence) : 'No se alcanzó a leer'}</dd>
        {datos.vence && (
          <dd className={vigente ? undefined : c.alerta}>
            {vigente ? 'Sigue vigente' : 'Ya venció'}
          </dd>
        )}
      </div>
    </dl>
  )
}

function Copiable({
  nombre,
  largo,
  valor,
  alCambiar,
}: {
  nombre: string
  largo: number
  valor: string
  alCambiar: (v: string) => void
}) {
  const [copiado, setCopiado] = useState(false)
  useEffect(() => {
    if (!copiado) return
    const t = setTimeout(() => setCopiado(false), 2000)
    return () => clearTimeout(t)
  }, [copiado])
  return (
    <label className={s.campo}>
      <span>{nombre}</span>
      <span className={s.caja}>
        <input
          value={valor}
          maxLength={largo}
          autoComplete="off"
          spellCheck={false}
          placeholder={`${largo} ${largo === 18 ? 'caracteres' : 'números'}`}
          onChange={(e) => alCambiar(e.target.value.toUpperCase())}
        />
        <button
          type="button"
          disabled={!valor}
          aria-label={`Copiar ${nombre}`}
          onClick={() =>
            void navigator.clipboard.writeText(valor.trim()).then(
              () => setCopiado(true),
              () => {},
            )
          }
        >
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </span>
    </label>
  )
}
