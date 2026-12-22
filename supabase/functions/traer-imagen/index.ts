// RF-060: trae una foto que se arrastró desde otra página (Google, Pinterest…). Va por el servidor
// porque muchas páginas no dejan que el navegador la descargue desde otro sitio.
//
// Solo con sesión. Visita únicamente direcciones públicas (revisa también cada redirección, para que
// nadie la use para entrar a redes internas), no manda datos de la persona, regresa solo imágenes de
// hasta 10 MB y no guarda nada. La página puede negarse; entonces la app dice cómo pegarla.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { direccionPublica, ipInterna, MAX_BYTES, tipoDeImagen } from './revisar.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const MAX_SALTOS = 5

function fallo(status: number, code: string) {
  return new Response(JSON.stringify({ code }), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

/** Todas las IP del sitio deben ser públicas; si no se puede saber, no se visita. */
async function sitioPublico(url: URL): Promise<boolean> {
  const [v4, v6] = await Promise.all([
    Deno.resolveDns(url.hostname, 'A').catch(() => [] as string[]),
    Deno.resolveDns(url.hostname, 'AAAA').catch(() => [] as string[]),
  ])
  const ips = [...v4, ...v6]
  return ips.length > 0 && !ips.some(ipInterna)
}

async function descargar(texto: string): Promise<Uint8Array | null> {
  const senal = AbortSignal.timeout(15_000)
  let url = direccionPublica(texto)
  for (let salto = 0; url && salto <= MAX_SALTOS; salto++) {
    if (!(await sitioPublico(url))) return null
    const r = await fetch(url, {
      redirect: 'manual',
      signal: senal,
      headers: { Accept: 'image/webp,image/jpeg,image/png,image/*;q=0.8' },
    })
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel()
      const destino = r.headers.get('Location')
      url = destino ? direccionPublica(new URL(destino, url).href) : null
      continue
    }
    if (!r.ok || !r.body) {
      await r.body?.cancel()
      return null
    }
    // Se cuenta mientras llega: lo que diga la página sobre su tamaño puede no ser cierto.
    const partes: Uint8Array[] = []
    let total = 0
    for await (const parte of r.body) {
      total += parte.length
      if (total > MAX_BYTES) return null
      partes.push(parte)
    }
    const todo = new Uint8Array(total)
    let lugar = 0
    for (const p of partes) {
      todo.set(p, lugar)
      lugar += p.length
    }
    return todo
  }
  return null
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return fallo(405, 'metodo_no_permitido')
  const sesion = req.headers.get('Authorization')
  if (!sesion) return fallo(401, 'sin_sesion')
  const cliente = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
  })
  const { data } = await cliente.auth.getUser(sesion.replace(/^Bearer\s+/i, ''))
  if (!data.user) return fallo(401, 'sin_sesion')

  const cuerpo = await req.json().catch(() => null)
  if (!direccionPublica(String(cuerpo?.direccion ?? ''))) return fallo(400, 'datos_invalidos')
  try {
    const imagen = await descargar(String(cuerpo.direccion))
    if (!imagen || !tipoDeImagen(imagen)) return fallo(422, 'no_se_pudo')
    // `octet-stream` para que la app lo reciba como archivo y el navegador nunca lo abra.
    return new Response(imagen, {
      headers: {
        ...CORS,
        'Content-Type': 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
      },
    })
  } catch {
    return fallo(422, 'no_se_pudo')
  }
})
