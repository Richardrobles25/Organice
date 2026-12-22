import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import type { Cobro, Finanzas, PagoReserva } from './api'
import { csvPagos, descuento, leerMonto, porMes, proximoPago, sumar } from './finanzas'

// Bloque B5 · Finanzas y reclamaciones del proveedor (RF-073, RF-076).

const SESION = {
  user: { id: 'p1', email: 'salon@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session
const NEGOCIO = {
  id: 'n1',
  name: 'Salón Las Jacarandas',
  time_zone: 'America/Mazatlan',
  status: 'aprobado',
  categorias: ['salones'],
  person_type: 'fisica',
}
const cobro = (o: Partial<Cobro>): Cobro => ({
  reserva: 'r1',
  tipo: 'anticipo',
  dia: '2026-12-01',
  bruto: 1000,
  comision: 70,
  pasarela: 0,
  neto: 930,
  ...o,
})
const pago = (o: Partial<PagoReserva>): PagoReserva => ({
  id: 'r1',
  folio: 'R-1001',
  evento: 'boda',
  cliente: 'Ana G.',
  dia: '2027-02-14',
  bruto: 1000,
  comision: 70,
  pasarela: 0,
  neto: 930,
  estado: 'programado',
  limite: '2027-02-17',
  reclamable: false,
  ...o,
})
const TARDE = pago({
  id: 'r2',
  folio: 'R-1002',
  evento: 'xv_anos',
  cliente: 'Sofía R.',
  dia: '2026-12-05',
  neto: 5000.5,
  estado: 'por_liberar',
  limite: '2026-12-08',
  reclamable: true,
})
const FINANZAS: Finanzas = {
  zona: 'America/Mazatlan',
  hoy: '2026-12-15',
  cobros: [
    cobro({}),
    cobro({ reserva: 'r2', dia: '2026-11-30', bruto: 8000, comision: 560, neto: 7440 }),
  ],
  reservas: [TARDE, pago({})],
  multas: [],
}

function abrir(ruta: string, respuestas: Record<string, unknown>, esCelular = false) {
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: esCelular,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
  const rpc = vi.fn((nombre: string, _args?: unknown) => {
    void _args
    const r = nombre === 'mi_negocio' ? [NEGOCIO] : (respuestas[nombre] ?? [])
    return Promise.resolve(
      r instanceof Error
        ? { data: null, error: { message: r.message, code: 'ORNAL' } }
        : { data: r, error: null },
    )
  })
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc,
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [ruta] })} />
    </AuthProvider>,
  )
  return rpc
}

afterEach(() => {
  document.body.style.overflow = ''
})

describe('Cuentas', () => {
  it('suma en centavos, sin decimales de más', () => {
    const s = sumar([cobro({ bruto: 0.1 }), cobro({ bruto: 0.2, reserva: 'r2' })])
    expect(s.bruto).toBe(0.3)
    expect(s.reservas).toBe(2)
  })
  it('cada cobro cae en su mes y solo en su año', () => {
    const meses = porMes([...FINANZAS.cobros, cobro({ dia: '2025-12-31', bruto: 99 })], '2026')
    expect(meses[11]!.suma.bruto).toBe(1000)
    expect(meses[10]!.suma.bruto).toBe(8000)
    expect(meses).toHaveLength(12)
  })
  it('el próximo pago no es uno atrasado ni cancelado', () => {
    expect(proximoPago(FINANZAS)?.id).toBe('r1')
    expect(
      proximoPago({ ...FINANZAS, reservas: [TARDE, pago({ estado: 'cancelada' })] }),
    ).toBeUndefined()
  })
  it('lee montos como los escribe la gente y rechaza lo que no es dinero', () => {
    expect(leerMonto('$1,250.50')).toBe(1250.5)
    expect(leerMonto('0')).toBe(0)
    for (const malo of ['', '-5', '1e5', '12,50', '1.234', 'abc', '999999999'])
      expect(leerMonto(malo)).toBeNull()
  })
  it('un descuento de cero no lleva signo', () => {
    expect(descuento(0)).toBe('$0')
    expect(descuento(70)).toBe('−$70')
  })
  it('el reporte no deja pasar fórmulas de Excel', () => {
    const csv = csvPagos([pago({ cliente: '=HYPERLINK("x")', evento: '+1' })], '2026-12-15')
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csv).toContain(`"'+1"`)
  })
})

