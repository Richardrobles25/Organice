import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Button, Checkbox } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import type { Resultado } from './api'
import {
  aplicarFiltros,
  CALIFICACIONES,
  CAPACIDADES,
  cuantosFiltros,
  opcionesDe,
  ORDENES,
  SIN_FILTROS,
  type Filtros,
} from './filtros'
import s from './filtros.module.css'

// RF-016 y RF-017 · Barra de filtros y orden de los resultados.
// Figma: "Resultados · lista", "Resultados · filtro de precio" y "Resultados · orden abierto".

type Props = {
  /** Todo lo libre ese día, antes de filtrar. */
  proveedores: Resultado[]
  filtros: Filtros
  /** "evento", "persona"… para el título del filtro de precio. */
  unidad: string
  onCambiar: (filtros: Filtros) => void
}

type Abierto = 'precio' | 'zona' | 'calificacion' | 'capacidad' | 'incluye' | 'orden' | null

export function BarraFiltros({ proveedores, filtros, unidad, onCambiar }: Props) {
  const [abierto, setAbierto] = useState<Abierto>(null)
  // Lo que se va marcando dentro de un filtro abierto; se aplica al tocar "Mostrar resultados".
  const [borrador, setBorrador] = useState(filtros)
  const opciones = opcionesDe(proveedores)
  const dinero = (n: number) => formatMoney(n, { cents: false })

  const abrir = (cual: Abierto) => {
    setBorrador(filtros)
    setAbierto((actual) => (actual === cual ? null : cual))
  }
  const aplicar = (nuevos: Filtros) => {
    onCambiar(nuevos)
    setAbierto(null)
  }
  const cuenta = aplicarFiltros(proveedores, borrador).length
  const pie = (limpio: Partial<Filtros>) => (
    <div className={s.pie}>
      <button
        type="button"
        className={s.limpiar}
        onClick={() => aplicar({ ...filtros, ...limpio })}
      >
        Limpiar
      </button>
      <Button onClick={() => aplicar(borrador)}>
        Mostrar {cuenta} {cuenta === 1 ? 'resultado' : 'resultados'}
      </Button>
    </div>
  )
  const comunes = { abierto, onAbrir: abrir, onCerrar: () => setAbierto(null) }
  const alternar = (lista: string[], valor: string) =>
    lista.includes(valor) ? lista.filter((v) => v !== valor) : [...lista, valor]

  const hayPrecio = filtros.precioMin !== null || filtros.precioMax !== null
  const puestos = cuantosFiltros(filtros)

  return (
    <div className={s.barra}>
      <div className={s.filtros} role="group" aria-label="Filtros">
        {opciones.precio.maximo > opciones.precio.minimo && (
          <Desplegable
            {...comunes}
            cual="precio"
            titulo={`Precio por ${unidad}`}
            activo={hayPrecio}
            etiqueta={
              hayPrecio
                ? [
                    filtros.precioMin !== null && `Desde ${dinero(filtros.precioMin)}`,
                    filtros.precioMax !== null && `hasta ${dinero(filtros.precioMax)}`,
                  ]
                    .filter(Boolean)
                    .join(' ')
                    .replace(/^h/, 'H')
                : 'Precio'
            }
          >
            <RangoPrecio
              limites={opciones.precio}
              minimo={borrador.precioMin}
              maximo={borrador.precioMax}
              onCambiar={(precioMin, precioMax) =>
                setBorrador({ ...borrador, precioMin, precioMax })
              }
            />
            {pie({ precioMin: null, precioMax: null })}
          </Desplegable>
        )}

        {opciones.zonas.length > 1 && (
          <Desplegable
            {...comunes}
            cual="zona"
            titulo="Zona"
            activo={filtros.zonas.length > 0}
            etiqueta={
              filtros.zonas.length === 1
                ? filtros.zonas[0]
                : filtros.zonas.length
                  ? `Zona · ${filtros.zonas.length}`
                  : 'Zona'
            }
          >
            <p className={s.nota}>Colonias de Tepic con opciones libres ese día.</p>
            <div className={s.casillas}>
              {opciones.zonas.map((zona) => (
                <Checkbox
                  key={zona}
                  checked={borrador.zonas.includes(zona)}
                  onChange={() =>
                    setBorrador({ ...borrador, zonas: alternar(borrador.zonas, zona) })
                  }
                >
                  {zona}
                </Checkbox>
              ))}
            </div>
            {pie({ zonas: [] })}
          </Desplegable>
        )}

        <Desplegable
          {...comunes}
          cual="calificacion"
          titulo="Calificación"
          activo={filtros.calificacion !== null}
          etiqueta={
            filtros.calificacion === null ? 'Calificación' : `${filtros.calificacion}+ estrellas`
          }
        >
          <Opciones
            nombre="calificacion"
            valor={borrador.calificacion}
            opciones={[
              { valor: null, nombre: 'Cualquiera' },
              ...CALIFICACIONES.map((c) => ({ valor: c, nombre: `${c} estrellas o más` })),
            ]}
            onElegir={(calificacion) => setBorrador({ ...borrador, calificacion })}
          />
          {pie({ calificacion: null })}
        </Desplegable>

        {opciones.hayCapacidad && (
          <Desplegable
            {...comunes}
            cual="capacidad"
            titulo="Capacidad"
            activo={filtros.capacidad !== null}
            etiqueta={filtros.capacidad === null ? 'Capacidad' : `Capacidad ${filtros.capacidad}+`}
          >
            <Opciones
              nombre="capacidad"
              valor={borrador.capacidad}
              opciones={[
                { valor: null, nombre: 'Cualquiera' },
                ...CAPACIDADES.map((c) => ({ valor: c, nombre: `${c} personas o más` })),
              ]}
              onElegir={(capacidad) => setBorrador({ ...borrador, capacidad })}
            />
            {pie({ capacidad: null })}
          </Desplegable>
        )}

        {opciones.incluye.length > 0 && (
          <Desplegable
            {...comunes}
            cual="incluye"
            titulo="Servicios incluidos"
            activo={filtros.incluye.length > 0}
            etiqueta={
              filtros.incluye.length === 1
                ? filtros.incluye[0]
                : filtros.incluye.length
                  ? `Incluye · ${filtros.incluye.length}`
                  : 'Servicios incluidos'
            }
          >
            <p className={s.nota}>Solo se muestran los que incluyen todo lo que marques.</p>
            <div className={s.casillas}>
              {opciones.incluye.map((cosa) => (
                <Checkbox
                  key={cosa}
                  checked={borrador.incluye.includes(cosa)}
                  onChange={() =>
                    setBorrador({ ...borrador, incluye: alternar(borrador.incluye, cosa) })
                  }
                >
                  {cosa}
                </Checkbox>
              ))}
            </div>
            {pie({ incluye: [] })}
          </Desplegable>
        )}

        {puestos > 0 && (
          <button
            type="button"
            className={s.quitar}
            onClick={() => aplicar({ ...SIN_FILTROS, orden: filtros.orden })}
          >
            Quitar filtros
          </button>
        )}
      </div>

      <div className={s.orden}>
        <Desplegable
          {...comunes}
          cual="orden"
          titulo="Ordenar"
          alDerecha
          etiqueta={
            <>
              <span className={s.tenue}>Ordenar:</span>{' '}
              <strong>{ORDENES.find((o) => o.valor === filtros.orden)?.nombre}</strong>
            </>
          }
        >
          <Opciones
            nombre="orden"
            valor={filtros.orden}
            opciones={ORDENES.map((o) => ({ valor: o.valor, nombre: o.nombre }))}
            onElegir={(orden) => aplicar({ ...filtros, orden })}
          />
        </Desplegable>
      </div>
    </div>
  )
}

