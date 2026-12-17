import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { SupabaseClient } from '@supabase/supabase-js'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import type { DatosIne } from './datos-ine'
import { IneLeida } from './IneLeida'

// Bloque B1 · RF-085 · Los datos leídos de la identificación, para copiarlos en la consulta del INE.

const leerIne = vi.hoisted(() => vi.fn())
vi.mock('./leer-ine', () => ({ leerIne, soltarLector: vi.fn() }))

const DATOS: DatosIne = {
  documento: 'ine',
  nombre: 'LOPEZ RUIZ CARMEN',
  vence: '2036-12-31',
  cic: '183657717',
  identificador: '011111110',
  ocr: '4094011111110',
  clave: 'LPRZCR91052018M700',
  emision: '03',
  curp: 'LORC910520MNTPZR08',
  seguro: true,
}

function abrir() {
  const rpc = vi.fn()
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    rpc,
    storage: { from: () => ({ download: async () => ({ data: new Blob(['x']), error: null }) }) },
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <IneLeida ruta="proveedores/n1/ine.pdf" dueno="Carmen López" />
    </AuthProvider>,
  )
  return rpc
}

beforeEach(() => {
  leerIne.mockReset()
})

describe('datos leídos de la INE', () => {
  it('llena los cuadros sola, se pueden corregir y se copia lo corregido', async () => {
    leerIne.mockResolvedValue(DATOS)
    const usuario = userEvent.setup()
    const rpc = abrir()
    const cic = await screen.findByRole('textbox', { name: /^CIC/ })
    expect(cic).toHaveValue('183657717')
    expect(screen.getByText('Coincide con el dueño')).toBeInTheDocument()
    expect(screen.getByText('Sigue vigente')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: /^OCR/ })).toBeNull()

    // El nombre y el vencimiento también se corrigen, y se vuelven a comparar.
    const nombre = screen.getByRole('textbox', { name: /^Nombre/ })
    await usuario.clear(nombre)
    await usuario.type(nombre, 'soto mario')
    expect(nombre).toHaveValue('SOTO MARIO')
    expect(screen.getByText(/No coincide con Carmen López/)).toBeInTheDocument()
    await usuario.clear(nombre)
    await usuario.type(nombre, 'LOPEZ RUIZ CARMEN')
    const vence = screen.getByRole('textbox', { name: /^Vence/ })
    expect(vence).toHaveValue('31/12/2036')
    await usuario.clear(vence)
    await usuario.type(vence, '31/12/2020')
    expect(screen.getByText('Ya venció')).toBeInTheDocument()

    const curp = screen.getByRole('textbox', { name: /^CURP/ })
    expect(curp).toHaveValue('LORC910520MNTPZR08')
    await usuario.clear(curp)
    await usuario.type(curp, 'LORC920520MNTPZR08')
    expect(screen.getByText(/fecha de nacimiento de la CURP/)).toBeInTheDocument()

    await usuario.clear(cic)
    await usuario.type(cic, '183657710')
    await usuario.click(screen.getByRole('button', { name: 'Copiar CIC' }))
    expect(await navigator.clipboard.readText()).toBe('183657710')
    expect(rpc).not.toHaveBeenCalled()
  })

  it('avisa si el nombre no es el del dueño o ya venció', async () => {
    leerIne.mockResolvedValue({ ...DATOS, nombre: 'PEÑA SOTO MARIO', vence: '2020-12-31' })
    abrir()
    expect(await screen.findByText(/No coincide con Carmen López/)).toBeInTheDocument()
    expect(screen.getByText('Ya venció')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^OCR/ })).toHaveValue('4094011111110')
  })

  it('en los modelos anteriores da clave de elector, emisión y OCR', async () => {
    leerIne.mockResolvedValue({ ...DATOS, documento: 'ine_anterior', clave: 'GMVLMR80070501M000' })
    abrir()
    expect(await screen.findByRole('textbox', { name: /^Clave de elector/ })).toHaveValue(
      'GMVLMR80070501M000',
    )
    expect(screen.getByText(/ya no es vigente/)).toBeInTheDocument()
  })

  it.each([
    ['muy borrosa', () => Promise.resolve(null), /No se alcanzó a leer todo/],
    ['con una falla', () => Promise.reject(new Error('x')), /No pudimos leer la imagen/],
  ])('%s deja los cuadros vacíos para escribirlos', async (_n, resultado, mensaje) => {
    leerIne.mockImplementation(resultado)
    abrir()
    expect(await screen.findByText(mensaje)).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: /^CIC/ }), '123')
    expect(screen.getByRole('button', { name: 'Copiar CIC' })).toBeEnabled()
  })
})
