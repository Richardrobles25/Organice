// RF-026 · Qué negocios tiene guardados la persona. Vive fuera de los componentes para que todos
// los corazones de la página (tarjetas, ficha, lista) cambien juntos sin volver a preguntar.
import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { guardar, idsGuardados, quitar } from './api'

/** Lo mínimo de un negocio para avisar "Guardado en Favoritos". */
export type Negocio = { id: string; name: string; photo?: string | null }

export type Aviso = { tipo: 'guardado' | 'error'; negocio: Negocio }

type Estado = {
  ids: ReadonlySet<string>
  /** Ya se sabe qué tiene guardado (o que no hay sesión). */
  listo: boolean
  aviso: Aviso | null
  /** Alguien sin sesión tocó un corazón: se le invita a entrar. */
  pideSesion: boolean
}

const VACIO: Estado = { ids: new Set(), listo: false, aviso: null, pideSesion: false }

let estado = VACIO
let cliente: SupabaseClient | null = null
let usuario: string | null = null
const oyentes = new Set<() => void>()

function poner(cambio: Partial<Estado>) {
  estado = { ...estado, ...cambio }
  for (const avisar of oyentes) avisar()
}

function suscribir(avisar: () => void) {
  oyentes.add(avisar)
  return () => {
    oyentes.delete(avisar)
  }
}

/** Carga los favoritos al cambiar de persona (o al cerrar sesión, los vacía). */
function sincronizar(client: SupabaseClient, quien: string | null) {
  if (cliente === client && usuario === quien) return
  cliente = client
  usuario = quien
  poner({ ...VACIO, listo: !quien })
  if (!quien) return
  idsGuardados(client, quien).then(
    (ids) => cliente === client && usuario === quien && poner({ ids: new Set(ids), listo: true }),
    () => cliente === client && usuario === quien && poner({ listo: true }),
  )
}

function conCambio(id: string, dentro: boolean): ReadonlySet<string> {
  const ids = new Set(estado.ids)
  if (dentro) ids.add(id)
  else ids.delete(id)
  return ids
}

/** Guarda o quita. Cambia el corazón al instante y, si la base falla, lo regresa. */
function alternar(negocio: Negocio) {
  const client = cliente
  const quien = usuario
  if (!client || !quien) {
    poner({ pideSesion: true })
    return
  }
  const guardando = !estado.ids.has(negocio.id)
  poner({
    ids: conCambio(negocio.id, guardando),
    aviso: guardando ? { tipo: 'guardado', negocio } : null,
  })
  ;(guardando ? guardar : quitar)(client, quien, negocio.id).catch(() => {
    if (cliente !== client || usuario !== quien) return
    poner({ ids: conCambio(negocio.id, !guardando), aviso: { tipo: 'error', negocio } })
  })
}

export function useFavoritos() {
  const { client, session, loading } = useAuth()
  const quien = session?.user.id ?? null
  const actual = useSyncExternalStore(suscribir, () => estado)

  useEffect(() => {
    if (!loading) sincronizar(client, quien)
  }, [client, quien, loading])

  return {
    ...actual,
    /** Hay sesión iniciada. */
    conSesion: Boolean(quien),
    esFavorito: useCallback((id: string) => actual.ids.has(id), [actual.ids]),
    alternar,
    cerrarAviso: useCallback(() => poner({ aviso: null }), []),
    cerrarInvitacion: useCallback(() => poner({ pideSesion: false }), []),
  }
}
