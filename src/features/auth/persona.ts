import type { Session, SupabaseClient } from '@supabase/supabase-js'

// RF-009 · El nombre y la foto de quien tiene la sesión. Mandan los de su perfil: lo que trae la
// sesión es solo lo que escribió al registrarse y no cambia cuando edita "Mi perfil".

export type Persona = { id: string; nombre: string; foto: string | null }

const CLAVE = 'organice:persona'

type Fila = { full_name: string | null; last_name: string | null; avatar_url: string | null }

export const aPersona = (id: string, p: Fila): Persona => ({
  id,
  nombre: [p.full_name, p.last_name]
    .map((x) => x?.trim())
    .filter(Boolean)
    .join(' '),
  foto: p.avatar_url,
})

/** Lo último que se supo, para no enseñar un instante el nombre viejo al abrir la app. */
export function personaRecordada(id: string): Persona | null {
  try {
    const p = JSON.parse(localStorage.getItem(CLAVE) ?? 'null') as Persona | null
    return p?.id === id ? p : null
  } catch {
    return null
  }
}

export function recordarPersona(p: Persona | null) {
  try {
    if (p) localStorage.setItem(CLAVE, JSON.stringify(p))
    else localStorage.removeItem(CLAVE)
  } catch {
    // Sin almacenamiento (navegación privada): se vuelve a leer al abrir.
  }
}

export async function leerPersona(client: SupabaseClient, id: string): Promise<Persona | null> {
  try {
    const { data } = await client
      .from('profiles')
      .select('full_name, last_name, avatar_url')
      .eq('id', id)
      .maybeSingle()
    return data ? aPersona(id, data as Fila) : null
  } catch {
    return null
  }
}

/** Cómo se llama en el encabezado, los menús y los saludos. */
export const nombreDe = (session: Session | null, persona: Persona | null) =>
  persona?.nombre ||
  (session?.user.user_metadata as { full_name?: string } | undefined)?.full_name ||
  session?.user.email ||
  'Mi cuenta'