/** Un botón de la barra con su cuadro flotante (en celular sube desde abajo). */
function Desplegable({
  cual,
  abierto,
  onAbrir,
  onCerrar,
  etiqueta,
  titulo,
  activo = false,
  alDerecha = false,
  children,
}: {
  cual: Exclude<Abierto, null>
  abierto: Abierto
  onAbrir: (cual: Abierto) => void
  onCerrar: () => void
  etiqueta: ReactNode
  titulo: string
  activo?: boolean
  alDerecha?: boolean
  children: ReactNode
}) {
  const caja = useRef<HTMLDivElement>(null)
  const boton = useRef<HTMLButtonElement>(null)
  const idTitulo = useId()
  const visible = abierto === cual

  useEffect(() => {
    if (!visible) return
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) onCerrar()
    }
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      onCerrar()
      boton.current?.focus()
    }
    document.addEventListener('pointerdown', fuera)
    document.addEventListener('keydown', tecla)
    return () => {
      document.removeEventListener('pointerdown', fuera)
      document.removeEventListener('keydown', tecla)
    }
  }, [visible, onCerrar])

  return (
    <div className={s.desplegable} ref={caja}>
      <button
        ref={boton}
        type="button"
        className={s.pastilla}
        data-activo={activo || undefined}
        aria-haspopup="dialog"
        aria-expanded={visible}
        onClick={() => onAbrir(cual)}
      >
        <span>{etiqueta}</span>
        <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
          <path
            d="m4 6 4 4 4-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {visible && (
        <>
          <div className={s.velo} aria-hidden="true" onClick={onCerrar} />
          <div
            className={s.cuadro}
            data-derecha={alDerecha || undefined}
            role="dialog"
            aria-labelledby={idTitulo}
          >
            <h2
              id={idTitulo}
              className={s.tituloCuadro}
              data-oculto={cual === 'orden' || undefined}
            >
              {titulo}
            </h2>
            {children}
          </div>
        </>
      )}
    </div>
  )
}

