import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@/features/auth'
import { Button, TextField } from '@/shared/components'
import { consultarSat, type RespuestaSat } from './api'
import { direccionConstancia, esConstanciaSat, mismoNombre, revisarRfc } from './comprobar'
import { useQr } from './usar-qr'
import s from './ConstanciaSat.module.css'

// Bloque B1 · RF-085 · La constancia fiscal se consulta sola en el SAT con su QR. Si el QR no se lee,
// se copian el idCIF y el RFC del documento (los mismos dos datos que lleva el QR) y se verifica.

type Consulta = { url: string; intento: number }
type Dato = { titulo: string; valor: string; bien: boolean; estado: string; detalle?: string }

export function ConstanciaSat({
  ruta,
  idNegocio,
  persona,
  negocio,
  dueno,
}: {
  ruta: string
  idNegocio: string
  persona: 'fisica' | 'moral'
  negocio: string
  dueno: string
}) {
  const { client } = useAuth()
  const qr = useQr(ruta)
  const [aMano, setAMano] = useState<Consulta>()
  const [escribir, setEscribir] = useState(false)
  const [respuesta, setRespuesta] = useState<{ de: string; sat: RespuestaSat | 'fallo' }>()

  const delQr = typeof qr === 'object' && qr.tipo === 'oficial' && esConstanciaSat(qr.url)
  const url = aMano?.url ?? (delQr ? qr.url : '')
  const clave = `${url} ${aMano?.intento ?? 0}`

  useEffect(() => {
    if (!url) return
    let vigente = true
    consultarSat(client, idNegocio, url)
      .then((sat) => vigente && setRespuesta({ de: clave, sat }))
      .catch(() => vigente && setRespuesta({ de: clave, sat: 'fallo' }))
    return () => {
      vigente = false
    }
  }, [client, idNegocio, url, clave])

  if (qr === 'leyendo' && !aMano)
    return (
      <p className={s.espera} aria-busy="true">
        Buscando el código QR…
      </p>
    )

  const sat = respuesta?.de === clave ? respuesta.sat : undefined
  const consultando = !!url && !sat
  const encontrada = typeof sat === 'object' && sat.encontrada ? sat : null

  let motivo = ''
  if (sat === 'fallo') motivo = 'El SAT no contestó. Inténtalo otra vez en un momento.'
  else if (sat && !encontrada)
    motivo = aMano
      ? 'El SAT no encontró esos datos. Revisa que estén copiados igual que en el documento.'
      : 'El SAT no encontró los datos de este QR. Puede ser una constancia alterada.'
  else if (!url && typeof qr === 'object' && qr.tipo === 'ajeno')
    motivo = `El QR lleva a ${qr.sitio}, que no es la página del SAT.`

  const formulario = !consultando || aMano ? !encontrada || escribir : false

  return (
    <div className={s.sat}>
      {consultando && !aMano && (
        <p className={s.espera} aria-busy="true">
          Consultando al SAT…
        </p>
      )}
      {motivo && (
        <p role="status" className={s.motivo} data-mal={sat !== 'fallo' || undefined}>
          {motivo}
        </p>
      )}
      {encontrada && (
        <Resultado
          datos={comparar(encontrada, persona, negocio, dueno)}
          url={url}
          alEscribir={escribir ? undefined : () => setEscribir(true)}
        />
      )}
      {formulario && (
        <FormaAMano
          persona={persona}
          explicar={!motivo && !escribir}
          consultando={consultando}
          alVerificar={(direccion) => {
            setEscribir(false)
            setAMano((a) => ({ url: direccion, intento: (a?.intento ?? 0) + 1 }))
          }}
        />
      )}
      {motivo && url && (
        <a href={url} target="_blank" rel="noopener noreferrer" className={s.enlace}>
          Abrir la página del SAT
        </a>
      )}
    </div>
  )
}

