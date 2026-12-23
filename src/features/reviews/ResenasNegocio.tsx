import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { cuantas, leerResenas, MINIMO_RESUMEN, type Filtro, type ResenasDeNegocio } from './api'
import { ResumenResenas, TarjetaResena } from './Piezas'
import s from './Resenas.module.css'

// RF-043 · Las reseñas publicadas de un negocio, en su perfil y en la ficha de cada servicio:
// promedio, filtros por estrellas o con fotos, y de 10 en 10.

export function ResenasNegocio({
  proveedor,
  negocio,
  muestra,
  todas,
  alCargar,
}: {
  proveedor: string
  negocio: string
  /** Solo las primeras, sin filtros. */
  muestra?: number
  /** Con `muestra`: a dónde lleva "Ver todas" (un enlace) o qué abre. */
  todas?: string | (() => void)
  /** Cuando ya se ven (para bajar hasta ellas desde un enlace). */
  alCargar?: () => void
}) {
  const { client } = useAuth()
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [datos, setDatos] = useState<ResenasDeNegocio | null>()
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  const avisar = useRef(alCargar)

  useEffect(() => {
    let vigente = true
    leerResenas(client, proveedor, filtro).then(
      (d) => {
        if (!vigente) return
        setDatos(d?.resenas ? d : null)
        setCargando(false)
      },
      () => {
        if (!vigente) return
        setError(true)
        setCargando(false)
      },
    )
    return () => {
      vigente = false
    }
  }, [client, proveedor, filtro, intento])

  const listo = datos !== undefined
  useEffect(() => {
    if (listo) avisar.current?.()
  }, [listo])

  const verMas = async () => {
    setCargando(true)
    try {
      const mas = await leerResenas(client, proveedor, filtro, datos!.resenas.length)
      setDatos((d) => {
        if (!d || !mas) return d
        // Si alguien publicó mientras tanto, la última de antes llega otra vez.
        const ya = new Set(d.resenas.map((r) => r.id))
        return { ...mas, resenas: [...d.resenas, ...mas.resenas.filter((r) => !ya.has(r.id))] }
      })
    } catch {
      setError(true)
    } finally {
      setCargando(false)
    }
  }

  if (error)
    return (
      <p className={s.apoyo}>
        No pudimos cargar las reseñas.{' '}
        <button
          type="button"
          className={s.enlace}
          onClick={() => {
            setError(false)
            setCargando(true)
            setIntento((n) => n + 1)
          }}
        >
          Intentar de nuevo
        </button>
      </p>
    )
  if (datos === undefined) return <div className={s.cargando} aria-busy="true" />
  if (!datos?.total)
    return (
      <p className={s.apoyo}>
        Todavía no hay reseñas. Solo opinan clientes que apartaron por ORGANICE y ya tuvieron su
        evento.
      </p>
    )

  const visibles = muestra ? datos.resenas.slice(0, muestra) : datos.resenas
  const delFiltro =
    filtro === 'todas'
      ? datos.total
      : filtro === 'fotos'
        ? datos.con_fotos
        : datos.estrellas[5 - Number(filtro)]!
  type Opcion = { valor: Filtro; texto: string; n: number }
  const filtros = [
    { valor: 'todas', texto: 'Todas', n: datos.total },
    ...datos.estrellas.map((n, i): Opcion => ({
      valor: `${5 - i}` as Filtro,
      texto: i === 4 ? '1 estrella' : `${5 - i} estrellas`,
      n,
    })),
    { valor: 'fotos', texto: 'Con fotos', n: datos.con_fotos },
  ] satisfies Opcion[]

  return (
    <div className={s.negocio}>
      <ResumenResenas r={datos} />
      {!muestra && datos.total >= MINIMO_RESUMEN && (
        <div className={s.filtros} role="group" aria-label="Filtrar reseñas">
          {filtros
            .filter((f) => f.n > 0)
            .map((f) => (
              <button
                key={f.valor}
                type="button"
                aria-pressed={f.valor === filtro}
                onClick={() => {
                  if (f.valor === filtro) return
                  setCargando(true)
                  setFiltro(f.valor)
                }}
              >
                {f.texto} <small>{f.n}</small>
              </button>
            ))}
        </div>
      )}
      <ul className={s.lista} aria-busy={cargando || undefined}>
        {visibles.map((r) => (
          <TarjetaResena key={r.id} r={r} negocio={negocio} />
        ))}
      </ul>
      {muestra
        ? datos.total > visibles.length &&
          todas &&
          (typeof todas === 'string' ? (
            <Link to={todas} className={s.enlace}>
              Ver las {cuantas(datos.total)}
            </Link>
          ) : (
            <button type="button" className={s.enlace} onClick={todas}>
              Ver las {cuantas(datos.total)}
            </button>
          ))
        : datos.resenas.length < delFiltro && (
            <button
              type="button"
              className={s.contorno}
              disabled={cargando}
              onClick={() => void verMas()}
            >
              Ver más reseñas
            </button>
          )}
    </div>
  )
}
