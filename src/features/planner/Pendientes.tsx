import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerPendientes, marcarPendiente } from './api'
import { nombreTipo, resolverPendientes, type Elegido, type Pendiente } from './armador'
import s from './armador.module.css'

// Bloque A4 · RF-028 · Lista de pendientes según el tipo de evento: lo esencial y lo opcional.
// Lo que se resuelve con un servicio se palomea solo cuando la fiesta ya tiene uno de esa
// categoría; lo demás lo marca el cliente. Los recordatorios llegan con `notify` (bloque B4).

type Props = {
  evento: string
  tipo: string | null
  elegidos: Elegido[]
  /** Lleva al paso donde se elige esa categoría. */
  alElegir: (categoria: string) => void
}

export function Pendientes({ evento, tipo, elegidos, alElegir }: Props) {
  const { client } = useAuth()
  const [lista, setLista] = useState<Pendiente[] | null>()

  useEffect(() => {
    let vigente = true
    leerPendientes(client, evento).then(
      (l) => vigente && setLista(l),
      () => vigente && setLista(null),
    )
    return () => {
      vigente = false
    }
  }, [client, evento, tipo])

  if (lista === undefined) return <div className={s.cargando} aria-busy="true" />
  if (lista === null || lista.length === 0) return null

  const r = resolverPendientes(lista, elegidos)

  async function marcar(id: string, hecho: boolean) {
    const antes = lista
    setLista((l) => l?.map((p) => (p.id === id ? { ...p, hecho } : p)))
    try {
      await marcarPendiente(client, id, hecho)
    } catch {
      setLista(antes)
    }
  }

  const grupo = (titulo: string, filas: typeof r.filas) =>
    filas.length > 0 && (
      <div>
        <h3>{titulo}</h3>
        <ul className={s.pendientes}>
          {filas.map((p) => (
            <li key={p.id} data-listo={p.listo}>
              <label>
                <input
                  type="checkbox"
                  checked={p.listo}
                  disabled={p.porServicio}
                  onChange={(e) => void marcar(p.id, e.target.checked)}
                />
                <span>
                  {p.titulo}
                  {p.porServicio && <small> · ya está en tu fiesta</small>}
                </span>
              </label>
              {!p.listo && p.categoria && (
                <button
                  type="button"
                  className={s.enlace}
                  aria-label={`Elegir ${p.titulo.toLowerCase()}`}
                  onClick={() => alElegir(p.categoria!)}
                >
                  Elegir
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    )

  return (
    <section className={s.tarjeta} aria-labelledby="pendientes">
      <div className={s.comparadorCabeza}>
        <h2 id="pendientes">Tus pendientes</h2>
        <span className={s.atenuado}>
          {nombreTipo(tipo)} · {r.hechos} de {r.filas.length} listos
        </span>
      </div>
      {r.faltanEsenciales > 0 && (
        <p className={s.atenuado} role="status">
          {r.faltanEsenciales === 1
            ? 'Te falta 1 esencial.'
            : `Te faltan ${r.faltanEsenciales} esenciales.`}
        </p>
      )}
      {grupo('Esenciales', r.esenciales)}
      {grupo('Opcionales', r.opcionales)}
    </section>
  )
}
