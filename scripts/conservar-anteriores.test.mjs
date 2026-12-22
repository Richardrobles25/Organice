// @vitest-environment node
import { mkdtemp, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { conservar } from './conservar-anteriores.mjs'

// Al publicar, lo que pide una pestaña abierta con la versión anterior sigue existiendo.

const HTML = { headers: { 'content-type': 'text/html' } }
const JS = { headers: { 'content-type': 'text/javascript' } }
const sitio = 'https://ejemplo.test'

/** Un sitio como el publicado: lo que no existe contesta con la página de inicio. */
const publicado = (archivos) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url) => {
      const ruta = url.slice(sitio.length)
      const cuerpo = archivos[ruta]
      return ruta && cuerpo !== undefined
        ? new Response(cuerpo, JS)
        : new Response('<script src="/assets/index-viejo111.js"></script>', HTML)
    }),
  )

async function compilar() {
  const carpeta = await mkdtemp(join(tmpdir(), 'dist-'))
  await mkdir(join(carpeta, 'assets'))
  await writeFile(join(carpeta, 'assets/index-nuevo222.js'), 'nuevo')
  return carpeta
}
afterEach(() => vi.unstubAllGlobals())

it('la primera vez sigue los nombres desde la página y baja los que ya no están', async () => {
  publicado({
    '/assets/index-viejo111.js': 'import("./jsQR-viejo111.js"); "no-existe111.js"',
    '/assets/jsQR-viejo111.js': 'lector',
  })
  const carpeta = await compilar()
  expect(await conservar({ sitio, carpeta })).toEqual({ versiones: 2, bajados: 2 })
  expect((await readdir(join(carpeta, 'assets'))).sort()).toEqual([
    'index-nuevo222.js',
    'index-viejo111.js',
    'jsQR-viejo111.js',
  ])
})

it('con la lista, conserva las de los últimos 7 días y suelta las demás', async () => {
  const ahora = Date.parse('2026-12-22T12:00:00Z')
  publicado({
    '/versiones.json': JSON.stringify([
      { fecha: '2026-12-21T12:00:00Z', archivos: ['a-11111111.js', '../fuera.js'] },
      { fecha: '2026-12-01T12:00:00Z', archivos: ['b-22222222.js'] },
    ]),
    '/assets/a-11111111.js': 'a',
    '/assets/b-22222222.js': 'b',
  })
  const carpeta = await compilar()
  await conservar({ sitio, carpeta, ahora })
  expect((await readdir(join(carpeta, 'assets'))).sort()).toEqual([
    'a-11111111.js',
    'index-nuevo222.js',
  ])
  expect(JSON.parse(await readFile(join(carpeta, 'versiones.json'), 'utf8'))).toHaveLength(2)
})

it('si el sitio no contesta, se publica sin las anteriores', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')))
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  expect(await conservar({ sitio, carpeta: await compilar() })).toEqual({
    versiones: 1,
    bajados: 0,
  })
})
