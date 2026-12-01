import type { SupabaseClient } from '@supabase/supabase-js'

// RF-006 · Inicia sesión a través de la función de borde `iniciar-sesion`, que lleva la cuenta de
// intentos fallidos y bloquea 15 minutos tras 5 seguidos.

export type ResultadoInicio =
  | { ok: true }
  | { ok: false; code: 'cuenta_bloqueada'; hasta: Date }
  | { ok: false; code: string; status?: number }

type Respuesta = { access_token?: string; refresh_token?: string; code?: string; hasta?: string }

export async function iniciarSesion(
  client: SupabaseClient,
  correo: string,
  contrasena: string,
): Promise<ResultadoInicio> {
  const { data, error } = await client.functions.invoke<Respuesta>('iniciar-sesion', {
    body: { email: correo, password: contrasena },
  })

  let cuerpo: Respuesta | null = data
  let status = 200
  if (error) {
    // Las respuestas que no son 2xx llegan como error; su cuerpo trae el código.
    const contexto = (error as { context?: Response }).context
    status = contexto?.status ?? 0
    try {
      cuerpo = contexto ? ((await contexto.json()) as Respuesta) : null
    } catch {
      cuerpo = null
    }
  }

  if (cuerpo?.access_token && cuerpo.refresh_token) {
    const { error: e } = await client.auth.setSession({
      access_token: cuerpo.access_token,
      refresh_token: cuerpo.refresh_token,
    })
    return e ? { ok: false, code: e.code ?? 'error', status: e.status } : { ok: true }
  }
  if (cuerpo?.code === 'cuenta_bloqueada' && cuerpo.hasta) {
    return { ok: false, code: 'cuenta_bloqueada', hasta: new Date(cuerpo.hasta) }
  }
  return { ok: false, code: cuerpo?.code ?? 'error', status }
}
