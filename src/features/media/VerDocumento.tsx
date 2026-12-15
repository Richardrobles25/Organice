import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/features/auth'
import s from './VisorFotos.module.css'

// "Ver" un documento del cubo privado (INE, permisos…) en una ventana sobre la misma página
// (compartido, `media`). Lo usan el proveedor y el equipo; la base decide quién puede leerlo. El
// archivo se baja hasta que se abre y con la sesión: no se crea ningún enlace que se pueda compartir.

// Los archivos los sube gente de fuera: solo se muestran estos tipos. Cualquier otro (HTML, SVG)
// podría ejecutar código dentro de la app.
const IMAGENES = ['image/jpeg', 'image/png', 'image/webp']
const PDF = 'application/pdf'

type Props = {
  ruta: string
  /** Qué documento es ("INE o pasaporte"). */
  titulo: string
  /** Nombre del archivo que se subió. */
  nombre?: string | null
  texto?: string
  className?: string
}

export function VerDocumento({ ruta, titulo, nombre, texto = 'Ver', className }: Props) {
  const [abierto, setAbierto] = useState(false)
  const boton = useRef<HTMLButtonElement>(null)
  const cerrar = useCallback(() => {
    setAbierto(false)
    boton.current?.focus()
  }, [])
  return (
    <>
      <button
        ref={boton}
        type="button"
        className={className}
        aria-label={`${texto}: ${titulo}`}
        onClick={() => setAbierto(true)}
      >
        {texto}
      </button>
      {abierto && <Ventana ruta={ruta} titulo={titulo} nombre={nombre} alCerrar={cerrar} />}
    </>
  )
}

type Archivo = { url: string; pdf: boolean }

function Ventana({
  ruta,
  titulo,
  nombre,
  alCerrar,
}: Pick<Props, 'ruta' | 'titulo' | 'nombre'> & { alCerrar: () => void }) {
  const { client } = useAuth()
  const [archivo, setArchivo] = useState<Archivo>()
  const [error, setError] = useState<string>()
  const [ampliada, setAmpliada] = useState(false)
  const cerrar = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let vigente = true
    let url: string | undefined
    client.storage
      .from('privado')
      .download(ruta)
      .then(({ data, error: fallo }) => {
        if (!vigente) return
        if (fallo || !data) return setError('No pudimos abrir el documento. Inténtalo de nuevo.')
        const tipo = data.type.split(';')[0]
        if (tipo !== PDF && !IMAGENES.includes(tipo))
          return setError('Este tipo de archivo no se puede ver aquí.')
        url = URL.createObjectURL(new Blob([data], { type: tipo }))
        setArchivo({ url, pdf: tipo === PDF })
      })
      .catch(() => vigente && setError('No pudimos abrir el documento. Inténtalo de nuevo.'))
    return () => {
      vigente = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [client, ruta])

  useEffect(() => {
    cerrar.current?.focus()
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCerrar()
    document.addEventListener('keydown', alTeclear)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = antes
    }
  }, [alCerrar])

  // Los celulares no muestran bien un PDF dentro de la página.
  const pdfAparte =
    navigator.pdfViewerEnabled === false || !!window.matchMedia?.('(hover: none)')?.matches

  return createPortal(
    <div
      className={s.visor}
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      onClick={(e) => e.target === e.currentTarget && alCerrar()}
    >
      <div className={s.arriba}>
        <span className={s.titulo}>
          {titulo}
          {nombre && ` · ${nombre}`}
        </span>
        <span className={s.botones}>
          {archivo && !archivo.pdf && (
            <button type="button" className={s.cerrar} onClick={() => setAmpliada((x) => !x)}>
              {ampliada ? 'Ajustar' : 'Ampliar'}
            </button>
          )}
          <button ref={cerrar} type="button" className={s.cerrar} onClick={alCerrar}>
            Cerrar
          </button>
        </span>
      </div>
      <div className={s.escenario}>
        <div
          className={s.documento}
          data-ampliada={ampliada || undefined}
          onClick={(e) => e.target === e.currentTarget && alCerrar()}
        >
          {error ? (
            <p role="alert">{error}</p>
          ) : !archivo ? (
            <p aria-busy="true">Abriendo…</p>
          ) : !archivo.pdf ? (
            <img src={archivo.url} alt={titulo} className={s.foto} />
          ) : pdfAparte ? (
            <p>
              Tu celular abre los PDF aparte.{' '}
              <a href={archivo.url} target="_blank" rel="noreferrer">
                Abrir el PDF
              </a>
            </p>
          ) : (
            <iframe src={archivo.url} title={titulo} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
