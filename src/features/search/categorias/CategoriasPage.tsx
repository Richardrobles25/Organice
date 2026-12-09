import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { formatDate, formatDayMonth, todayIn } from '@/shared/lib/formato'
import { resumenCategorias, type ResumenCategoria } from '../api'
import { aDireccion, CATEGORIAS, ultimaBusqueda, type Categoria } from '../busqueda'
import { Flecha, IconoCategoria } from '../inicio/iconos'
import { Encabezado, Pestanas } from '../Marco'
import s from './categorias.module.css'

// RF-014 · "Ver todas": las 7 categorías con cuántos proveedores están libres.
// Figma: "Categorías · índice" (escritorio y celular).

/** Foto de cada categoría; mientras no haya, se enseña su icono. */
const FOTOS: Partial<Record<Categoria, string>> = {}

/** Otras palabras con las que alguien buscaría la categoría. */
const TAMBIEN: Record<Categoria, string> = {
  salones: 'jardín terraza local',
  catering: 'banquetes comida taquiza',
  espectaculos: 'dj música grupo show',
  mobiliario: 'sillas mesas carpas renta',
  decoracion: 'flores globos',
  fotografia: 'foto video',
  pasteleria: 'pastel postres mesa de dulces',
}

const sinAcentos = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

type Carga = { datos?: ResumenCategoria[] }

export function CategoriasPage() {
  const { client } = useAuth()
  // La fecha que se venía buscando; si no hay, la de hoy.
  const [busqueda] = useState(ultimaBusqueda)
  const [fecha] = useState(() => busqueda.fecha || todayIn())
  const [resumen, setResumen] = useState<Carga>()
  const [texto, setTexto] = useState('')

  useEffect(() => {
    let activo = true
    resumenCategorias(client, fecha).then(
      (datos) => activo && setResumen({ datos }),
      () => activo && setResumen({}),
    )
    return () => {
      activo = false
    }
  }, [client, fecha])

  const buscado = sinAcentos(texto.trim())
  const visibles = CATEGORIAS.filter((c) =>
    sinAcentos(`${c.nombre} ${TAMBIEN[c.slug]}`).includes(buscado),
  )
  const corta = formatDate(fecha).slice(0, 5)

  return (
    <div className={s.pagina}>
      <Encabezado celular={{ titulo: 'Categorías', atras: '/' }} />
      <main className={s.principal}>
        <nav className={s.ruta} aria-label="Ruta">
          <Link to="/">Inicio</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">Categorías</span>
        </nav>
        <div className={s.cabecera}>
          <div>
            <h1>Explora por categoría</h1>
            <p>
              Elige el servicio que necesitas. Los números son proveedores libres el{' '}
              {formatDayMonth(fecha)}.
            </p>
          </div>
          <input
            type="search"
            className={s.buscar}
            placeholder="Buscar una categoría"
            aria-label="Buscar una categoría"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
        </div>

        {resumen && !resumen.datos && (
          <Alert type="error" title="No pudimos contar los proveedores libres">
            Revisa tu internet y recarga la página.
          </Alert>
        )}

        {visibles.length === 0 ? (
          <p className={s.vacio} role="status">
            Ninguna categoría coincide con “{texto.trim()}”.
          </p>
        ) : (
          <ul className={s.rejilla}>
            {visibles.map((c) => {
              const libres = resumen?.datos?.find((r) => r.slug === c.slug)?.free_count
              const foto = FOTOS[c.slug]
              return (
                <li key={c.slug}>
                  <Link
                    className={s.tarjeta}
                    to={aDireccion({ categoria: c.slug, fecha, invitados: null })}
                  >
                    <span className={s.foto}>
                      {foto ? (
                        <>
                          <img src={foto} alt="" loading="lazy" />
                          <span className={s.insignia}>
                            <IconoCategoria slug={c.slug} />
                          </span>
                        </>
                      ) : (
                        <IconoCategoria slug={c.slug} />
                      )}
                    </span>
                    <span className={s.datos}>
                      <strong>{c.nombre}</strong>
                      <span>
                        {typeof libres === 'number'
                          ? `${libres} ${libres === 1 ? 'libre' : 'libres'} el ${corta}`
                          : resumen
                            ? 'Ver proveedores'
                            : 'Contando…'}
                      </span>
                    </span>
                    <span className={s.flecha}>
                      <Flecha lado="derecha-chica" />
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </main>
      <Pestanas />
    </div>
  )
}
