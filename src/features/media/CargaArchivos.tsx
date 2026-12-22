import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react'
import { useAuth } from '@/features/auth'
import { Alert, Button } from '@/shared/components'
import { ACEPTA, subirArchivo, type Cubeta, type TipoArchivo } from '@/shared/lib/archivos'
import { salir } from '@/shared/lib/movimiento'
import {
  aFotoQueSirve,
  COMO_TRAERLA,
  imagenesArrastradas,
  NO_SE_PUDO_TRAER,
  traerImagen,
} from './arrastrarDesdeWeb'
import styles from './CargaArchivos.module.css'

// Carga de archivos (compartida, `media`; Figma · D04 · paso 2 documentos): zona para arrastrar o
// elegir, avance con porcentaje y "Cancelar", y errores que dicen qué hacer. Sirve para fotos del
// negocio, documentos, foto de perfil y, después, adjuntos del chat o invitaciones.

type Props = {
  cubeta: Cubeta
  /** Carpeta donde se guarda (`proveedores/<id>`, `usuarios/<id>`…); la base revisa el permiso. */
  carpeta: string
  tipo: TipoArchivo
  /** Se llama con la ruta guardada de cada archivo que terminó de subir. */
  onSubido: (ruta: string, archivo: File) => void | Promise<unknown>
  /** Varios archivos a la vez (galería). */
  multiple?: boolean
  /** Texto del botón; por defecto "Subir archivo". */
  textoBoton?: string
  disabled?: boolean
  /** Solo el botón, sin la zona para arrastrar (p. ej. "Cambiar foto" en Mi perfil). */
  compacto?: boolean
  /** Con `compacto`: la imagen actual (logo, portada). Sobre ella también se pueden soltar archivos. */
  vista?: ReactNode
  /** Con `vista`: qué hacer, arriba del botón ("Arrastra tu logo aquí…"). */
  ayuda?: ReactNode
  /** Otra acción junto al botón ("Quitar logo", "Escanear"); con `compacto`, solo si hay `vista`. */
  accion?: ReactNode
  /** Texto de la zona para arrastrar, si el de siempre no dice qué imagen va ahí. */
  textoZona?: string
  /** Con `compacto`: acomodo de la vista y el botón. */
  className?: string
  /** Cuántos archivos caben todavía (galería con máximo); los demás no se suben y se avisa. */
  restantes?: number
}

type EnCurso = { id: string; nombre: string; bytes: number; porcentaje: number; error?: string }

/** El aviso de "no deja copiar" se quita solo: no hubo subida, así que no queda nada que resolver. */
const AVISO_MS = 8000

