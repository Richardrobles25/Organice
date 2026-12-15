import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { CATEGORIAS, type Categoria } from '@/features/search/busqueda'
import { Button, ProviderCard } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { leerOpciones, type Borrador, type Opcion } from './api'
import { alternarComparar, cuentas, MAX_COMPARAR, PASOS, type Elegido, type Grupo } from './armador'
import s from './armador.module.css'
import { Comparador } from './Comparador'

// Bloque A4 · RF-027, RF-029 y RF-025 · Un paso de servicios del Armador (salón, comida,
// espectáculo o extras): solo lo libre para la fecha y el turno de la fiesta, el presupuesto en
// tiempo real y el comparador de hasta tres opciones.

const dinero = (n: number) => formatMoney(n, { cents: false })
const nombreDe = (slug: string) => CATEGORIAS.find((c) => c.slug === slug)?.nombre ?? slug

export function Presupuesto({ evento, elegidos }: { evento: Borrador; elegidos: Elegido[] }) {
  const c = cuentas(elegidos, evento.presupuesto)
  const parte = evento.presupuesto ? Math.min(100, (c.total / evento.presupuesto) * 100) : 0
  return (
    <section className={s.presupuesto} aria-label="Presupuesto" data-excedido={c.excedente > 0}>
      <div>
        <strong aria-live="polite">Llevas {dinero(c.total)}</strong>
        {evento.presupuesto !== null && <span>de {dinero(evento.presupuesto)}</span>}
      </div>
      {evento.presupuesto !== null && (
        <div className={s.barra}>
          <span style={{ width: `${parte}%` }} />
        </div>
      )}
      {c.excedente > 0 && (
        <p role="alert">
          Te pasaste por {dinero(c.excedente)}. Las opciones van de menor a mayor precio: prueba con
          una más económica.
        </p>
      )}
    </section>
  )
}

type Props = {
  evento: Borrador
  grupo: Grupo
  elegidos: Elegido[]
  alCambiar: () => Promise<void>
  alIr: (paso: number) => void
}

export function Servicios({ evento, grupo, elegidos, alCambiar, alIr }: Props) {
  const [params, setParams] = useSearchParams()
  const pedida = params.get('categoria')
  const categoria: Categoria = grupo.categorias.find((c) => c === pedida) ?? grupo.categorias[0]
  const enEstePaso = elegidos.some((e) =>
    grupo.categorias.some((c) => c === e.category_slug && (e.booking_id !== null || e.available)),
  )
  const siguiente = PASOS[grupo.paso]

  return (
    <>
      {grupo.categorias.length > 1 && (
        <nav className={s.pastillas} aria-label="Categorías">
          {grupo.categorias.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={c === categoria}
              onClick={() =>
                setParams({ paso: String(grupo.paso), categoria: c }, { preventScrollReset: true })
              }
            >
              {nombreDe(c)}
              {elegidos.some((e) => e.category_slug === c) && (
                <span className={s.palomita} aria-label="con servicio elegido">
                  ✓
                </span>
              )}
            </button>
          ))}
        </nav>
      )}
      <Presupuesto evento={evento} elegidos={elegidos} />
      {/* La clave reinicia la comparación al cambiar de categoría o de datos de la fiesta. */}
      <Opciones
        key={`${categoria}|${evento.fecha}|${evento.invitados}|${evento.momento}`}
        evento={evento}
        categoria={categoria}
        elegidos={elegidos}
        alCambiar={alCambiar}
      />
      <div className={s.pie}>
        <Button
          variant={enEstePaso ? 'primary' : 'secondary'}
          fullWidth
          onClick={() => alIr(grupo.paso + 1)}
        >
          {enEstePaso ? `Siguiente: ${siguiente}` : `Saltar este paso`}
        </Button>
        <div className={s.dosEnlaces}>
          <button type="button" className={s.enlace} onClick={() => alIr(grupo.paso - 1)}>
            Regresar
          </button>
          <Link to="/cuenta/eventos" className={s.enlace}>
            Guardar y continuar después
          </Link>
        </div>
      </div>
    </>
  )
}

