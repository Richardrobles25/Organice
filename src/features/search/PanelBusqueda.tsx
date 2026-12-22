import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import { aPerfil } from '@/features/catalog/perfil/enlace'
import { Logo } from '@/features/catalog/perfil/Logo'
import { Icon } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { aDireccion, aFicha, CATEGORIAS, ultimaBusqueda } from './busqueda'
import { diaDeInicio } from './dia'
import { conFiltros, SIN_FILTROS } from './filtros'
import s from './panel.module.css'
import {
  aBusquedaTexto,
  borrarRecientes,
  buscarNegocios,
  buscarTexto,
  detalleNegocio,
  guardarReciente,
  leerRecientes,
  MIN_LETRAS,
  resaltar,
  sinAcentos,
  type Hallazgo,
  type NegocioHallado,
} from './texto'

// RF-015 · Buscador por nombre o palabra clave, con sugerencias mientras se escribe.
// Figma: "Inicio · escritorio · búsqueda abierta" y "Búsqueda · autocompletado".

const SUGERENCIAS = 6
const NEGOCIOS = 3
const ESPERA_MS = 220
const UNIDAD = { fijo: '', persona: ' por persona', hora: ' por hora', dia: ' por día' } as const

type Estado =
  | { texto: string; hallazgos: Hallazgo[]; total: number; negocios: NegocioHallado[] }
  | { texto: string; error: true }

