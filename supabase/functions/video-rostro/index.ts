// RF-057: video del rostro del representante. Lo que necesita la llave del servidor:
//
//   - "subir": con el código de un solo uso, da una dirección firmada para subir el video. Así el
//     teléfono no necesita iniciar sesión.
//   - "terminar": comprueba que el archivo llegó y lo registra como documento del negocio.
//   - "limpiar": borra los videos que ya no deben estar (negocio aprobado, cancelado, intentos
//     viejos). La base decide cuáles, así que llamarla de más no hace daño.
//
// El código y sus reglas los revisa siempre la base. No se anota nada del video ni de la persona.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'

const CUBO = 'identidad'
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
  const codigo = String(cuerpo?.codigo ?? '')

  const servidor = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
  const videos = servidor.storage.from(CUBO)

  if (cuerpo?.accion === 'subir') {
    const { data: ruta, error } = await servidor.rpc('rostro_ruta', {
      p_token: codigo,
      p_ext: cuerpo.formato,
    })
    if (error) return responder(400, { code: error.code, message: error.message })
    const { data, error: firma } = await videos.createSignedUploadUrl(ruta, { upsert: true })
    if (firma) return responder(502, { code: 'sin_almacen' })
    return responder(200, { ruta, permiso: data.token })
  }

  if (cuerpo?.accion === 'terminar') {
    // La ruta sale del código, no de lo que mande el teléfono.
    const { data: ruta, error } = await servidor.rpc('rostro_ruta', {
      p_token: codigo,
      p_ext: cuerpo.formato,
    })
    if (error) return responder(400, { code: error.code, message: error.message })
    const { data: archivo, error: falta } = await videos.info(ruta)
    if (falta || !archivo)
      return responder(400, { code: 'sin_video', message: 'El video no se subió completo' })
    const { error: fallo } = await servidor.rpc('rostro_terminar', {
      p_token: codigo,
      p_tamano: archivo.size ?? 0,
    })
    if (fallo) return responder(400, { code: fallo.code, message: fallo.message })
    return responder(200, { listo: true })
  }

  if (cuerpo?.accion === 'limpiar') {
    const { data, error } = await servidor.rpc('rostro_por_borrar')
    if (error) return responder(500, { code: 'error' })
    const viejos = (data ?? []) as { id: string; ruta: string }[]
    if (viejos.length) {
      const { error: falla } = await videos.remove(viejos.map((v) => v.ruta))
      if (falla) return responder(502, { code: 'sin_almacen' })
      await servidor.rpc('rostro_borrado', { p_ids: viejos.map((v) => v.id) })
    }
    return responder(200, { borrados: viejos.length })
  }

  return responder(400, { code: 'accion_desconocida' })
})