describe('Finanzas (RF-073)', () => {
  it('muestra lo del mes, avisa lo atrasado y enseña el próximo pago', async () => {
    abrir('/proveedor/finanzas', { finanzas_proveedor: FINANZAS })
    expect(await screen.findByRole('heading', { name: 'Finanzas' })).toBeInTheDocument()
    expect(screen.getByText('Un pago ya debió llegar')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'repórtalo aquí' })).toHaveAttribute(
      'href',
      '/proveedor/reclamaciones?reserva=r2',
    )
    expect(screen.getByText(/Boda · Ana G\., evento del 14\/02\/2027/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Noviembre 2026: $8,000' }))
    expect(screen.getByText('$7,440')).toBeInTheDocument()
  })
  it('sin cobros no inventa cifras ni deja descargar', async () => {
    abrir('/proveedor/finanzas', {
      finanzas_proveedor: { ...FINANZAS, cobros: [], reservas: [] },
    })
    expect(await screen.findByText('No tienes pagos por recibir.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Descargar reporte' })).toBeDisabled()
  })
  it('si la base falla, lo dice', async () => {
    abrir('/proveedor/finanzas', { finanzas_proveedor: new Error('x') })
    expect(await screen.findByText(/No pudimos cargar tus finanzas/)).toBeInTheDocument()
  })
  it('pagos: filtra por estado y solo ofrece reclamar lo atrasado', async () => {
    abrir('/proveedor/finanzas/pagos', { finanzas_proveedor: FINANZAS })
    await screen.findByRole('table')
    expect(screen.getAllByRole('link', { name: /Reclamar el pago/ })).toHaveLength(1)
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'Programado')
    expect(screen.getAllByRole('row')).toHaveLength(2)
    expect(screen.queryByText(/Sofía R\./)).not.toBeInTheDocument()
  })
})

describe('Reclamaciones (RF-076)', () => {
  it('no deja enviar hasta que todo está bien, y manda lo escrito', async () => {
    const rpc = abrir('/proveedor/reclamaciones?reserva=r2', {
      finanzas_proveedor: FINANZAS,
      crear_reclamacion: 'C-1001',
    })
    const enviar = await screen.findByRole('button', { name: 'Enviar reclamación' })
    const recibido = screen.getByLabelText('Lo que recibiste')
    expect(enviar).toBeDisabled()
    await userEvent.type(screen.getByLabelText(/¿Qué pasó\?/), 'Solo llegó una parte')
    expect(enviar).toBeEnabled()
    await userEvent.clear(recibido)
    await userEvent.type(recibido, '5000.50')
    expect(screen.getByText(/Ya recibiste lo que te toca/)).toBeInTheDocument()
    expect(enviar).toBeDisabled()
    await userEvent.clear(recibido)
    await userEvent.type(recibido, '1,000')
    await userEvent.click(enviar)
    expect(await screen.findByText(/Recibimos tu reclamación C-1001/)).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('crear_reclamacion', {
      p_booking: 'r2',
      p_recibido: 1000,
      p_descripcion: 'Solo llegó una parte',
    })
  })
  it('si la base la rechaza, muestra el motivo y conserva lo escrito', async () => {
    abrir('/proveedor/reclamaciones?reserva=r2', {
      finanzas_proveedor: FINANZAS,
      crear_reclamacion: new Error('Ya tienes una reclamación abierta de esta reserva'),
    })
    const texto = await screen.findByLabelText(/¿Qué pasó\?/)
    await userEvent.type(texto, 'No me llegó nada')
    await userEvent.click(screen.getByRole('button', { name: 'Enviar reclamación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Ya tienes una reclamación abierta')
    expect(texto).toHaveValue('No me llegó nada')
  })
  it('ignora una reserva del enlace que no se puede reclamar', async () => {
    abrir('/proveedor/reclamaciones?reserva=r1', { finanzas_proveedor: FINANZAS })
    expect(await screen.findByLabelText('Reserva')).toHaveValue('')
  })
  it('celular: el formulario va en una hoja', async () => {
    abrir('/proveedor/reclamaciones', { finanzas_proveedor: FINANZAS }, true)
    const boton = await screen.findByRole('button', { name: 'Nueva reclamación' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await userEvent.click(boton)
    await waitFor(() =>
      expect(
        within(screen.getByRole('dialog')).getByLabelText('Lo que recibiste'),
      ).toBeInTheDocument(),
    )
  })
})
