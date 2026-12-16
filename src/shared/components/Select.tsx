import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
} from 'react'
import { createPortal } from 'react-dom'
import s from './Select.module.css'

const SALIDA_MS = 140 // igual que --mov-rapido
const MARGEN = 8
const ALTO_MAXIMO = 320

export type Opcion<V extends string | number> = { value: V; label: string }

type SelectProps<V extends string | number> = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'value' | 'onChange' | 'type' | 'role' | 'children'
> & {
  value: V
  options: Opcion<V>[]
  onChange: (value: V) => void
  /** Se ve cuando `value` no es ninguna de las opciones. */
  placeholder?: string
  /** `compacto` para filtros y renglones; `plano` no lleva marco. */
  variante?: 'campo' | 'compacto' | 'plano'
}

const sinAcentos = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Lista para elegir una opción, con el diseño de la app. Se usa en lugar de `<select>`. */
export function Select<V extends string | number>({
  value,
  options,
  onChange,
  placeholder = 'Elige una opción',
  variante = 'campo',
  className = '',
  disabled,
  ...resto
}: SelectProps<V>) {
  const id = useId()
  const [estado, setEstado] = useState<'cerrado' | 'abierto' | 'saliendo'>('cerrado')
  const [activa, setActiva] = useState(-1)
  const [lugar, setLugar] = useState<Element>(document.body)
  const boton = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLUListElement>(null)
  const conTeclado = useRef(false)
  const escrito = useRef({ texto: '', hora: 0 })
  const elegida = options.findIndex((o) => o.value === value)
  const abierto = estado === 'abierto'

  function abrir() {
    if (disabled || options.length === 0) return
    setActiva(Math.max(elegida, 0))
    // Dentro de una ventana, la lista es parte de ella para los lectores de pantalla.
    setLugar(boton.current?.closest('dialog, [role="dialog"]') ?? document.body)
    setEstado('abierto')
    boton.current?.focus({ preventScroll: true }) // Safari no enfoca los botones al tocarlos.
  }
  const cerrar = () => setEstado((e) => (e === 'abierto' ? 'saliendo' : e))
  function elegir(i: number) {
    cerrar()
    const opcion = options[i]
    if (opcion && opcion.value !== value) onChange(opcion.value)
  }

  useEffect(() => {
    if (estado !== 'saliendo') return
    const t = setTimeout(() => setEstado('cerrado'), SALIDA_MS)
    return () => clearTimeout(t)
  }, [estado])

  // Va en la capa superior del navegador: ninguna ventana la recorta. Sigue al botón si algo se mueve.
  useLayoutEffect(() => {
    const b = boton.current
    const l = lista.current
    if (estado === 'cerrado' || !b || !l) return
    if (typeof l.showPopover === 'function' && !l.popover) {
      l.popover = 'manual'
      l.showPopover()
    }
    const colocar = () => {
      const r = b.getBoundingClientRect()
      const ancho = document.documentElement.clientWidth
      const alto = window.innerHeight
      l.style.minWidth = `${r.width}px`
      // Del ancho del campo; solo los campos angostos pueden tener una lista más ancha.
      l.style.maxWidth = r.width >= 240 ? `${r.width}px` : ''
      l.style.left = `${MARGEN}px`
      const abajo = alto - r.bottom - MARGEN * 2
      const arriba = r.top - MARGEN * 2
      const haciaArriba = abajo < Math.min(l.scrollHeight, ALTO_MAXIMO) && arriba > abajo
      l.style.maxHeight = `${Math.max(120, Math.min(ALTO_MAXIMO, haciaArriba ? arriba : abajo))}px`
      l.style.left = `${Math.max(MARGEN, Math.min(r.left, ancho - l.offsetWidth - MARGEN))}px`
      l.style.top = haciaArriba ? 'auto' : `${r.bottom + MARGEN}px`
      l.style.bottom = haciaArriba ? `${alto - r.top + MARGEN}px` : 'auto'
      l.dataset.arriba = String(haciaArriba)
    }
    const alDesplazar = (e: Event) => e.target !== l && colocar()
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
    const afuera = (e: PointerEvent) => {
      const t = e.target as Node
      if (!boton.current?.contains(t) && !lista.current?.contains(t)) cerrar()
    }
    document.addEventListener('pointerdown', afuera)
    return () => document.removeEventListener('pointerdown', afuera)
  }, [abierto])

  // Deja a la vista la opción activa sin mover la página.
  useLayoutEffect(() => {
    const l = lista.current
    const o = l?.children[activa] as HTMLElement | undefined
    if (!abierto || !l || !o) return
    const fin = o.offsetTop + o.offsetHeight + 6
    if (o.offsetTop - 6 < l.scrollTop) l.scrollTop = o.offsetTop - 6
    else if (fin > l.scrollTop + l.clientHeight) l.scrollTop = fin - l.clientHeight
  }, [abierto, activa])

  function teclas(e: KeyboardEvent<HTMLButtonElement>) {
    const ultima = options.length - 1
    const destino = {
      ArrowDown: Math.min(activa + 1, ultima),
      ArrowUp: Math.max(activa - 1, 0),
      Home: 0,
      End: ultima,
      PageDown: Math.min(activa + 6, ultima),
      PageUp: Math.max(activa - 6, 0),
    }[e.key]
    if (e.key === 'Enter' || e.key === ' ') {
      conTeclado.current = true // El navegador lo convierte en clic.
    } else if (destino !== undefined) {
      if (!abierto && !e.key.startsWith('Arrow')) return
      e.preventDefault()
      if (abierto) setActiva(destino)
      else abrir()
    } else if (e.key === 'Escape' && abierto) {
      // Cierra solo la lista, no la ventana donde está.
      e.preventDefault()
      e.stopPropagation()
      cerrar()
    } else if (e.key === 'Tab' && abierto) {
      elegir(activa)
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Escribir las primeras letras lleva a esa opción.
      const seguido = e.timeStamp - escrito.current.hora < 700
      const texto = (seguido ? escrito.current.texto : '') + sinAcentos(e.key)
      escrito.current = { texto, hora: e.timeStamp }
      const i = options.findIndex((o) => sinAcentos(o.label).startsWith(texto))
      if (!abierto) abrir()
      if (i >= 0) setActiva(i)
    }
  }

  return (
    <>
      <button
        {...resto}
        ref={boton}
        type="button"
        role="combobox"
        className={`${s.boton} ${s[variante]} ${className}`}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-controls={abierto ? `${id}-lista` : undefined}
        aria-activedescendant={abierto ? `${id}-${activa}` : undefined}
        data-vacio={elegida < 0 || undefined}
        onClick={() => {
          const tecla = conTeclado.current
          conTeclado.current = false
          if (!abierto) abrir()
          else if (tecla) elegir(activa)
          else cerrar()
        }}
        onKeyDown={teclas}
        onBlur={cerrar}
      >
        <span key={value} className={s.texto}>
          {options[elegida]?.label ?? placeholder}
        </span>
        <i className={s.flecha} aria-hidden="true" />
      </button>
      {estado !== 'cerrado' &&
        createPortal(
          <ul
            ref={lista}
            id={`${id}-lista`}
            className={s.lista}
            role="listbox"
            aria-hidden={!abierto || undefined}
            data-saliendo={!abierto || undefined}
            onMouseDown={(e) => e.preventDefault()} // El foco se queda en el botón.
            onClick={(e) => e.stopPropagation()}
          >
            {options.map((o, i) => (
              <li
                key={o.value}
                id={`${id}-${i}`}
                role="option"
                aria-selected={i === elegida}
                data-activa={i === activa || undefined}
                onPointerMove={() => i !== activa && setActiva(i)}
                onClick={() => elegir(i)}
              >
                <span>{o.label}</span>
                {i === elegida && (
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <path d="m3 8.5 3.2 3.2L13 5" />
                  </svg>
                )}
              </li>
            ))}
          </ul>,
          lugar,
        )}
    </>
  )
}
