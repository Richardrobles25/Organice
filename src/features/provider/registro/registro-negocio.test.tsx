import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { validarNegocio } from './negocio'
import { zonaHoraria } from './ubicacion'

// Bloque B1 · RF-056 · Paso 1 del registro de proveedor, con un Supabase falso.

const SESION = {
  user: {
    id: 'p1',
    email: 'carmen@ejemplo.test',
    user_metadata: { full_name: 'Carmen', account_type: 'proveedor' },
  },
} as unknown as Session

function supabaseFalso(sesion: Session | null, rpc: (nombre: string, params?: object) => unknown) {
  return {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: sesion } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc: vi.fn(rpc),
  } as unknown as SupabaseClient & { rpc: ReturnType<typeof vi.fn> }
}

function abrir(client: SupabaseClient, ruta = '/proveedor/registro') {
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return router
}

describe('zona horaria del negocio', () => {
  it('usa la del estado', () => {
    expect(zonaHoraria('Nayarit', 'Tepic')).toBe('America/Mazatlan')
    expect(zonaHoraria('Jalisco', 'Guadalajara')).toBe('America/Mexico_City')
    expect(zonaHoraria('Quintana Roo', 'Cancún')).toBe('America/Cancun')
  })

  it('reconoce los municipios con otra hora, aunque se escriban sin acentos', () => {
    expect(zonaHoraria('Nayarit', 'Bahía de Banderas')).toBe('America/Bahia_Banderas')
    expect(zonaHoraria('nayarit', '  bahia de banderas ')).toBe('America/Bahia_Banderas')
    expect(zonaHoraria('Chihuahua', 'Juárez')).toBe('America/Ciudad_Juarez')
    expect(zonaHoraria('Tamaulipas', 'Reynosa')).toBe('America/Matamoros')
  })
})

describe('validarNegocio', () => {
  const bueno = {
    tipoPersona: 'fisica' as const,
    nombre: 'Salón Las Jacarandas',
    categorias: ['salones'],
    estado: 'Nayarit',
    municipio: 'Tepic',
    colonia: '',
    zonaHoraria: 'America/Mazatlan' as const,
    whatsapp: '311 555 0198',
    descripcion: '',
  }

  it('acepta un negocio completo, con o sin +52', () => {
    expect(validarNegocio(bueno)).toEqual({})
    expect(validarNegocio({ ...bueno, whatsapp: '+52 311 555 0198' })).toEqual({})
    expect(validarNegocio({ ...bueno, whatsapp: '+13055550123' })).toEqual({})
    expect(validarNegocio({ ...bueno, whatsapp: '+5231155501' }).whatsapp).toBe(
      'El número de México lleva 10 dígitos.',
    )
  })

  it('pide nombre, al menos una categoría, municipio y WhatsApp de 10 dígitos', () => {
    const e = validarNegocio({
      ...bueno,
      nombre: ' ',
      categorias: [],
      municipio: '',
      whatsapp: '311',
    })
    expect(Object.keys(e).sort()).toEqual(['categorias', 'municipio', 'nombre', 'whatsapp'])
  })
})

/** Fila de `mi_negocio` para un borrador recién guardado. */
const FILA_BORRADOR = {
  id: 'n1',
  name: 'Salón Las Jacarandas',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'pendiente',
  submitted_at: null,
  categorias: ['salones'],
  whatsapp: '+523115550198',
}

/** `mi_negocio` no devuelve nada hasta que se guarda el negocio; después, el borrador. */
function rpcRegistro() {
  let guardado = false
  return (nombre: string) => {
    if (nombre === 'guardar_negocio') guardado = true
    if (nombre === 'guardar_negocio') return Promise.resolve({ data: 'n1', error: null })
    if (nombre === 'mi_negocio' && guardado)
      return Promise.resolve({ data: [FILA_BORRADOR], error: null })
    return Promise.resolve({ data: [], error: null })
  }
}

