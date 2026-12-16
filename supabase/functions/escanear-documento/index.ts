// RF-056 y RF-062: subir desde el teléfono un documento escaneado, con el código de un solo uso del
// QR y sin iniciar sesión. Lo que necesita la llave del servidor:
//
//   - "subir": da una dirección firmada para subir ese archivo y nada más. Cada intento usa una ruta
//     nueva y no se puede escribir encima, así un documento ya registrado no se cambia después.
//   - "terminar": comprueba que el archivo llegó, lo registra y borra el que reemplazó.
//
// El código y sus reglas los revisa siempre la base. No se anota nada del documento ni de la persona.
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
  const codigo = String(cuerpo?.codigo ?? '')

  const servidor = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  )
  const archivos = servidor.storage.from('privado')

  if (cuerpo?.accion === 'subir') {
    const { data, error } = await servidor.rpc('escaneo_ruta', {
      p_token: codigo,
      p_ext: cuerpo.formato,
    })
    if (error) return responder(400, { code: error.code, message: error.message })
    if (data.anterior) await archivos.remove([data.anterior])
    const { data: firma, error: falla } = await archivos.createSignedUploadUrl(data.ruta)
    if (falla) return responder(502, { code: 'sin_almacen' })
    return responder(200, { ruta: data.ruta, permiso: firma.token })
  }

  if (cuerpo?.accion === 'terminar') {
    // La ruta sale del código, no de lo que mande el teléfono.
    const { data: ruta, error } = await servidor.rpc('escaneo_archivo', { p_token: codigo })
    if (error) return responder(400, { code: error.code, message: error.message })
    const { data: archivo, error: falta } = ruta
      ? await archivos.info(ruta)
      : { data: null, error: true }
    if (falta || !archivo)
      return responder(400, { code: 'sin_archivo', message: 'El archivo no se subió completo' })
    const { data: anterior, error: fallo } = await servidor.rpc('escaneo_terminar', {
      p_token: codigo,
      p_tamano: archivo.size ?? 0,
    })
    if (fallo) return responder(400, { code: fallo.code, message: fallo.message })
    if (anterior) await archivos.remove([anterior])
    return responder(200, { listo: true })
  }

  return responder(400, { code: 'accion_desconocida' })
})
