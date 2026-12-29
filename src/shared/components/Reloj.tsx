import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { aHora, textoMinutos } from '../lib/reloj'
import select from './Select.module.css'
import s from './Reloj.module.css'

const SALIDA_MS = 140 // igual que --mov-rapido
const MARGEN = 8
const RENGLON = 44 // igual que .rueda li

type RelojProps = {
  /** Minutos: desde las 00:00 si es una hora, o cuánto dura si es una duración. */
  value: number
  onChange: (minutos: number) => void
  /** `hora` va de 00:00 a 23:55; `duracion`, de 0 minutos a 11 horas y 55 minutos. */
  tipo?: 'hora' | 'duracion'
  label: string
  /** Cómo se lee el cero en una duración ("Nada"). */
  cero?: string
  error?: string
}

/** Las opciones de una rueda; si el valor guardado no cae en ellas, también sale. */
const lista = (hasta: number, paso: number, actual: number) =>
  [...new Set([...Array.from({ length: hasta / paso }, (_, i) => i * paso), actual])].sort(
    (a, b) => a - b,
  )

/** Selector de horas y minutos con dos ruedas, como la alarma del teléfono. */
export function Reloj({ value, onChange, tipo = 'hora', label, cero, error }: RelojProps) {
  const id = useId()
  const [estado, setEstado] = useState<'cerrado' | 'abierto' | 'saliendo'>('cerrado')
  const [lugar, setLugar] = useState<Element>(document.body)
  const boton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const abierto = estado === 'abierto'
  const horas = Math.floor(value / 60)
  const minutos = value % 60
  const texto = tipo === 'hora' ? aHora(value) : value === 0 && cero ? cero : textoMinutos(value)

  const cerrar = (regresar = false) => {
    setEstado((e) => (e === 'abierto' ? 'saliendo' : e))
    if (regresar) boton.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (estado !== 'saliendo') return
    const t = setTimeout(() => setEstado('cerrado'), SALIDA_MS)
    return () => clearTimeout(t)
  }, [estado])

  // Va en la capa superior del navegador, junto a su campo, y lo sigue si la página se mueve.
  useLayoutEffect(() => {
    const b = boton.current
    const p = panel.current
    if (estado === 'cerrado' || !b || !p) return
    if (typeof p.showPopover === 'function' && !p.popover) {
      p.popover = 'manual'
      p.showPopover()
    }
    const colocar = () => {
      const r = b.getBoundingClientRect()
      const alto = window.innerHeight
      const ancho = document.documentElement.clientWidth
      const haciaArriba = alto - r.bottom - MARGEN * 2 < p.offsetHeight && r.top > alto - r.bottom
      p.style.left = `${Math.max(MARGEN, Math.min(r.left, ancho - p.offsetWidth - MARGEN))}px`
      const y = haciaArriba ? r.top - MARGEN - p.offsetHeight : r.bottom + MARGEN
      // Siempre completo dentro de la pantalla.
      p.style.top = `${Math.max(MARGEN, Math.min(y, alto - p.offsetHeight - MARGEN))}px`
      p.dataset.arriba = String(haciaArriba)
    }
    const alDesplazar = (e: Event) => !p.contains(e.target as Node) && colocar()
    colocar()
    window.addEventListener('scroll', alDesplazar, true)
    window.addEventListener('resize', colocar)
    return () => {
      window.removeEventListener('scroll', alDesplazar, true)
      window.removeEventListener('resize', colocar)
    }
  }, [estado])

  useEffect(() => {
    if (!abierto) return
    panel.current?.querySelector<HTMLElement>('[role="spinbutton"]')?.focus({ preventScroll: true })
    const afuera = (e: Event) => {
      const t = e.target as Node
      if (!boton.current?.contains(t) && !panel.current?.contains(t)) cerrar()
    }
    document.addEventListener('pointerdown', afuera)
    document.addEventListener('focusin', afuera)
    return () => {
      document.removeEventListener('pointerdown', afuera)
      document.removeEventListener('focusin', afuera)
    }
  }, [abierto])

  return (
    <div className={s.campo}>
      <span id={`${id}-l`}>{label}</span>
      <button
        ref={boton}
        type="button"
        className={`${select.boton} ${select.campo} ${s.boton}`}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-labelledby={`${id}-l ${id}-v`}
        aria-describedby={error ? `${id}-e` : undefined}
        data-error={error ? true : undefined}
        onClick={() => {
          if (abierto) return cerrar()
          setLugar(boton.current?.closest('dialog, [role="dialog"]') ?? document.body)
          setEstado('abierto')
        }}
      >
        <span id={`${id}-v`} className={s.valor}>
          {texto}
        </span>
        <svg className={s.icono} viewBox="0 0 20 20" aria-hidden="true">
          <circle cx="10" cy="10" r="7.25" />
          <path d="M10 6v4.2l2.8 1.7" />
        </svg>
      </button>
      {error && (
        <small id={`${id}-e`} className={s.error} role="alert">
          {error}
        </small>
      )}
      {estado !== 'cerrado' &&
        createPortal(
          <div
            ref={panel}
            className={s.panel}
            role="dialog"
            aria-label={label}
            data-saliendo={!abierto || undefined}
            onKeyDown={(e) => {
              if (e.key !== 'Escape' && e.key !== 'Enter') return
              // Cierra solo las ruedas, no la ventana donde están.
              e.preventDefault()
              e.stopPropagation()
              cerrar(true)
            }}
          >
            <div className={s.ruedas}>
              <Rueda
                nombre="Horas"
                valor={horas}
                opciones={lista(tipo === 'hora' ? 24 : 12, 1, horas)}
                onChange={(h) => onChange(h * 60 + minutos)}
              />
              <span className={s.puntos} aria-hidden="true">
                :
              </span>
              <Rueda
                nombre="Minutos"
                valor={minutos}
                opciones={lista(60, 5, minutos)}
                onChange={(m) => onChange(horas * 60 + m)}
              />
            </div>
            <button type="button" className={s.listo} onClick={() => cerrar(true)}>
              Listo
            </button>
          </div>,
          lugar,
        )}
    </div>
  )
}