describe('RegistroNegocioPage', () => {
  it('sin sesión manda a iniciar sesión', async () => {
    const router = abrir(supabaseFalso(null, () => ({ data: [], error: null })))
    await waitFor(() => expect(router.state.location.pathname).toBe('/iniciar-sesion'))
  })

  it('no envía nada si faltan datos y los marca', async () => {
    const client = supabaseFalso(SESION, () => Promise.resolve({ data: [], error: null }))
    abrir(client)
    await userEvent.click(await screen.findByRole('button', { name: 'Continuar' }))
    expect(await screen.findByText('Escribe el nombre de tu negocio.')).toBeInTheDocument()
    expect(screen.getByText('Elige al menos un tipo de servicio.')).toBeInTheDocument()
    expect(client.rpc).not.toHaveBeenCalledWith('guardar_negocio', expect.anything())
  })

  it('guarda el negocio con su zona horaria y pasa a documentos', async () => {
    const client = supabaseFalso(SESION, rpcRegistro())
    const router = abrir(client)
    await userEvent.type(
      await screen.findByLabelText('¿Con qué nombre te van a encontrar?'),
      'Salón Las Jacarandas',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Salones' }))
    await userEvent.click(screen.getByRole('button', { name: 'Catering' }))
    await userEvent.type(screen.getByLabelText('Municipio'), 'Bahía de Banderas')
    await userEvent.type(screen.getByLabelText('WhatsApp del negocio'), '3115550198')
    expect(screen.getByLabelText('Zona horaria de tu agenda')).toHaveTextContent(
      'Bahía de Banderas, Nayarit',
    )

    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/proveedor/registro/documentos'),
    )
    expect(client.rpc).toHaveBeenCalledWith('guardar_negocio', {
      p_nombre: 'Salón Las Jacarandas',
      p_categorias: ['salones', 'catering'],
      p_estado: 'Nayarit',
      p_municipio: 'Bahía de Banderas',
      p_colonia: '',
      p_zona_horaria: 'America/Bahia_Banderas',
      p_whatsapp: '+523115550198',
      p_descripcion: '',
      p_completo: true,
      p_tipo_persona: 'fisica',
    })
  })

  it('retoma el borrador guardado', async () => {
    const client = supabaseFalso(SESION, () =>
      Promise.resolve({
        data: [
          {
            id: 'n1',
            name: 'Salón Las Jacarandas',
            description: 'Jardín',
            state: 'Nayarit',
            municipality: 'Tepic',
            colonia: 'Centro',
            time_zone: 'America/Mazatlan',
            status: 'pendiente',
            submitted_at: null,
            categorias: ['salones'],
            whatsapp: '+523115550198',
          },
        ],
        error: null,
      }),
    )
    abrir(client)
    expect(await screen.findByDisplayValue('Salón Las Jacarandas')).toBeInTheDocument()
    expect(screen.getByDisplayValue('311 555 0198')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Salones/ })).toHaveAttribute('aria-pressed', 'true')
  })

  it('"Como empresa" se guarda como persona moral', async () => {
    const client = supabaseFalso(SESION, rpcRegistro())
    abrir(client)
    await userEvent.click(await screen.findByRole('radio', { name: /Como empresa/ }))
    await userEvent.type(
      screen.getByLabelText('¿Con qué nombre te van a encontrar?'),
      'Banquetes SA',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Catering' }))
    await userEvent.type(screen.getByLabelText('Municipio'), 'Tepic')
    await userEvent.type(screen.getByLabelText('WhatsApp del negocio'), '3115550198')
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() =>
      expect(client.rpc).toHaveBeenCalledWith(
        'guardar_negocio',
        expect.objectContaining({ p_tipo_persona: 'moral' }),
      ),
    )
  })

  it('una cuenta de cliente que guarda su negocio queda marcada como proveedor', async () => {
    const cliente = {
      user: { id: 'u1', user_metadata: { full_name: 'Ana', account_type: 'usuario' } },
    } as unknown as Session
    const client = supabaseFalso(cliente, rpcRegistro())
    const updateUser = vi.fn().mockResolvedValue({ data: {}, error: null })
    ;(client.auth as unknown as { updateUser: typeof updateUser }).updateUser = updateUser
    const router = abrir(client)
    await userEvent.type(
      await screen.findByLabelText('¿Con qué nombre te van a encontrar?'),
      'Mi salón',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Salones' }))
    await userEvent.type(screen.getByLabelText('Municipio'), 'Tepic')
    await userEvent.type(screen.getByLabelText('WhatsApp del negocio'), '3115550198')
    await userEvent.click(screen.getByRole('button', { name: 'Continuar' }))
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/proveedor/registro/documentos'),
    )
    expect(updateUser).toHaveBeenCalledWith({ data: { account_type: 'proveedor' } })
  })

  it('"Registrar mi negocio" con sesión lleva al registro del negocio, no a crear otra cuenta', async () => {
    const client = supabaseFalso(SESION, () => Promise.resolve({ data: [], error: null }))
    const router = abrir(client, '/registro?tipo=proveedor')
    await waitFor(() => expect(router.state.location.pathname).toBe('/proveedor/registro'))
  })

  it('Guardar y salir guarda un borrador con solo el nombre', async () => {
    const client = supabaseFalso(SESION, (nombre) =>
      Promise.resolve(
        nombre === 'guardar_negocio' ? { data: 'n1', error: null } : { data: [], error: null },
      ),
    )
    const router = abrir(client)
    await userEvent.type(
      await screen.findByLabelText('¿Con qué nombre te van a encontrar?'),
      'Salón a medias',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Guardar y salir' }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/'))
    expect(client.rpc).toHaveBeenCalledWith(
      'guardar_negocio',
      expect.objectContaining({ p_nombre: 'Salón a medias', p_completo: false }),
    )
  })
})
