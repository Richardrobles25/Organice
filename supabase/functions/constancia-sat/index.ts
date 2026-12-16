// RF-085: consulta en el SAT la constancia fiscal de un negocio, con el enlace que trae su QR.
//
// Va por el servidor porque el navegador no puede leer la respuesta de otra página. No es una API
// oficial: es la misma página pública que abre el QR. Si cambia o no responde, la app deja el enlace
// para abrirla a mano.
//
// El permiso lo revisa la base con la sesión de quien llama (`admin_negocio`). No se guarda ni se
// anota nada: ni el RFC ni lo que contesta el SAT.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { direccionSat, leerPaginaSat } from './leer.ts'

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

  const sesion = req.headers.get('Authorization')
  if (!sesion) return responder(401, { code: 'sin_sesion' })
  const cuerpo = await req.json().catch(() => null)
  const direccion = direccionSat(String(cuerpo?.qr ?? ''))
  if (!direccion || !cuerpo?.negocio) return responder(400, { code: 'datos_invalidos' })

  const quienLlama = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: sesion } }, auth: { persistSession: false } },
  )
  const { data, error } = await quienLlama.rpc('admin_negocio', { p_negocio: cuerpo.negocio })
  if (error || !data) return responder(403, { code: 'sin_permiso' })

  try {
    const r = await fetch(direccion, { redirect: 'error', signal: AbortSignal.timeout(15_000) })
    if (!r.ok) return responder(502, { code: 'sat_no_responde' })
    const datos = leerPaginaSat(await r.text())
    if (datos === 'no_encontrada') return responder(200, { encontrada: false })
    if (!datos) return responder(502, { code: 'sat_cambio' })
    return responder(200, { encontrada: true, ...datos })
  } catch {
    return responder(502, { code: 'sat_no_responde' })
  }
})