export function PanelBusqueda({
  onCerrar,
  inicial = '',
}: {
  onCerrar: () => void
  /** Lo que ya se buscó, para corregirlo en vez de escribirlo otra vez. */
  inicial?: string
}) {
  const { client } = useAuth()
  const navegar = useNavigate()
  const campo = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState(inicial)
  const [estado, setEstado] = useState<Estado>()
  const [recientes, setRecientes] = useState(leerRecientes)
  // Lo último que se buscó por fecha: sirve para decir quién está libre y para armar los enlaces.
  const [ultima] = useState(ultimaBusqueda)
  const limpio = texto.trim().replace(/\s+/g, ' ')
  const busca = limpio.length >= MIN_LETRAS

  useEffect(() => {
    campo.current?.focus()
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar()
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [onCerrar])

  // Se espera a que la persona deje de escribir un momento antes de preguntar a la base.
  useEffect(() => {
    if (!busca) return
    let activo = true
    const reloj = setTimeout(() => {
      Promise.all([
        buscarTexto(client, limpio, ultima.fecha, SUGERENCIAS),
        buscarNegocios(client, limpio, NEGOCIOS),
      ]).then(
        ([datos, negocios]) => activo && setEstado({ texto: limpio, ...datos, negocios }),
        () => activo && setEstado({ texto: limpio, error: true }),
      )
    }, ESPERA_MS)
    return () => {
      activo = false
      clearTimeout(reloj)
    }
  }, [client, limpio, busca, ultima.fecha])

  const elegir = () => {
    if (busca) guardarReciente(limpio)
    onCerrar()
  }
  const enviar = (e: FormEvent) => {
    e.preventDefault()
    if (!busca) return
    elegir()
    void navegar(aBusquedaTexto(limpio))
  }
  const aCategoria = (categoria: (typeof CATEGORIAS)[number]['slug'], zona?: string) => {
    const direccion = aDireccion({ ...ultima, categoria, fecha: ultima.fecha || diaDeInicio() })
    if (!zona) return direccion
    const [ruta, consulta] = direccion.split('?')
    return `${ruta}?${conFiltros(new URLSearchParams(consulta), { ...SIN_FILTROS, zonas: [zona] })}`
  }

  // Mientras llega lo nuevo se dejan las sugerencias anteriores, para que la lista no parpadee.
  const datos = busca && estado && !('error' in estado) ? estado : undefined
  const fallo = busca && estado && 'error' in estado && estado.texto === limpio
  const grupos = new Map<string, Hallazgo[]>()
  for (const h of datos?.hallazgos ?? []) {
    grupos.set(h.category_name, [...(grupos.get(h.category_name) ?? []), h])
  }
  const aguja = sinAcentos(limpio)
  const zonas = [
    ...new Map(
      (datos?.hallazgos ?? [])
        .filter((h) => h.colonia && sinAcentos(h.colonia).includes(aguja))
        .map((h) => [h.colonia as string, h.category_slug] as const),
    ),
  ]
  const categorias = busca ? CATEGORIAS.filter((c) => sinAcentos(c.nombre).includes(aguja)) : []
  const diaCorto = ultima.fecha ? `${ultima.fecha.slice(8)}/${ultima.fecha.slice(5, 7)}` : ''

  return (
    <div className={s.capa}>
      <div className={s.velo} onClick={onCerrar} aria-hidden="true" />
      <div className={s.panel} role="dialog" aria-label="Buscar un local o servicio">
        <form className={s.campo} role="search" onSubmit={enviar}>
          <Icon name="search" />
          <input
            ref={campo}
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Buscar un local o servicio"
            aria-label="Buscar un local o servicio"
            value={texto}
            maxLength={80}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button
            type="button"
            onClick={() => {
              if (!texto) return onCerrar()
              setTexto('')
              campo.current?.focus()
            }}
          >
            {texto ? 'Borrar' : 'Cerrar'}
          </button>
        </form>

        {!busca && (
          <div className={s.inicio}>
            {recientes.length > 0 && (
              <Pastillas
                titulo="Búsquedas recientes"
                accion={
                  <button
                    type="button"
                    className={s.enlace}
                    onClick={() => {
                      borrarRecientes()
                      setRecientes([])
                    }}
                  >
                    Borrar
                  </button>
                }
              >
                {recientes.map((r) => (
                  <li key={r}>
                    <Link className={s.pastilla} to={aBusquedaTexto(r)} onClick={onCerrar}>
                      {r}
                    </Link>
                  </li>
                ))}
              </Pastillas>
            )}
            <Pastillas titulo="Búsquedas populares">
              {CATEGORIAS.map((c) => (
                <li key={c.slug}>
                  <Link className={s.pastilla} to={aCategoria(c.slug)} onClick={onCerrar}>
                    {c.nombre}
                  </Link>
                </li>
              ))}
            </Pastillas>
          </div>
        )}

        {busca && (
          <div className={s.sugerencias} aria-live="polite" aria-busy={datos?.texto !== limpio}>
            {fallo && <p className={s.aviso}>No pudimos buscar. Revisa tu internet.</p>}
            {!datos && !fallo && <p className={s.aviso}>Buscando…</p>}
            {datos && !datos.total && !datos.negocios.length && !categorias.length && !fallo && (
              <p className={s.aviso}>
                No encontramos nada con “{datos.texto}”. Prueba con otra palabra.
              </p>
            )}

            {datos && datos.negocios.length > 0 && (
              <section>
                <h3 className={s.rotulo}>Negocios</h3>
                <ul>
                  {datos.negocios.map((n) => (
                    <li key={n.slug}>
                      <Link className={s.fila} to={aPerfil(n.slug, ultima)} onClick={elegir}>
                        <Logo chico nombre={n.name} url={n.logo} />
                        <span className={s.texto}>
                          <span className={s.nombre}>
                            <Resaltado texto={n.name} buscado={limpio} />
                          </span>
                          <span className={s.detalle}>{detalleNegocio(n)}</span>
                        </span>
                        <Flecha />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {[...grupos].map(([categoria, lista]) => (
              <section key={categoria}>
                <h3 className={s.rotulo}>{categoria}</h3>
                <ul>
                  {lista.map((h) => (
                    <li key={h.service_id}>
                      <Link
                        className={s.fila}
                        to={aFicha(h.slug, { ...ultima, categoria: h.category_slug }, h.service_id)}
                        onClick={elegir}
                      >
                        <span className={s.foto}>
                          {h.photo && <img src={h.photo} alt="" loading="lazy" />}
                        </span>
                        <span className={s.texto}>
                          <span className={s.nombre}>
                            <Resaltado texto={h.name} buscado={limpio} />
                          </span>
                          <span className={s.detalle}>
                            {[
                              h.business !== h.name && `De ${h.business}`,
                              h.capacity_max && `Hasta ${h.capacity_max} invitados`,
                              h.price_from !== null &&
                                `Desde ${formatMoney(h.price_from, { cents: false })}${UNIDAD[h.price_unit ?? 'fijo']}`,
                              !h.capacity_max && h.colonia,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </span>
                        {h.is_free && <span className={s.libre}>Libre {diaCorto}</span>}
                        <Flecha />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            {(zonas.length > 0 || categorias.length > 0) && (
              <section>
                <h3 className={s.rotulo}>Zonas y categorías</h3>
                <ul>
                  {zonas.map(([zona, categoria]) => (
                    <li key={zona}>
                      <Link className={s.fila} to={aCategoria(categoria, zona)} onClick={elegir}>
                        <span className={s.redondo}>
                          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                            />
                            <circle cx="12" cy="10" r="2.5" fill="currentColor" />
                          </svg>
                        </span>
                        <span className={s.texto}>
                          <span className={s.nombre}>
                            Zona <Resaltado texto={zona} buscado={limpio} />
                          </span>
                          <span className={s.detalle}>Ver lo que hay libre en esa zona</span>
                        </span>
                        <Flecha />
                      </Link>
                    </li>
                  ))}
                  {categorias.map((c) => (
                    <li key={c.slug}>
                      <Link className={s.fila} to={aCategoria(c.slug)} onClick={elegir}>
                        <span className={s.redondo}>
                          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                            <path
                              d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </span>
                        <span className={s.texto}>
                          <span className={s.nombre}>
                            <Resaltado texto={c.nombre} buscado={limpio} />
                          </span>
                          <span className={s.detalle}>
                            {diaCorto
                              ? `Ver todo lo libre el ${diaCorto}`
                              : 'Ver todo lo libre mañana'}
                          </span>
                        </span>
                        <Flecha />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {datos && datos.total > 0 && (
              <Link className={s.todos} to={aBusquedaTexto(limpio)} onClick={elegir}>
                <Icon name="search" size={16} />
                <strong>
                  {datos.total === 1
                    ? `Ver el resultado para “${datos.texto}”`
                    : `Ver los ${datos.total} resultados para “${datos.texto}”`}
                </strong>
                <span>Intro ↵</span>
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function Pastillas({
  titulo,
  accion,
  children,
}: {
  titulo: string
  accion?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={s.pastillas}>
      <h3>
        {titulo} {accion}
      </h3>
      <ul>{children}</ul>
    </section>
  )
}

function Resaltado({ texto, buscado }: { texto: string; buscado: string }) {
  return (
    <>
      {resaltar(texto, buscado).map((parte, i) =>
        parte.fuerte ? <strong key={i}>{parte.texto}</strong> : parte.texto,
      )}
    </>
  )
}

function Flecha() {
  return (
    <svg className={s.flecha} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="m6 3 5 5-5 5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
