// Pieza 1.11 · Avisos masivos. La base revisa el permiso `mandar_avisos` y pide el código reciente
// para mandar; aquí solo se piden los datos.
import type { SupabaseClient } from '@supabase/supabase-js'
import { ErrorEquipo } from '../team/api'

export type Audiencia = 'todos' | 'proveedores' | 'clientes' | 'categoria'

export const PARA: Record<Audiencia, string> = {
  todos: 'Todos',
  proveedores: 'Proveedores',
  clientes: 'Clientes',
  categoria: 'Una categoría',
}

export type Aviso = {
  id: string
  titulo: string
  texto: string
  enlace: string | null
  audiencia: Audiencia
  categoria: string | null
  mando: string | null
  personas: number
  creado: string
}

export type Categoria = { id: string; nombre: string }

function revisar(error: { message: string; code?: string } | null) {
  if (error) throw new ErrorEquipo(error.message, error.code)
}

export async function leerAvisos(client: SupabaseClient): Promise<Aviso[]> {
  const { data, error } = await client.rpc('avisos_lista')
  revisar(error)
  return (data ?? []) as Aviso[]
}

export async function contarDestinatarios(
  client: SupabaseClient,
  audiencia: Audiencia,
  categoria: string | null,
): Promise<number> {
  const { data, error } = await client.rpc('avisos_destinatarios', {
    p_audiencia: audiencia,
    p_categoria: categoria,
  })
  revisar(error)
  return Number(data ?? 0)
}

export async function mandarAviso(
  client: SupabaseClient,
  aviso: {
    titulo: string
    texto: string
    audiencia: Audiencia
    categoria: string | null
    enlace: string
  },
): Promise<number> {
  const { data, error } = await client.rpc('mandar_aviso', {
    p_titulo: aviso.titulo,
    p_texto: aviso.texto,
    p_audiencia: aviso.audiencia,
    p_categoria: aviso.audiencia === 'categoria' ? aviso.categoria : null,
    p_enlace: aviso.enlace.trim() || null,
  })
  revisar(error)
  return Number((data as { personas: number }).personas)
}

export async function leerCategorias(client: SupabaseClient): Promise<Categoria[]> {
  const { data, error } = await client
    .from('categories')
    .select('id, name')
    .is('parent_id', null)
    .order('name')
  revisar(error)
  return (data ?? []).map((c) => ({ id: c.id as string, nombre: c.name as string }))
}

/** "1 persona", "30 personas". */
export const personas = (n: number) => `${n} ${n === 1 ? 'persona' : 'personas'}`
