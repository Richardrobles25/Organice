// RF-066: une el calendario del negocio con el que el proveedor ya usa (Google, iPhone, Outlook).
//
// GET /calendario-externo/<clave>.ics · Su agenda de ORGANICE, para suscribirse desde su calendario.
//   Google y Apple la leen sin sesión: la clave (secreta, se puede cambiar) es el permiso.
// POST { accion: 'conectar', … } · Con sesión. Lee su calendario y, si se entiende, lo conecta.
// POST { accion: 'actualizar', id } · Lo vuelve a leer. La llama la tarea de cada media hora y el
//   botón "Actualizar ahora"; no devuelve nada del calendario y la base la limita a una por minuto.
//
// Solo visita direcciones públicas, revisa cada redirección y no guarda títulos ni invitados: solo
// las horas ocupadas. Se publica sin verificar el JWT (`verify_jwt: false` en config.jsonc).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import ICAL from 'npm:ical.js@2.2.1'
import { direccionPublica, ipInterna } from '../traer-imagen/revisar.ts'
import { escribirAgenda, leerOcupado, normalizar, type Agenda } from './ics.ts'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const MAX_SALTOS = 5
const MAX_BYTES = 3 * 1024 * 1024
const MESES = 25

const url = Deno.env.get('SUPABASE_URL')!
const servidor = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
})

