import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useAuth } from '@/features/auth'
import { categoriaDe, type Categoria } from '@/features/search/busqueda'
import { Button, Icon } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { formatDate, formatMoney } from '@/shared/lib/formato'
import { MAXIMO, type Columna } from './comparador'
import { leerCandidatos, type Candidato } from './comparadorApi'
import s from './comparador.module.css'

// RF-025 · Ventana para elegir a quién comparar (Figma · "12 · Comparar · elegir otro salón").

type Props = {
  categoria: Categoria
  fecha: string
  invitados: number | null
  evento: string | null
  lista: string[]
  /** El negocio que se va a cambiar por otro; sin él, se agregan. */
  cambiar?: string
  /** Para "Precio parecido" y "Misma zona". */
  parecidoA?: Columna
  /** Ya está dentro de la ventana de comparar: usa su lugar y trae botón para regresar. */
  dentro?: boolean
  onCerrar: () => void
  onListo: (lista: string[]) => void
}

const sinAcentos = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function ElegirComparar({
  categoria,
  fecha,
  invitados,
  evento,
  lista,
  cambiar,
  parecidoA,
  dentro = false,
  onCerrar,
  onListo,
}: Props) {
  const { client, loading } = useAuth()
  const [candidatos, setCandidatos] = useState<Candidato[] | null>()
  const [texto, setTexto] = useState('')
  const [libres, setLibres] = useState(true)
  const [caben, setCaben] = useState(true)
  const [precio, setPrecio] = useState(false)
  const [zona, setZona] = useState(false)
  const [elegidos, setElegidos] = useState<string[]>([])

  useEffect(() => {
    if (loading) return
    let vigente = true
    leerCandidatos(client, categoria, fecha, evento).then(
      (l) => vigente && setCandidatos(l),
      () => vigente && setCandidatos(null),
    )
    return () => {
      vigente = false
    }
  }, [client, loading, categoria, fecha, evento])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [onCerrar])

  const nombre = categoriaDe(categoria).nombre.toLowerCase()
  const lugares = cambiar ? 1 : MAXIMO - lista.length
  const base = parecidoA?.servicio.precio
  const diaCorto = fecha ? formatDate(fecha).slice(0, 5) : ''
  const visibles = (candidatos ?? []).filter(
    (c) =>
      !lista.includes(c.slug) &&
      (!texto.trim() ||
        sinAcentos(`${c.nombre} ${c.colonia ?? ''}`).includes(sinAcentos(texto.trim()))) &&
      (!libres || c.libre !== false) &&
      (!caben || !invitados || !c.capacidad || c.capacidad >= invitados) &&
      (!precio ||
        !base ||
        (c.precio?.unidad === base.unit &&
          Math.abs(c.precio.monto - base.amount) <= base.amount * 0.3)) &&
      (!zona || !parecidoA?.colonia || c.colonia === parecidoA.colonia),
  )

  const alternar = (slug: string) =>
    setElegidos((antes) =>
      antes.includes(slug)
        ? antes.filter((x) => x !== slug)
        : lugares === 1
          ? [slug]
          : antes.length < lugares
            ? [...antes, slug]
            : antes,
    )

  // Solo en las categorías con cupo (un salón sí, un fotógrafo no).
  const hayCapacidad = (candidatos ?? []).some((c) => c.capacidad)
  const filtros: [string, boolean, (v: boolean) => void, boolean][] = [
    [`Libres el ${diaCorto}`, libres, setLibres, Boolean(fecha)],
    [`Capacidad para ${invitados}+`, caben, setCaben, Boolean(invitados) && hayCapacidad],
    ['Precio parecido', precio, setPrecio, Boolean(base)],
    ['Misma zona', zona, setZona, Boolean(parecidoA?.colonia)],
  ]

  const contenido = (
    <>
      <header>
        {dentro && (
          <button
            type="button"
            className={s.cerrar}
            aria-label="Regresar a la comparación"
            onClick={onCerrar}
          >
            ‹
          </button>
        )}
        <div>
          <h2 id="elegir-comparar">
            {cambiar ? 'Elige por cuál cambiarlo' : `Elige ${nombre} para comparar`}
          </h2>
          <p>
            {cambiar || lugares === 1 ? 'Elige uno' : `Puedes elegir hasta ${lugares}`}
            {fecha ? ` · para el ${formatDate(fecha)}` : ''}
          </p>
        </div>
        {!dentro && (
          <button type="button" className={s.cerrar} aria-label="Cerrar" onClick={onCerrar}>
            ×
          </button>
        )}
      </header>

      <div className={s.lista}>
        <label className={s.buscar}>
          <Icon name="search" size={18} />
          <input
            autoFocus
            type="search"
            aria-label="Buscar por nombre o zona"
            placeholder="Busca por nombre o zona"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </label>
        <div className={s.filtros} role="group" aria-label="Filtros">
          {filtros
            .filter(([, , , sirve]) => sirve)
            .map(([etiqueta, puesto, poner]) => (
              <button
                key={etiqueta}
                type="button"
                aria-pressed={puesto}
                onClick={() => poner(!puesto)}
              >
                {etiqueta}
              </button>
            ))}
        </div>

        {candidatos === undefined ? (
          <div className={s.hueso} aria-busy="true" />
        ) : candidatos === null ? (
          <p role="alert">No pudimos cargar la lista. Revisa tu internet y vuelve a abrirla.</p>
        ) : visibles.length === 0 ? (
          <p role="status">No hay más opciones con estos filtros. Prueba quitando alguno.</p>
        ) : (
          <ul>
            {visibles.map((c, i) => {
              const puesto = elegidos.includes(c.slug)
              return (
                <li key={c.slug} style={{ '--i': Math.min(i, 8) } as CSSProperties}>
                  <label
                    className={s.candidato}
                    data-elegido={puesto || undefined}
                    data-ocupado={c.libre === false || undefined}
                  >
                    {c.foto ? (
                      <img src={fotoChica(c.foto)} alt="" loading="lazy" />
                    ) : (
                      <span className={s.sinFoto} />
                    )}
                    <span className={s.quien}>
                      <strong>{c.nombre}</strong>
                      <small>
                        {[c.colonia, c.capacidad && `hasta ${c.capacidad} invitados`]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                      {c.libre !== null && (
                        <small data-tipo={c.libre ? 'libre' : 'ocupado'}>
                          <i className={s.punto} aria-hidden="true" />
                          {c.libre ? `Libre el ${diaCorto}` : `No está libre el ${diaCorto}`}
                        </small>
                      )}
                    </span>
                    <span className={s.cuanto}>
                      {c.precio && (
                        <strong>Desde {formatMoney(c.precio.monto, { cents: false })}</strong>
                      )}
                      {c.rating !== null && (
                        <small>
                          <Icon name="star" size={12} />
                          <span className="solo-lectores">Calificación</span>
                          {c.rating.toFixed(1)}
                        </small>
                      )}
                    </span>
                    <input
                      type="checkbox"
                      checked={puesto}
                      disabled={
                        c.libre === false || (!puesto && lugares > 1 && elegidos.length >= lugares)
                      }
                      onChange={() => alternar(c.slug)}
                    />
                  </label>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <footer>
        <p aria-live="polite">
          {cambiar ? lista.length : lista.length + elegidos.length} de {MAXIMO} elegidos
        </p>
        <Button variant="secondary" onClick={onCerrar}>
          Cancelar
        </Button>
        <Button
          disabled={elegidos.length === 0}
          onClick={() =>
            onListo(
              cambiar
                ? lista.map((x) => (x === cambiar ? elegidos[0] : x))
                : [...lista, ...elegidos],
            )
          }
        >
          {cambiar ? 'Cambiar' : lista.length ? 'Agregar' : 'Comparar'}
        </Button>
      </footer>
    </>
  )
  if (dentro) return contenido

  return createPortal(
    <div className={s.capa}>
      <div className={s.velo} onClick={onCerrar} aria-hidden="true" />
      <section
        className={s.ventana}
        role="dialog"
        aria-modal="true"
        aria-labelledby="elegir-comparar"
      >
        {contenido}
      </section>
    </div>,
    document.body,
  )
}
