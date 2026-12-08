// Pieza 1.11 · RF-123 y RF-008: acciones del equipo que necesitan la llave de servidor de Supabase.
//
//   - "invitar": registra la invitación (la base revisa que sea un dueño con su código reciente) y
//     le manda el correo de invitación de Supabase Auth. Si el correo no sale, la invitación se
//     cancela.
//   - "reiniciar_verificacion": la base revisa y lo anota; aquí se borran los factores de dos pasos
//     de esa cuenta para que vuelva a activarlos al entrar.
//
// Los permisos los revisa siempre la base con la sesión de quien llama, nunca esta función.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function responder(status: number, cuerpo: Record<string, unknown>) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

/** Error de la base (código y mensaje en español) tal cual, para que la app lo muestre. */
function errorDeLaBase(error: { code?: string; message: string }) {
  const status = error.code === '42501' || error.code === 'ER2FA' ? 403 : 400
  return responder(status, { code: error.code ?? 'error', message: error.message })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return responder(405, { code: 'metodo_no_permitido' })

  const sesion = req.headers.get('Authorization')
  if (!sesion) return responder(401, { code: 'sin_sesion', message: 'Inicia sesión' })
  const cuerpo = await req.json().catch(() => null)
  if (!cuerpo) return responder(400, { code: 'datos_invalidos', message: 'Faltan datos' })

  const url = Deno.env.get('SUPABASE_URL')!
  const quienLlama = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: sesion } },
    auth: { persistSession: false },
  })
  const servidor = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  if (cuerpo.accion === 'invitar') {
    const correo = String(cuerpo.correo ?? '')
      .trim()
      .toLowerCase()
    const nombre = String(cuerpo.nombre ?? '').trim()
    const { data: invitacion, error } = await quienLlama.rpc('invitar_al_equipo', {
      p_correo: correo,
      p_nombre: nombre,
      p_roles: cuerpo.roles,
      p_solo_lectura: cuerpo.solo_lectura === true,
    })
    if (error) return errorDeLaBase(error)

    const { error: envio } = await servidor.auth.admin.inviteUserByEmail(correo, {
      data: { full_name: nombre },
    })
    if (envio) {
      await quienLlama.rpc('revocar_invitacion', { p_invitacion: invitacion })
      return responder(400, {
        code: 'no_se_envio',
        message: 'No pudimos mandar la invitación. Revisa el correo e inténtalo otra vez.',
      })
    }
    return responder(200, { id: invitacion })
  }

  if (cuerpo.accion === 'reiniciar_verificacion') {
    const cuenta = String(cuerpo.cuenta ?? '')
    const { error } = await quienLlama.rpc('reiniciar_verificacion', { p_cuenta: cuenta })
    if (error) return errorDeLaBase(error)

    const { data, error: lista } = await servidor.auth.admin.mfa.listFactors({ userId: cuenta })
    if (lista)
      return responder(500, { code: 'error', message: 'No pudimos reiniciar la verificación.' })
    for (const factor of data.factors) {
      await servidor.auth.admin.mfa.deleteFactor({ userId: cuenta, id: factor.id })
    }
    // Al volver a entrar, la app le pide activar los dos pasos de nuevo.
    return responder(200, { listo: true })
  }

  return responder(400, { code: 'accion_desconocida', message: 'Acción desconocida' })
})