function responder(status: number, cuerpo: Record<string, unknown>) {
  return new Response(JSON.stringify(cuerpo), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

/** Por qué no se pudo leer un calendario; la app lo explica. */
class Motivo extends Error {}

/** Todas las IP del sitio deben ser públicas; si no se puede saber, no se visita. */
async function sitioPublico(destino: URL): Promise<boolean> {
  const [v4, v6] = await Promise.all([
    Deno.resolveDns(destino.hostname, 'A').catch(() => [] as string[]),
    Deno.resolveDns(destino.hostname, 'AAAA').catch(() => [] as string[]),
  ])
  const ips = [...v4, ...v6]
  return ips.length > 0 && !ips.some(ipInterna)
}

async function descargar(texto: string): Promise<string> {
  const senal = AbortSignal.timeout(20_000)
  let destino = direccionPublica(texto)
  for (let salto = 0; destino && salto <= MAX_SALTOS; salto++) {
    if (!(await sitioPublico(destino))) throw new Motivo('no_encontrado')
    const r = await fetch(destino, {
      redirect: 'manual',
      signal: senal,
      headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.5' },
    }).catch(() => {
      throw new Motivo('sin_respuesta')
    })
    if (r.status >= 300 && r.status < 400) {
      await r.body?.cancel()
      const lugar = r.headers.get('Location')
      destino = lugar ? direccionPublica(new URL(lugar, destino).href) : null
      continue
    }
    if (!r.ok || !r.body) {
      await r.body?.cancel()
      if (r.status === 404 || r.status === 410) throw new Motivo('no_encontrado')
      throw new Motivo(r.status === 401 || r.status === 403 ? 'privado' : 'sin_respuesta')
    }
    // Se cuenta mientras llega: lo que diga la página sobre su tamaño puede no ser cierto.
    const lector = new TextDecoder()
    let todo = ''
    let total = 0
    for await (const parte of r.body) {
      total += parte.length
      if (total > MAX_BYTES) throw new Motivo('muy_grande')
      todo += lector.decode(parte, { stream: true })
    }
    return todo + lector.decode()
  }
  throw new Motivo('no_encontrado')
}

async function ocupadoEn(direccion: string, zona: string) {
  let texto: string
  try {
    texto = await descargar(direccion)
  } catch (e) {
    throw e instanceof Motivo ? e : new Motivo('sin_respuesta')
  }
  const desde = new Date(Date.now() - 86_400_000)
  const hasta = new Date()
  hasta.setMonth(hasta.getMonth() + MESES)
  try {
    return leerOcupado(ICAL, texto, zona, desde, hasta)
  } catch {
    throw new Motivo('no_es_calendario')
  }
}

async function guardar(id: string, o: Awaited<ReturnType<typeof ocupadoEn>>) {
  const { error } = await servidor.rpc('guardar_ocupado_externo', {
    p_id: id,
    p_horas: o.horas,
    p_dias: o.dias,
    p_servidor: url,
  })
  if (error) throw error
}

async function agenda(req: Request): Promise<Response> {
  const clave = /\/([a-f0-9]{64})\.ics$/.exec(new URL(req.url).pathname)?.[1]
  const { data, error } = clave
    ? await servidor.rpc('agenda_del_enlace', { p_token: clave })
    : { data: null, error: null }
  if (error) return new Response('Inténtalo más tarde', { status: 503 })
  if (!data) return new Response('Este enlace ya no sirve', { status: 404 })
  return new Response(req.method === 'HEAD' ? null : escribirAgenda(data as Agenda), {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'inline; filename="organice.ics"',
      'Cache-Control': 'private, max-age=300',
      'X-Robots-Tag': 'noindex',
    },
  })
}

async function conectar(req: Request, cuerpo: Record<string, unknown>): Promise<Response> {
  const sesion = req.headers.get('Authorization') ?? ''
  const suyo = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: sesion } },
  })
  const { data } = await suyo.auth.getUser(sesion.replace(/^Bearer\s+/i, ''))
  if (!data.user) return responder(401, { code: 'sin_sesion' })

  const direccion = normalizar(String(cuerpo.direccion ?? ''))
  const destino = direccionPublica(direccion)
  if (!destino || direccion.length > 2000) return responder(400, { code: 'enlace_invalido' })
  if (destino.pathname.includes('/functions/v1/calendario-externo'))
    return responder(400, { code: 'es_de_organice' })

  const { data: negocio } = await servidor
    .from('providers')
    .select('time_zone')
    .eq('id', String(cuerpo.negocio ?? ''))
    .eq('owner_id', data.user.id)
    .maybeSingle()
  if (!negocio) return responder(403, { code: 'sin_permiso' })

  // Primero se lee: si no se entiende, no queda nada a medias.
  const o = await ocupadoEn(direccion, negocio.time_zone)
  const { data: id, error } = await suyo.rpc('crear_calendario_externo', {
    p_provider: cuerpo.negocio,
    p_url: direccion,
    p_nombre: cuerpo.nombre,
    p_servicio: cuerpo.servicio ?? null,
    p_dias_libres: cuerpo.diasLibres !== false,
  })
  if (error) return responder(400, { code: 'base', mensaje: error.message })
  await guardar(id, o)
  return responder(200, { id })
}

async function actualizar(id: string): Promise<Response> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return responder(400, { code: 'datos_invalidos' })
  const { data, error } = await servidor.rpc('tomar_calendario_externo', { p_id: id })
  if (error) throw error
  if (!data) return responder(200, { listo: false })
  try {
    await guardar(id, await ocupadoEn(data.direccion, data.zona))
    return responder(200, { listo: true })
  } catch (e) {
    const motivo = e instanceof Motivo ? e.message : 'sin_respuesta'
    await servidor.rpc('fallo_calendario_externo', { p_id: id, p_motivo: motivo })
    return responder(422, { code: motivo })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  try {
    if (req.method === 'GET' || req.method === 'HEAD') return await agenda(req)
    if (req.method !== 'POST') return responder(405, { code: 'metodo_no_permitido' })
    const cuerpo = await req.json().catch(() => null)
    if (cuerpo?.accion === 'conectar') return await conectar(req, cuerpo)
    if (cuerpo?.accion === 'actualizar') return await actualizar(String(cuerpo.id ?? ''))
    return responder(400, { code: 'datos_invalidos' })
  } catch (e) {
    if (e instanceof Motivo) return responder(422, { code: e.message })
    console.error('calendario-externo', e instanceof Error ? e.message : e)
    return responder(500, { code: 'error' })
  }
})
