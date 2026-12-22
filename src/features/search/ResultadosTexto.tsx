import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { aPerfil } from '@/features/catalog/perfil/enlace'
import { Logo } from '@/features/catalog/perfil/Logo'
import { useFavoritos } from '@/features/favorites'
import { Alert, Button, ProviderCard } from '@/shared/components'
import { formatMoney } from '@/shared/lib/formato'
import { aFicha, ultimaBusqueda } from './busqueda'
import s from './search.module.css'
import p from './panel.module.css'
import {
  buscarNegocios,
  buscarTexto,
  detalleNegocio,
  guardarReciente,
  MIN_LETRAS,
  type Hallazgo,
  type NegocioHallado,
} from './texto'

// RF-015 · Todos los servicios que coinciden con un texto ("Ver los N resultados") y, aparte, los
// negocios que se llaman así (RF-127).

const LIMITE = 60
const NEGOCIOS = 6
const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const

type Estado = {
  clave: string
  hallazgos?: Hallazgo[]
  total?: number
  negocios?: NegocioHallado[]
}

export function ResultadosTexto({ texto }: { texto: string }) {
  const { client } = useAuth()
  const { esFavorito, alternar } = useFavoritos()
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState<Estado>()
  const [ultima] = useState(ultimaBusqueda)
  const valido = texto.length >= MIN_LETRAS
  const clave = `${texto}#${intento}`

  useEffect(() => {
    if (!valido) return
    let activo = true
    guardarReciente(texto)
    Promise.all([
      buscarTexto(client, texto, ultima.fecha, LIMITE),
      buscarNegocios(client, texto, NEGOCIOS),
    ]).then(
      ([datos, negocios]) => activo && setEstado({ clave, ...datos, negocios }),
      () => activo && setEstado({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, texto, valido, ultima.fecha, clave])

  if (!valido) {
    return <p className={s.mensaje}>Escribe al menos {MIN_LETRAS} letras para buscar.</p>
  }
  // Mientras llega otra búsqueda se deja la anterior a la vista, atenuada.
  const cargando = estado?.clave !== clave
  if (!estado || (cargando && !estado.hallazgos)) {
    return (
      <p className={s.mensaje} role="status">
        Buscando “{texto}”…
      </p>
    )
  }
  if (!estado.hallazgos) {
    return (
      <div className={s.mensaje}>
        <Alert type="error" title="No pudimos buscar">
          Revisa tu internet y vuelve a intentarlo.
        </Alert>
        <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
          Reintentar
        </Button>
      </div>
    )
  }

  const { hallazgos, total = 0, negocios = [] } = estado
  return (
    <section
      className={`${s.resultados} ${p.buscado}`}
      aria-labelledby="titulo-texto"
      aria-busy={cargando}
    >
      <h1 id="titulo-texto">Resultados para “{texto}”</h1>
      <p role="status">
        {total} {total === 1 ? 'resultado' : 'resultados'}
        {total > hallazgos.length && ` · se muestran los primeros ${hallazgos.length}`}
      </p>
      {negocios.length > 0 && (
        <>
          <h2 className={p.grupo}>Negocios</h2>
          <ul className={p.negocios}>
            {negocios.map((n) => (
              <li key={n.slug}>
                <Link to={aPerfil(n.slug, ultima)}>
                  <Logo chico nombre={n.name} url={n.logo} />
                  <span>
                    <strong>{n.name}</strong>
                    <small>{detalleNegocio(n)}</small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {hallazgos.length > 0 && <h2 className={p.grupo}>Servicios</h2>}
        </>
      )}
      {hallazgos.length ? (
        <ul className={s.rejilla} key={estado.clave}>
          {hallazgos.map((h, i) => (
            <li key={h.service_id} style={{ '--i': Math.min(i, 9) } as never}>
              <ProviderCard
                name={h.name}
                business={h.business}
                detail={[
                  h.category_name,
                  h.capacity_max && `Hasta ${h.capacity_max} invitados`,
                  h.colonia,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                href={aFicha(h.slug, { ...ultima, categoria: h.category_slug }, h.service_id)}
                price={
                  h.price_from === null ? 'consultar' : formatMoney(h.price_from, { cents: false })
                }
                unit={UNIDAD[h.price_unit ?? 'fijo']}
                rating={h.rating_avg === null ? undefined : Number(h.rating_avg)}
                premium={h.premium}
                photo={h.photo ?? undefined}
                favorite={esFavorito(h.provider_id)}
                onToggleFavorite={() =>
                  alternar({ id: h.provider_id, name: h.business, photo: h.photo })
                }
              />
            </li>
          ))}
        </ul>
      ) : negocios.length ? null : (
        <div className={s.vacio}>
          <h2>No encontramos nada con “{texto}”</h2>
          <p>Revisa que esté bien escrito o prueba con otra palabra.</p>
        </div>
      )}
    </section>
  )
}
