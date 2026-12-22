import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const pwa = vi.hoisted(() => ({ opciones: {} as { onNeedReload?: () => void } }))
vi.mock('virtual:pwa-register', () => ({
  registerSW: (o: { onNeedReload?: () => void }) => {
    pwa.opciones = o
  },
}))

const pagina = (v: string) => `<script type="module" src="/assets/index-${v}.js"></script>`
const publicar = (v: string) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(pagina(v))),
  )

async function abrir() {
  vi.resetModules()
  const m = await import('./actualizaciones')
  m.mantenerActualizada()
  return m.actualizarSiHaceFalta
}

beforeEach(() => {
  document.head.innerHTML = pagina('vieja111')
})
afterEach(() => {
  document.head.innerHTML = ''
  vi.unstubAllGlobals()
})

it('una versión nueva espera a que se cambie de pantalla', async () => {
  const actualizar = await abrir()
  const recargar = vi.fn()
  publicar('nueva222')
  await actualizar(recargar)
  expect(fetch).not.toHaveBeenCalled()

  pwa.opciones.onNeedReload!()
  expect(recargar).not.toHaveBeenCalled()
  await actualizar(recargar)
  expect(recargar).toHaveBeenCalledOnce()
})

it('no recarga si la pestaña ya trae la versión publicada', async () => {
  const actualizar = await abrir()
  const recargar = vi.fn()
  publicar('vieja111')
  pwa.opciones.onNeedReload!()
  await actualizar(recargar)
  expect(recargar).not.toHaveBeenCalled()
})

it('un archivo que no cargó no recarga la página; sin conexión lo intenta después', async () => {
  const actualizar = await abrir()
  const recargar = vi.fn()
  window.dispatchEvent(new Event('vite:preloadError', { cancelable: true }))
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('sin red')))
  await actualizar(recargar)
  expect(recargar).not.toHaveBeenCalled()
  publicar('nueva222')
  await actualizar(recargar)
  expect(recargar).toHaveBeenCalledOnce()
})
