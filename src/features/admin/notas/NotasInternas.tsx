import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { formatDateTime } from '@/shared/lib/formato'
import { ErrorEquipo, nombreRoles, type Rol } from '../team/api'
import s from './Notas.module.css'

// Pieza 1.11 · Notas internas: lo que el equipo quiere recordar de un negocio o de una persona
// ("ya se le advirtió el…"). Solo las ve el equipo; no se editan ni se borran y cada una queda en la
// bitácora. Se usa en la ficha de un negocio y servirá igual en la de un cliente (Usuarios, B6).

export type EntidadNota = 'provider' | 'profile'

type Nota = { id: string; autor: string | null; roles: Rol[]; texto: string; creada: string }

async function leerNotas(client: SupabaseClient, entidad: EntidadNota, id: string) {
  const { data, error } = await client.rpc('notas_internas', { p_entidad: entidad, p_id: id })
  if (error) throw new ErrorEquipo(error.message, error.code)
  return (data ?? []) as Nota[]
}

async function agregarNota(
  client: SupabaseClient,
  entidad: EntidadNota,
  id: string,
  texto: string,
) {
  const { error } = await client.rpc('agregar_nota', {
    p_entidad: entidad,
    p_id: id,
    p_texto: texto,
  })
  if (error) throw new ErrorEquipo(error.message, error.code)
}

export function NotasInternas({
  entidad,
  id,
  className,
}: {
  entidad: EntidadNota
  id: string
  className?: string
}) {
  const { client } = useAuth()
  const [notas, setNotas] = useState<Nota[]>()
  const [texto, setTexto] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string>()
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let vigente = true
    leerNotas(client, entidad, id).then(
      (n) => vigente && setNotas(n),
      () => vigente && setNotas([]),
    )
    return () => {
      vigente = false
    }
  }, [client, entidad, id, version])

  async function guardar() {
    setGuardando(true)
    setError(undefined)
    try {
      await agregarNota(client, entidad, id, texto)
      setTexto('')
      setVersion((v) => v + 1)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <section className={className} aria-labelledby="notas-equipo">
      <h2 id="notas-equipo">
        Notas del equipo{notas && notas.length > 0 ? ` · ${notas.length}` : ''}
      </h2>
      <div className={s.nueva}>
        <textarea
          aria-label="Nueva nota"
          value={texto}
          maxLength={1000}
          placeholder="Escribe una nota para el equipo, como “Llamó para avisar que…”"
          onChange={(e) => setTexto(e.target.value)}
        />
        <div className={s.pie}>
          <span>Solo la ve el equipo. No se edita ni se borra.</span>
          <Button
            variant="secondary"
            loading={guardando}
            disabled={texto.trim().length < 3}
            onClick={() => void guardar()}
          >
            Guardar nota
          </Button>
        </div>
        {error && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </div>
      {notas?.length === 0 && <p className={s.vacia}>Todavía no hay notas.</p>}
      <ul className={s.lista}>
        {(notas ?? []).map((n) => (
          <li key={n.id} className={s.nota}>
            <div className={s.cab}>
              <strong>
                {n.autor ?? 'Alguien del equipo'}
                {n.roles.length > 0 ? ` · ${nombreRoles(n.roles)}` : ''}
              </strong>
              <small>{formatDateTime(n.creada)}</small>
            </div>
            <p>{n.texto}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