function Rueda({
  nombre,
  valor,
  opciones: nuevas,
  onChange,
}: {
  nombre: string
  valor: number
  opciones: number[]
  onChange: (valor: number) => void
}) {
  // Las mismas mientras está abierta: si cambiaran, la rueda brincaría a media vuelta.
  const [opciones] = useState(nuevas)
  const caja = useRef<HTMLUListElement>(null)
  const escrito = useRef({ texto: '', hora: 0 })
  const inicial = useRef(opciones.indexOf(valor))
  const elegida = opciones.indexOf(valor)

  useLayoutEffect(() => {
    if (caja.current) caja.current.scrollTop = inicial.current * RENGLON
  }, [])

  const ir = (i: number) => {
    const destino = Math.max(0, Math.min(i, opciones.length - 1))
    const quieto = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    caja.current?.scrollTo?.({ top: destino * RENGLON, behavior: quieto ? 'auto' : 'smooth' })
    if (opciones[destino] !== valor) onChange(opciones[destino])
  }
  // Mientras la rueda va hacia una opción elegida con clic o teclado, no cuenta las que pasa.
  const guiada = useRef(0)
  const guiar = (i: number) => {
    window.clearTimeout(guiada.current)
    guiada.current = window.setTimeout(() => (guiada.current = 0), 500)
    ir(i)
  }
  useEffect(() => () => window.clearTimeout(guiada.current), [])

  function teclas(e: KeyboardEvent) {
    const destino = {
      ArrowDown: elegida + 1,
      ArrowUp: elegida - 1,
      PageDown: elegida + 3,
      PageUp: elegida - 3,
      Home: 0,
      End: opciones.length - 1,
    }[e.key]
    if (destino !== undefined) {
      e.preventDefault()
      guiar(destino)
    } else if (/^\d$/.test(e.key)) {
      // Escribir el número lleva a él: "4" y "5" seguidos, al 45.
      const seguido = e.timeStamp - escrito.current.hora < 900
      const texto = ((seguido ? escrito.current.texto : '') + e.key).slice(-2)
      escrito.current = { texto, hora: e.timeStamp }
      const i = opciones.indexOf(Number(texto))
      if (i >= 0) guiar(i)
    }
  }

  return (
    <div className={s.columna}>
      <small aria-hidden="true">{nombre}</small>
      <ul
        ref={caja}
        className={s.rueda}
        role="spinbutton"
        tabIndex={0}
        aria-label={nombre}
        aria-valuenow={valor}
        aria-valuemin={opciones[0]}
        aria-valuemax={opciones.at(-1)}
        onKeyDown={teclas}
        onPointerDown={() => {
          window.clearTimeout(guiada.current)
          guiada.current = 0
        }}
        onScroll={(e) => {
          if (guiada.current) return
          const o = opciones[Math.round(e.currentTarget.scrollTop / RENGLON)]
          if (o !== undefined && o !== valor) onChange(o)
        }}
      >
        {opciones.map((o, i) => (
          <li
            key={o}
            role="presentation"
            data-elegida={i === elegida || undefined}
            onClick={() => guiar(i)}
          >
            {String(o).padStart(2, '0')}
          </li>
        ))}
      </ul>
    </div>
  )
}
