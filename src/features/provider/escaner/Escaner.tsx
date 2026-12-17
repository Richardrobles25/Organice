import { useEffect, useState } from 'react'
import { Button } from '@/shared/components'
import { armarArchivo } from './armar'
import { Camara, type Foto } from './Camara'
import { marcoDe, type TipoMarco } from './marcos'
import { soltarLector } from './lector'
import { prepararLector } from './reconocer'
import { DEFECTO } from './revisar'
import s from './Escaner.module.css'

// Bloque B1 · RF-056 y RF-062 · El escáner completo: elegir INE o pasaporte, tomar cada lado u hoja,
// revisarla y juntar todo en un archivo. Igual en el teléfono, en la ventana y en la página del QR.

/** Más hojas pesarían demasiado: un documento largo conviene subirlo en PDF. */
const HOJAS = 12
const MAXIMO = 10 * 1024 * 1024
const SIN_CARA =
  'No vemos la foto de la persona. Revisa que sea el frente y que no la tape un reflejo.'

/** ¿Se ve la foto de la persona? Si no se puede revisar (sin internet), no estorba. */
async function tieneCara(lienzo: HTMLCanvasElement): Promise<boolean> {
  try {
    const { cargarCaras } = await import('../rostro/caras')
    const api = await cargarCaras()
    const opciones = new api.TinyFaceDetectorOptions({ inputSize: 608, scoreThreshold: 0.3 })
    if (await api.detectSingleFace(lienzo, opciones)) return true
    // La foto va a la izquierda: se busca otra vez de cerca, por si la cara sale chica.
    const cerca = document.createElement('canvas')
    cerca.width = Math.round(lienzo.width / 2)
    cerca.height = lienzo.height
    cerca.getContext('2d')!.drawImage(lienzo, 0, 0)
    return !!(await api.detectSingleFace(cerca, opciones))
  } catch {
    return true
  }
}

/** La foto tal cual quedó en memoria: no hay que volver a comprimirla para enseñarla. */
function Vista({ lienzo }: { lienzo: HTMLCanvasElement }) {
  return (
    <canvas
      className={s.tomada}
      role="img"
      aria-label="La foto que tomaste"
      width={lienzo.width}
      height={lienzo.height}
      ref={(c) => void c?.getContext('2d')?.drawImage(lienzo, 0, 0)}
    />
  )
}

type Tomada = { lienzo: HTMLCanvasElement; avisos: string[] }