function comparar(
  sat: { rfc: string; nombre: string; situacion: string },
  persona: 'fisica' | 'moral',
  negocio: string,
  dueno: string,
): Dato[] {
  const igual = mismoNombre(sat.nombre, dueno) || mismoNombre(sat.nombre, negocio)
  const tipoRfc = sat.rfc.length === 12 ? 'moral' : 'fisica'
  const activo = /^(re)?activ/i.test(sat.situacion)
  return [
    {
      titulo: 'Nombre',
      valor: sat.nombre,
      bien: igual,
      estado: igual ? 'Coincide' : 'No coincide',
      detalle: igual
        ? undefined
        : persona === 'moral'
          ? `El negocio se llama ${negocio}. Si es su razón social, debe venir en el acta.`
          : `El dueño es ${dueno || 'una cuenta sin nombre'} y el negocio, ${negocio}.`,
    },
    {
      titulo: 'RFC',
      valor: sat.rfc,
      bien: tipoRfc === persona,
      estado: tipoRfc === 'moral' ? 'De empresa' : 'De persona física',
      detalle:
        tipoRfc === persona
          ? undefined
          : `El negocio se registró como ${persona === 'moral' ? 'empresa' : 'persona física'}.`,
    },
    {
      titulo: 'Situación',
      valor: sat.situacion.charAt(0) + sat.situacion.slice(1).toLowerCase(),
      bien: activo,
      estado: activo ? 'En regla' : 'No está activo',
    },
  ]
}

function Resultado({
  datos,
  url,
  alEscribir,
}: {
  datos: Dato[]
  url: string
  alEscribir?: () => void
}) {
  const mal = datos.filter((d) => !d.bien).length
  return (
    <section className={s.tarjeta} aria-label="Respuesta del SAT">
      <header role="status" data-mal={mal > 0 || undefined}>
        <span>Respuesta del SAT</span>
        <strong>
          {mal === 0 ? 'Todo coincide' : mal === 1 ? 'Revisa 1 dato' : `Revisa ${mal} datos`}
        </strong>
      </header>
      <dl>
        {datos.map((d) => (
          <div key={d.titulo}>
            <dt>{d.titulo}</dt>
            <dd className={s.estado} data-mal={!d.bien || undefined}>
              {d.estado}
            </dd>
            <dd className={s.valor}>{d.valor}</dd>
            {d.detalle && <dd className={s.detalle}>{d.detalle}</dd>}
          </div>
        ))}
      </dl>
      <footer>
        <a href={url} target="_blank" rel="noopener noreferrer" className={s.enlace}>
          Ver en el SAT
        </a>
        {alEscribir && (
          <button type="button" className={s.enlace} onClick={alEscribir}>
            Escribir otros datos
          </button>
        )}
      </footer>
    </section>
  )
}

function FormaAMano({
  persona,
  explicar,
  consultando,
  alVerificar,
}: {
  persona: 'fisica' | 'moral'
  explicar: boolean
  consultando: boolean
  alVerificar: (url: string) => void
}) {
  const [idCif, setIdCif] = useState('')
  const [rfc, setRfc] = useState('')
  const [errores, setErrores] = useState<{ idCif?: string; rfc?: string }>({})

  function enviar(e: FormEvent) {
    e.preventDefault()
    // El tipo de persona no se exige aquí: si no es el del negocio, lo dice el resultado.
    const limpio = rfc.replace(/[\s-]/g, '')
    const tipo = limpio.length === 12 ? 'moral' : limpio.length === 13 ? 'fisica' : persona
    const malos = {
      idCif: /^\d{5,15}$/.test(idCif) ? undefined : 'Copia el número completo.',
      rfc: revisarRfc(limpio, tipo) ?? undefined,
    }
    setErrores(malos)
    if (!malos.idCif && !malos.rfc) alVerificar(direccionConstancia(idCif, limpio))
  }

  return (
    <form className={s.forma} onSubmit={enviar} noValidate aria-label="Verificar a mano">
      {explicar && (
        <p>No pudimos leer el QR. Copia estos dos datos de la primera hoja del documento.</p>
      )}
      <TextField
        label="idCIF"
        value={idCif}
        error={errores.idCif}
        inputMode="numeric"
        maxLength={20}
        autoComplete="off"
        placeholder="Ej. 12345678901"
        onChange={(e) => setIdCif(e.target.value.replace(/\D/g, ''))}
      />
      <TextField
        label="RFC"
        value={rfc}
        error={errores.rfc}
        maxLength={16}
        autoComplete="off"
        spellCheck={false}
        placeholder="Cópialo como viene"
        onChange={(e) => setRfc(e.target.value.toUpperCase())}
      />
      <Button type="submit" variant="secondary" fullWidth loading={consultando}>
        {consultando ? 'Consultando al SAT…' : 'Verificar en el SAT'}
      </Button>
    </form>
  )
}