/** Lista de opciones de una sola elección. */
function Opciones<T extends string | number | null>({
  nombre,
  valor,
  opciones,
  onElegir,
}: {
  nombre: string
  valor: T
  opciones: { valor: T; nombre: string }[]
  onElegir: (valor: T) => void
}) {
  return (
    <div className={s.opciones} role="radiogroup">
      {opciones.map((o) => (
        <label key={String(o.valor)} className={s.opcion}>
          <input
            type="radio"
            name={nombre}
            checked={o.valor === valor}
            onChange={() => onElegir(o.valor)}
            onClick={() => o.valor === valor && onElegir(o.valor)}
          />
          <span>{o.nombre}</span>
        </label>
      ))}
    </div>
  )
}

/** Barra con dos perillas y los cuadros de mínimo y máximo. */
function RangoPrecio({
  limites,
  minimo,
  maximo,
  onCambiar,
}: {
  limites: { minimo: number; maximo: number; paso: number }
  minimo: number | null
  maximo: number | null
  onCambiar: (minimo: number | null, maximo: number | null) => void
}) {
  const acotar = (n: number) => Math.min(limites.maximo, Math.max(limites.minimo, n))
  const desde = acotar(minimo ?? limites.minimo)
  const hasta = Math.max(desde, acotar(maximo ?? limites.maximo))
  const ancho = limites.maximo - limites.minimo
  const pct = (n: number) => `${((n - limites.minimo) / ancho) * 100}%`
  // En el tope no se guarda nada: así "sin mínimo" y "sin máximo" no filtran a quien cambie de precio.
  const avisar = (a: number, b: number) =>
    onCambiar(a <= limites.minimo ? null : a, b >= limites.maximo ? null : b)
  const escrito = (texto: string, respaldo: number) => {
    const n = Number(texto.replace(/\D/g, ''))
    return texto.trim() && Number.isFinite(n) ? n : respaldo
  }

  return (
    <>
      <div className={s.rango} style={{ '--desde': pct(desde), '--hasta': pct(hasta) } as never}>
        <input
          type="range"
          aria-label="Precio mínimo"
          min={limites.minimo}
          max={limites.maximo}
          step={limites.paso}
          value={desde}
          onChange={(e) => avisar(Math.min(Number(e.target.value), hasta), hasta)}
        />
        <input
          type="range"
          aria-label="Precio máximo"
          min={limites.minimo}
          max={limites.maximo}
          step={limites.paso}
          value={hasta}
          onChange={(e) => avisar(desde, Math.max(Number(e.target.value), desde))}
        />
      </div>
      <div className={s.cuadros}>
        <label className={s.cuadroPrecio}>
          <span>Mínimo</span>
          <input
            inputMode="numeric"
            value={`$${(minimo ?? limites.minimo).toLocaleString('es-MX')}`}
            onChange={(e) => onCambiar(escrito(e.target.value, limites.minimo) || null, maximo)}
          />
        </label>
        <label className={s.cuadroPrecio}>
          <span>Máximo</span>
          <input
            inputMode="numeric"
            value={`$${(maximo ?? limites.maximo).toLocaleString('es-MX')}`}
            onChange={(e) => onCambiar(minimo, escrito(e.target.value, limites.maximo))}
          />
        </label>
      </div>
    </>
  )
}