export function Escaner({
  identificacion,
  nombre,
  alUsar,
}: {
  /** INE o pasaporte; los demás documentos son hojas. */
  identificacion: boolean
  /** Nombre del archivo, sin extensión. */
  nombre: string
  /** Sube el archivo; si falla, lanza un error con el mensaje para la persona. */
  alUsar: (archivo: File) => Promise<void>
}) {
  const [tipo, setTipo] = useState<TipoMarco | undefined>(identificacion ? undefined : 'hoja')
  const [fotos, setFotos] = useState<HTMLCanvasElement[]>([])
  const [tomada, setTomada] = useState<Tomada>()
  const [subiendo, setSubiendo] = useState(false)
  const [falla, setFalla] = useState<string>()
  const [vuelta, setVuelta] = useState(0)

  // El detector de caras y el lector pesan: se bajan mientras la persona acomoda su credencial.
  useEffect(() => {
    void prepararLector().catch(() => {})
    return () => void soltarLector()
  }, [])
  useEffect(() => {
    if (identificacion) void import('../rostro/caras').then((m) => m.cargarCaras()).catch(() => {})
  }, [identificacion])

  async function revisar({ lienzo, problemas }: Foto) {
    const llevaCara = tipo === 'pasaporte' || (tipo === 'ine' && fotos.length === 0)
    // La foto se enseña de inmediato; la cara se busca después, sin hacer esperar.
    setTomada({ lienzo, avisos: problemas.map((p) => DEFECTO[p]) })
    if (llevaCara && !(await tieneCara(lienzo)))
      setTomada((t) => (t?.lienzo === lienzo ? { ...t, avisos: [...t.avisos, SIN_CARA] } : t))
  }

  function otraVez() {
    setFalla(undefined)
    setTomada(undefined)
    setVuelta((n) => n + 1)
  }

  function seguir() {
    if (!tomada) return
    setFotos([...fotos, tomada.lienzo])
    otraVez()
  }

  async function subir(todas: HTMLCanvasElement[]) {
    setSubiendo(true)
    setFalla(undefined)
    try {
      const archivo = await armarArchivo(todas, { nombre, juntas: identificacion })
      if (archivo.size > MAXIMO)
        throw new Error('Son muchas hojas para un solo archivo. Súbelo en PDF')
      await alUsar(archivo)
    } catch (e) {
      setFalla(`${(e as Error).message}.`)
      setSubiendo(false)
    }
  }

  if (!tipo)
    return (
      <div className={s.escaner}>
        <h2 className={s.indicacion}>¿Qué vas a escanear?</h2>
        <div className={s.botones}>
          <Button fullWidth onClick={() => setTipo('ine')}>
            INE, frente y vuelta
          </Button>
          <Button variant="secondary" fullWidth onClick={() => setTipo('pasaporte')}>
            Pasaporte, la hoja de la foto
          </Button>
        </div>
      </div>
    )

  if (tomada) {
    const faltaVuelta = tipo === 'ine' && fotos.length === 0
    const conProblemas = tomada.avisos.length > 0
    const usar = faltaVuelta ? seguir : () => void subir([...fotos, tomada.lienzo])
    const repetir = (
      <Button
        key="repetir"
        variant={conProblemas ? 'primary' : 'secondary'}
        fullWidth
        disabled={subiendo}
        onClick={otraVez}
      >
        Tomar otra vez
      </Button>
    )
    const aceptar = (
      <Button
        key="aceptar"
        variant={conProblemas ? 'secondary' : 'primary'}
        fullWidth
        loading={subiendo}
        onClick={usar}
      >
        {conProblemas
          ? 'Usarla así'
          : faltaVuelta
            ? 'Seguir con la vuelta'
            : fotos.length && tipo !== 'ine'
              ? `Usar las ${fotos.length + 1} hojas`
              : 'Usar esta foto'}
      </Button>
    )
    return (
      <div className={s.escaner}>
        <h2 className={s.indicacion}>
          {conProblemas ? 'Mejor tómala otra vez' : '¿Se leen bien todos los datos?'}
        </h2>
        <Vista lienzo={tomada.lienzo} />
        {tomada.avisos.map((a) => (
          <p key={a} role="alert" className={s.falla}>
            {a}
          </p>
        ))}
        {falla && (
          <p role="alert" className={s.falla}>
            {falla}
          </p>
        )}
        <div className={s.botones}>
          {conProblemas ? [repetir, aceptar] : [aceptar, repetir]}
          {!identificacion && !conProblemas && fotos.length + 1 < HOJAS && (
            <Button variant="secondary" fullWidth disabled={subiendo} onClick={seguir}>
              Agregar otra hoja
            </Button>
          )}
        </div>
      </div>
    )
  }

  const indicacion =
    tipo === 'ine'
      ? fotos.length
        ? 'Ahora la vuelta de tu INE'
        : 'Pon el frente de tu INE en el recuadro'
      : tipo === 'pasaporte'
        ? 'Pon la hoja de la foto en el recuadro'
        : fotos.length
          ? `Pon la hoja ${fotos.length + 1} en el recuadro`
          : 'Pon la hoja completa en el recuadro'

  return (
    <Camara
      key={`${tipo}-${vuelta}`}
      marco={marcoDe(tipo)}
      busca={
        tipo === 'ine'
          ? fotos.length
            ? 'ine-vuelta'
            : 'ine-frente'
          : tipo === 'pasaporte'
            ? 'pasaporte'
            : 'hoja'
      }
      indicacion={indicacion}
      alTomar={(f) => void revisar(f)}
    >
      {!identificacion && (
        <button
          type="button"
          className={s.enlace}
          onClick={() => setTipo(tipo === 'hoja' ? 'hojaAcostada' : 'hoja')}
        >
          {tipo === 'hoja' ? 'Mi hoja está acostada' : 'Mi hoja está parada'}
        </button>
      )}
      {!identificacion && fotos.length > 0 && (
        <Button fullWidth loading={subiendo} onClick={() => void subir(fotos)}>
          {fotos.length === 1 ? 'Terminar con 1 hoja' : `Terminar con ${fotos.length} hojas`}
        </Button>
      )}
      {falla && (
        <p role="alert" className={s.falla}>
          {falla}
        </p>
      )}
    </Camara>
  )
}