const peso = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export function CargaArchivos({
  cubeta,
  carpeta,
  tipo,
  onSubido,
  multiple = false,
  textoBoton = 'Subir archivo',
  disabled = false,
  compacto = false,
  vista,
  ayuda,
  accion,
  textoZona,
  className,
  restantes = Infinity,
}: Props) {
  const { client } = useAuth()
  const entrada = useRef<HTMLInputElement>(null)
  const cancelar = useRef(new Map<string, AbortController>())
  const [encima, setEncima] = useState(false)
  const [subidas, setSubidas] = useState<EnCurso[]>([])

  // Uno solo aunque se suelten varias imágenes; el número cambia para que el tiempo vuelva a empezar.
  const [avisoCopia, setAvisoCopia] = useState(0)

  const cambiar = (id: string, cambio: Partial<EnCurso>) =>
    setSubidas((s) => s.map((x) => (x.id === id ? { ...x, ...cambio } : x)))
  // Cada renglón se cierra poco a poco antes de quitarse, para que lo de abajo no brinque.
  const renglones = useRef(new Map<string, HTMLDivElement>())
  const quitar = (id: string) =>
    void salir(renglones.current.get(id)).then(() =>
      setSubidas((s) => s.filter((x) => x.id !== id)),
    )

  async function subir(archivo: File) {
    const id = crypto.randomUUID()
    const control = new AbortController()
    cancelar.current.set(id, control)
    setSubidas((s) => [...s, { id, nombre: archivo.name, bytes: archivo.size, porcentaje: 0 }])
    try {
      const ruta = await subirArchivo({
        client,
        cubeta,
        carpeta,
        archivo,
        tipo,
        senal: control.signal,
        onProgreso: (porcentaje) => cambiar(id, { porcentaje }),
      })
      // El renglón se queda hasta que se guarda: si se quitara antes, por un momento no se vería nada.
      await onSubido(ruta, archivo)
      quitar(id)
    } catch (e) {
      if ((e as Error).name === 'AbortError') quitar(id)
      else cambiar(id, { error: (e as Error).message })
    } finally {
      cancelar.current.delete(id)
    }
  }

  /** Los que caben; si sobran, un aviso dice cuántos no se subieron. */
  function caben<T>(lista: T[]): T[] {
    const tope = multiple ? Math.max(0, restantes) : 1
    const sobran = lista.length - tope
    if (multiple && sobran > 0)
      setSubidas((s) => [
        ...s,
        {
          id: crypto.randomUUID(),
          nombre: `${sobran} ${sobran === 1 ? 'archivo' : 'archivos'}`,
          bytes: 0,
          porcentaje: 0,
          error: `Solo caben ${tope} más. ${sobran === 1 ? 'Ese no se subió' : 'Esos no se subieron'}.`,
        },
      ])
    return lista.slice(0, tope)
  }

  function elegir(lista: FileList | null) {
    if (!lista || disabled) return
    for (const a of caben([...lista])) void subir(a)
  }

  async function desdeOtraPagina(direcciones: string[]) {
    try {
      await subir(await traerImagen(client, direcciones))
    } catch {
      setAvisoCopia((n) => n + 1)
    }
  }

  function soltar(e: DragEvent) {
    e.preventDefault()
    setEncima(false)
    if (disabled) return
    if (e.dataTransfer.files.length) return elegir(e.dataTransfer.files)
    // Desde otra página no llega un archivo, solo la dirección de la imagen.
    for (const d of caben(imagenesArrastradas(e.dataTransfer))) void desdeOtraPagina(d)
  }

  // "Copiar imagen" en cualquier página y pegarla aquí: el navegador entrega la foto completa. Se
  // pega donde está el mouse, porque una pantalla puede tener varias zonas.
  const conMouse = useRef(false)
  const pegar = useRef<(e: ClipboardEvent) => void>(() => {})
  useEffect(() => {
    pegar.current = (e) => {
      const en = e.target instanceof Element ? e.target : null
      if (!conMouse.current || disabled || e.defaultPrevented) return
      if (en?.closest('input:not([type="file"]), textarea, [contenteditable="true"]')) return
      const fotos = [...(e.clipboardData?.files ?? [])]
      if (!fotos.length) return
      e.preventDefault()
      setAvisoCopia(0)
      for (const a of caben(fotos)) void aFotoQueSirve(a).then(subir)
    }
  })
  useEffect(() => {
    const alPegar = (e: ClipboardEvent) => pegar.current(e)
    document.addEventListener('paste', alPegar)
    return () => document.removeEventListener('paste', alPegar)
  }, [])

  // Un archivo soltado fuera de la zona no debe abrirse en el navegador: se perdería lo que la
  // persona llevaba escrito.
  useEffect(() => {
    const evitar = (e: globalThis.DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer?.types.includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'none'
    }
    window.addEventListener('dragover', evitar)
    window.addEventListener('drop', evitar)
    return () => {
      window.removeEventListener('dragover', evitar)
      window.removeEventListener('drop', evitar)
    }
  }, [])

  const zonaParaSoltar = {
    'data-encima': encima || undefined,
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      if (!disabled) setEncima(true)
    },
    onDragLeave: () => setEncima(false),
    onDrop: soltar,
    onMouseEnter: () => {
      conMouse.current = true
    },
    onMouseLeave: () => {
      conMouse.current = false
    },
  }

  const campoArchivo = (
    <input
      ref={entrada}
      className="solo-lectores"
      type="file"
      accept={ACEPTA[tipo]}
      multiple={multiple}
      tabIndex={-1}
      onChange={(e) => {
        elegir(e.target.files)
        e.target.value = ''
      }}
    />
  )

  const botonCompacto = (
    <Button variant="secondary" disabled={disabled} onClick={() => entrada.current?.click()}>
      {textoBoton}
    </Button>
  )

  return (
    <div className={styles.carga}>
      {compacto ? (
        <div
          className={[vista && styles.compacta, className].filter(Boolean).join(' ') || undefined}
          {...(vista ? zonaParaSoltar : undefined)}
        >
          {vista}
          {vista ? (
            <div className={styles.controles}>
              {ayuda && <p>{ayuda}</p>}
              <div className={styles.botones}>
                {botonCompacto}
                {accion}
              </div>
            </div>
          ) : (
            botonCompacto
          )}
          {campoArchivo}
        </div>
      ) : (
        <div className={styles.zona} data-deshabilitada={disabled || undefined} {...zonaParaSoltar}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
          </svg>
          <p>
            {textoZona
              ? textoZona
              : multiple
                ? 'Arrastra tus archivos aquí o elígelos desde tu equipo. También puedes arrastrar o pegar fotos de otra página.'
                : 'Arrastra el archivo aquí o elígelo desde tu equipo'}
          </p>
          <div className={styles.botones}>
            <Button disabled={disabled} onClick={() => entrada.current?.click()}>
              {textoBoton}
            </Button>
            {accion}
          </div>
          <small>
            {cubeta === 'publico'
              ? 'JPG, PNG o WebP. La achicamos y la guardamos en menos de 1 MB.'
              : `${tipo === 'foto' ? 'JPG, PNG o WebP' : 'PDF, JPG, PNG o WebP'}, hasta 10 MB.`}
          </small>
          {campoArchivo}
        </div>
      )}

      {avisoCopia > 0 && (
        <div className={styles.aviso}>
          <Alert
            key={avisoCopia}
            type="warning"
            title={NO_SE_PUDO_TRAER}
            duracion={AVISO_MS}
            onCerrar={() => setAvisoCopia(0)}
          >
            {COMO_TRAERLA}
          </Alert>
        </div>
      )}

      {subidas.map((s) => (
        <div
          key={s.id}
          ref={(el) => {
            if (el) renglones.current.set(s.id, el)
            else renglones.current.delete(s.id)
          }}
          className={styles.subida}
          data-error={s.error ? true : undefined}
        >
          <div className={styles.fila}>
            <span className={styles.nombre}>
              {s.nombre}
              {s.error && !s.bytes ? '' : ' · '}
              {s.error
                ? s.bytes
                  ? peso(s.bytes)
                  : ''
                : `${peso((s.bytes * s.porcentaje) / 100)} de ${peso(s.bytes)}`}
            </span>
            {s.error ? (
              <Button variant="secondary" onClick={() => quitar(s.id)}>
                Quitar
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => cancelar.current.get(s.id)?.abort()}>
                Cancelar
              </Button>
            )}
          </div>
          {s.error ? (
            <p className={styles.error} role="alert">
              {s.error}
            </p>
          ) : (
            <>
              <div
                className={styles.barra}
                role="progressbar"
                aria-valuenow={s.porcentaje}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`Subiendo ${s.nombre}`}
              >
                <span style={{ width: `${s.porcentaje}%` }} />
              </div>
              <small className={styles.porcentaje}>
                {s.porcentaje < 100 ? `Subiendo ${s.porcentaje}%` : 'Guardando…'}
              </small>
            </>
          )}
        </div>
      ))}
    </div>
  )
}
