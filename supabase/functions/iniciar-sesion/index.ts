// Cimiento 1.6 · RF-006: inicio de sesión con bloqueo de 15 minutos tras 5 intentos fallidos.
//
// La app no llama a Supabase Auth directo para entrar con contraseña: pasa por aquí. Esta función
// revisa el bloqueo, intenta el inicio de sesión, anota el resultado y devuelve la sesión.
// Los mensajes no dicen si el correo existe (RF-006).
//
// Límite conocido: alguien que llame a la API de Auth sin pasar por la app se salta este conteo
// (le siguen aplicando los límites por IP de Supabase). Cerrarlo del todo requiere el "hook" de
// verificación de contraseña de Supabase, que no está en el plan gratuito.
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return responder(405, { code: 'metodo_no_permitido' })

  const cuerpo = await req.json().catch(() => null)
  const correo = String(cuerpo?.email ?? '')
    .trim()
    .toLowerCase()
  const contrasena = String(cuerpo?.password ?? '')
  if (!correo || !contrasena) return responder(400, { code: 'datos_invalidos' })

  const url = Deno.env.get('SUPABASE_URL')!
  const servidor = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })
  const publico = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
  })

  const { data: bloqueado } = await servidor.rpc('login_bloqueado_hasta', { p_email: correo })
  if (bloqueado) return responder(429, { code: 'cuenta_bloqueada', hasta: bloqueado })

  const { data, error } = await publico.auth.signInWithPassword({
    email: correo,
    password: contrasena,
  })

  if (error) {
    if (error.code === 'invalid_credentials') {
      const { data: hasta } = await servidor.rpc('registrar_intento_login', {
        p_email: correo,
        p_exito: false,
      })
      return hasta
        ? responder(429, { code: 'cuenta_bloqueada', hasta })
        : responder(400, { code: 'invalid_credentials' })
    }
    // Correo sin verificar, límites por IP u otros errores: se pasan tal cual.
    return responder(error.status ?? 400, { code: error.code ?? 'error' })
  }

  await servidor.rpc('registrar_intento_login', { p_email: correo, p_exito: true })
  return responder(200, {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  })
})
