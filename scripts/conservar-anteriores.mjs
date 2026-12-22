// Al publicar, los archivos de la versión anterior desaparecían: quien ya tenía la app abierta pedía,
// por ejemplo, el lector de QR y ya no estaba. Este paso, después de `vite build`, baja los de las
// versiones publicadas en los últimos días y los publica junto con los nuevos. El nombre de cada
// archivo cambia con su contenido, así que nunca se enciman. Si algo falla, se publica sin ellos.
//
// Solo corre en Cloudflare (`WORKERS_CI`). La lista de versiones va en `/versiones.json`.
import { mkdir, readdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

const DIAS = 7
const VERSIONES = 20
const A_LA_VEZ = 8
const ARCHIVO = /[\w.-]+-[\w-]{8}\.(?:m?js|css|wasm|onnx|gz|ttf|woff2|png|jpe?g|webp|svg)/g

/** Pide un archivo del sitio. Lo que no existe contesta con la página de inicio (HTML): no cuenta. */
async function pedir(url) {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
  return r.ok && !(r.headers.get('content-type') ?? '').includes('text/html') ? r : null
}

/** Sin lista (la primera vez), se siguen los nombres que menciona cada archivo desde la página. */
async function rastrear(sitio) {
  const inicio = await fetch(sitio, { cache: 'no-store', signal: AbortSignal.timeout(20_000) })
  const vistos = new Set((await inicio.text()).match(ARCHIVO) ?? [])
  const existen = []
  for (const nombre of vistos) {
    const r = await pedir(`${sitio}/assets/${nombre}`).catch(() => null)
    if (!r) continue
    existen.push(nombre)
    if (/\.(m?js|css)$/.test(nombre))
      for (const otro of (await r.text()).match(ARCHIVO) ?? []) vistos.add(otro)
    else await r.body?.cancel()
  }
  return existen
}

async function publicadas(sitio, ahora) {
  const r = await pedir(`${sitio}/versiones.json`)
  if (r) return (await r.json()).filter((v) => ahora - Date.parse(v.fecha) < DIAS * 86_400_000)
  return [{ fecha: new Date(ahora).toISOString(), archivos: await rastrear(sitio) }]
}

export async function conservar({ sitio, carpeta, ahora = Date.now() }) {
  const actuales = await readdir(`${carpeta}/assets`)
  const tengo = new Set(actuales)
  let anteriores = []
  try {
    anteriores = await publicadas(sitio, ahora)
  } catch (e) {
    console.warn('No se pudieron leer las versiones anteriores:', e.message)
  }
  const versiones = [
    { fecha: new Date(ahora).toISOString(), archivos: actuales },
    ...anteriores,
  ].slice(0, VERSIONES)

  const faltan = [...new Set(versiones.flatMap((v) => v.archivos))].filter(
    // Solo nombres simples: nada que se salga de la carpeta.
    (n) => !tengo.has(n) && /^[\w.-]+$/.test(n),
  )
  await mkdir(`${carpeta}/assets`, { recursive: true })
  let bajados = 0
  await Promise.all(
    Array.from({ length: A_LA_VEZ }, async () => {
      for (let n = faltan.pop(); n; n = faltan.pop()) {
        try {
          const r = await pedir(`${sitio}/assets/${n}`)
          if (!r) continue
          await writeFile(`${carpeta}/assets/${n}`, Buffer.from(await r.arrayBuffer()))
          bajados++
        } catch (e) {
          console.warn(`No se pudo conservar ${n}:`, e.message)
        }
      }
    }),
  )
  await writeFile(`${carpeta}/versiones.json`, JSON.stringify(versiones))
  return { versiones: versiones.length, bajados }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  if (!process.env.WORKERS_CI) console.log('Fuera de Cloudflare no hace falta conservar versiones.')
  else {
    const r = await conservar({
      sitio: 'https://organice.organiceadmin.workers.dev',
      carpeta: 'dist',
    })
    console.log(`Versiones conservadas: ${r.versiones}; archivos anteriores: ${r.bajados}`)
  }
}
