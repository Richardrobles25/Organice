import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Encabezado, type EncabezadoProps } from './AppHeader'
import { Pestanas, type Tab } from './BottomNav'
import { BarraContext, crearTablero, PestanasContext, type Tablero } from './barra-fija'
import s from './BarraFija.module.css'

// El encabezado y las pestañas de abajo existen una sola vez, fuera de las pantallas: al cambiar de
// pantalla se quedan quietos y solo se mueve la línea de la opción marcada. Cada pantalla sigue
// poniendo `AppHeader` y `BottomNav`; aquí adentro solo mandan sus datos y apartan su espacio.

/** Da a las pantallas de adentro un encabezado y unas pestañas que no se vuelven a crear. */
export function BarrasFijas({
  completar = (p) => p,
  children,
}: {
  /** Último ajuste a lo que pide la pantalla, para que la barra sea igual en todas. */
  completar?: (props: EncabezadoProps) => EncabezadoProps
  children: ReactNode
}) {
  const [barra] = useState(() => crearTablero<EncabezadoProps>())
  const [pestanas] = useState(() => crearTablero<Tab[]>())
  return (
    <BarraContext value={barra}>
      <PestanasContext value={pestanas}>
        <Arriba tablero={barra} completar={completar} />
        {children}
        <Abajo tablero={pestanas} />
      </PestanasContext>
    </BarraContext>
  )
}

/** Lo último que pidió la pantalla; `null` si la pantalla no lleva barra. */
function useTablero<T>(tablero: Tablero<T>) {
  const [valor, setValor] = useState<T | null>(null)
  useLayoutEffect(() => tablero.escuchar(() => setValor(tablero.leer())), [tablero])
  return valor
}

/** Deja el alto de la barra en una variable de CSS para que la pantalla aparte su espacio. */
function useAlto(variable: string, visible: boolean) {
  const caja = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const c = caja.current
    if (!visible || !c) return
    const medir = () =>
      document.documentElement.style.setProperty(variable, `${c.getBoundingClientRect().height}px`)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const o = new ResizeObserver(medir)
    o.observe(c)
    return () => o.disconnect()
  }, [variable, visible])
  return caja
}

function Arriba({
  tablero,
  completar,
}: {
  tablero: Tablero<EncabezadoProps>
  completar: (props: EncabezadoProps) => EncabezadoProps
}) {
  const props = useTablero(tablero)
  const { pathname } = useLocation()
  const caja = useAlto('--alto-barra', props !== null)
  if (!props) return null
  return (
    <div ref={caja} className={s.arriba} data-celular={props.celular ? '' : undefined}>
      <Encabezado {...completar(props)} ruta={pathname} />
    </div>
  )
}

function Abajo({ tablero }: { tablero: Tablero<Tab[]> }) {
  const tabs = useTablero(tablero)
  const caja = useAlto('--alto-pestanas', tabs !== null)
  // El espacio apartado desaparece junto con las pestañas.
  useEffect(() => {
    if (!tabs) document.documentElement.style.removeProperty('--alto-pestanas')
  }, [tabs])
  if (!tabs) return null
  return (
    <div ref={caja} className={s.abajo}>
      <Pestanas tabs={tabs} />
    </div>
  )
}