function Opciones({
  evento,
  categoria,
  elegidos,
  alCambiar,
}: {
  evento: Borrador
  categoria: Categoria
  elegidos: Elegido[]
  alCambiar: () => Promise<void>
}) {
  const { client } = useAuth()
  const [opciones, setOpciones] = useState<Opcion[] | null>()
  const [comparar, setComparar] = useState<string[]>([])
  const [viendo, setViendo] = useState(false)

  useEffect(() => {
    let vigente = true
    leerOpciones(client, evento.id, categoria).then(
      (lista) => vigente && setOpciones(lista),
      () => vigente && setOpciones(null),
    )
    return () => {
      vigente = false
    }
  }, [client, evento.id, categoria])

  if (opciones === undefined) return <div className={s.cargando} aria-busy="true" />
  if (opciones === null)
    return <p className={s.vacio}>No pudimos cargar los servicios. Revisa tu internet.</p>
  if (opciones.length === 0)
    return (
      <p className={s.vacio}>
        No hay {nombreDe(categoria).toLowerCase()} libre para tu fecha y turno. Puedes saltar este
        paso o <Link to="?paso=1">cambiar la fecha</Link>.
      </p>
    )

  const puesto = (servicio: string) => elegidos.some((e) => e.service_id === servicio)
  // Una tarjeta por proveedor, con su servicio más económico (las opciones llegan por precio).
  const vistos = new Set<string>()
  const negocios = opciones
    .filter((o) => !vistos.has(o.provider_id) && vistos.add(o.provider_id))
    .map((o) => ({
      ...o,
      puesto: opciones.some((x) => x.provider_id === o.provider_id && puesto(x.service_id)),
    }))
  const lleno = comparar.length >= MAX_COMPARAR
  const elegidas = comparar
    .map((id) => opciones.find((o) => o.service_id === id))
    .filter((o): o is Opcion => o !== undefined)

  return (
    <>
      <ul className={s.opciones}>
        {negocios.map((n, i) => {
          const marcado = comparar.includes(n.service_id)
          return (
            <li key={n.provider_id} style={{ '--i': Math.min(i, 8) } as React.CSSProperties}>
              {/* La misma tarjeta del inicio: abre la ficha del proveedor, ya con esta fiesta. */}
              <ProviderCard
                name={n.provider_name}
                detail={[n.capacity_max && `Hasta ${n.capacity_max} invitados`, n.colonia]
                  .filter(Boolean)
                  .join(' · ')}
                href={`/negocio/${n.provider_slug}?${new URLSearchParams({ evento: evento.id, categoria })}`}
                price={dinero(n.total)}
                unit="tu fiesta"
                rating={n.rating_avg ?? undefined}
                photo={n.photo ?? undefined}
                status={n.puesto ? { label: '✓ En tu fiesta' } : undefined}
              />
              <label className={s.comparar}>
                <input
                  type="checkbox"
                  checked={marcado}
                  disabled={!marcado && lleno}
                  aria-label={`Comparar ${n.provider_name}`}
                  onChange={() => {
                    const nueva = alternarComparar(comparar, n.service_id)
                    setComparar(nueva)
                    if (nueva.length < 2) setViendo(false)
                  }}
                />
                Comparar
              </label>
            </li>
          )
        })}
      </ul>

      {comparar.length > 0 && !viendo && (
        <div className={s.barraComparar} role="status">
          <span>
            {comparar.length} de {MAX_COMPARAR} para comparar
            {comparar.length < 2 && ' · elige otra'}
          </span>
          <Button disabled={comparar.length < 2} onClick={() => setViendo(true)}>
            Comparar {comparar.length}
          </Button>
        </div>
      )}
      {viendo && elegidas.length >= 2 && (
        <Comparador
          evento={evento.id}
          opciones={elegidas}
          puesto={puesto}
          alCambiar={alCambiar}
          alCerrar={() => setViendo(false)}
          alQuitar={(id) => {
            const nueva = comparar.filter((x) => x !== id)
            setComparar(nueva)
            if (nueva.length < 2) setViendo(false)
          }}
        />
      )}
    </>
  )
}
