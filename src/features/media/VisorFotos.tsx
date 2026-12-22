import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { fotoChica } from '@/shared/lib/archivos'
import { useEsCelular } from '@/shared/lib/useEsCelular'
import { esAfuera } from './afuera'
import { CerrarVisor } from './CerrarVisor'
import { GaleriaCelular } from './GaleriaCelular'
import { MAS_FOTOS } from './secciones'
import s from './VisorFotos.module.css'

// Visor de fotos en grande (compartido, `media`): fondo oscuro, flechas y teclado (← → Escape),
// contador "3 de 7" y, abajo, las acciones que pase quien lo abre (p. ej. "Usar como portada").

export type FotoVisor = { id: string; url: string; texto?: string; seccion?: string | null }

type Props = {
  fotos: FotoVisor[]
  inicio: number
  alCerrar: () => void
  /** Botones para la foto que se está viendo. */
  acciones?: (foto: FotoVisor) => ReactNode
  /** En celular, abre primero todas las fotos por sección en lugar de una en grande. */
  recorrido?: boolean
}

export function VisorFotos(props: Props) {
  // El teléfono lleva su propio diseño: se desliza con el dedo, sin flechas.
  return useEsCelular() ? <GaleriaCelular {...props} /> : <Visor {...props} />
}

function Visor({ fotos, inicio, alCerrar, acciones }: Props) {
  // Se recuerda cuál es y no solo su lugar: si se reordenan con el visor abierto, sigue la misma.
  const [en, setEn] = useState({ i: inicio, id: fotos[inicio]?.id })
  const cerrar = useRef<HTMLButtonElement>(null)
  const total = fotos.length
  const hallada = fotos.findIndex((f) => f.id === en.id)
  const i = hallada >= 0 ? hallada : Math.min(en.i, total - 1)
  const actual = fotos[i]
  const ir = (j: number) => {
    const n = (j + total) % total
    setEn({ i: n, id: fotos[n].id })
  }
  const alIr = useEffectEvent(ir)
  // Botones de sección, en el orden en que llegan las fotos. Sin secciones no salen.
  const secciones = fotos.some((f) => f.seccion)
    ? [...new Set(fotos.map((f) => f.seccion || null))].map((nombre) => ({
        nombre,
        desde: fotos.findIndex((f) => (f.seccion || null) === nombre),
        cuantas: fotos.filter((f) => (f.seccion || null) === nombre).length,
      }))
    : []

  useEffect(() => {
    cerrar.current?.focus()
  }, [])

  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') alCerrar()
      if (e.key === 'ArrowRight') alIr(i + 1)
      if (e.key === 'ArrowLeft') alIr(i - 1)
    }
    document.addEventListener('keydown', alTeclear)
    // La página de atrás no se mueve mientras el visor está abierto.
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.body.style.overflow = antes
    }
  }, [alCerrar, i])

  // Con muchas fotos no caben todas: la miniatura y la sección de la que se ve se acercan solas.
  const caja = useRef<HTMLDivElement>(null)
  useEffect(() => {
    for (const x of caja.current?.querySelectorAll('[aria-current], [aria-pressed="true"]') ?? [])
      x.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [i])

  if (!actual) return null

  return createPortal(
    <div
      ref={caja}
      className={s.visor}
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${i + 1} de ${total}`}
      onClick={(e) => esAfuera(e) && alCerrar()}
    >
      <div className={s.arriba}>
        <span>
          {i + 1} de {total}
          {actual.texto && ` · ${actual.texto}`}
        </span>
        <CerrarVisor ref={cerrar} alCerrar={alCerrar} />
      </div>
      {secciones.length > 0 && (
        <div className={s.secciones} role="group" aria-label="Secciones">
          {secciones.map((x) => (
            <button
              key={x.nombre ?? ''}
              type="button"
              aria-pressed={x.nombre === (actual.seccion || null)}
              onClick={() => ir(x.desde)}
            >
              {x.nombre ?? MAS_FOTOS} · {x.cuantas}
            </button>
          ))}
        </div>
      )}
      <div className={s.escenario}>
        {total > 1 && (
          <button
            type="button"
            className={s.flecha}
            aria-label="Foto anterior"
            onClick={() => ir(i - 1)}
          >
            ‹
          </button>
        )}
        <div className={s.marco}>
          <img key={actual.id} src={actual.url} alt="" className={s.foto} />
        </div>
        {total > 1 && (
          <button
            type="button"
            className={s.flecha}
            data-lado="siguiente"
            aria-label="Foto siguiente"
            onClick={() => ir(i + 1)}
          >
            ›
          </button>
        )}
      </div>
      {acciones && <div className={s.acciones}>{acciones(actual)}</div>}
      {total > 1 && (
        <div className={s.tiras}>
          {fotos.map((f, j) => (
            <button
              key={f.id}
              type="button"
              aria-label={`Ver foto ${j + 1}`}
              aria-current={j === i || undefined}
              onClick={() => ir(j)}
            >
              <img src={fotoChica(f.url)} alt="" />
            </button>
          ))}
        </div>
      )}
    </div>,
    document.body,
  )
}
