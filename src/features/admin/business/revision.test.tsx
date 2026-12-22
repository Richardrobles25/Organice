import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { mfaCon, PERMISOS_DUENO } from '../team/datos-de-prueba'

// Bloque B1 · RF-085 · Administración revisa solicitudes de negocio y permisos.

const SESION = {
  access_token: 't',
  user: { id: 'a1', email: 'admin@ejemplo.test', user_metadata: { full_name: 'Equipo' } },
} as unknown as Session

const NEGOCIO = {
  id: 'n1',
  nombre: 'Salón Las Palmas',
  descripcion: null,
  tipo_persona: 'fisica',
  municipio: 'Tepic',
  estado: 'Nayarit',
  status: 'pendiente',
  enviado: '2026-12-02T18:00:00Z',
  nota: null,
  dueno: 'Carmen López',
  correo: 'carmen@ejemplo.test',
  whatsapp: '+523115550198',
  categorias: ['salones'],
  documentos: [
    {
      id: 'd1',
      tipo: 'identificacion',
      ruta: 'proveedores/n1/documentos/ine.pdf',
      nombre: 'ine.pdf',
      status: 'pendiente',
      subido: '2026-12-02T18:00:00Z',
    },
    {
      id: 'd2',
      tipo: 'constancia_fiscal',
      ruta: 'proveedores/n1/documentos/rfc.pdf',
      nombre: 'rfc.pdf',
      status: 'pendiente',
      subido: '2026-12-02T18:00:00Z',
    },
  ],
  servicios: [],
  permisos: [
    {
      id: 'p1',
      requisito: 'Licencia de funcionamiento municipal',
      emisor: 'Ayuntamiento',
      obligatorio: true,
      lugar: null,
      ruta: 'x.pdf',
      archivo: 'licencia.pdf',
      status: 'en_revision',
      nota: null,
      subido: '2026-12-02T18:00:00Z',
    },
  ],
}

const foto = (id: string, estado: string, position: number) => ({
  id,
  url: `https://ejemplo.test/${id}.webp`,
  service_id: 's1',
  type: 'foto',
  section: null,
  position,
  is_main: false,
  moderation_status: estado,
})

const TABLAS: Record<string, object[]> = {
  services: [
    {
      id: 's1',
      description: 'Para fiestas grandes.',
      capacity_min: null,
      capacity_max: 250,
      duration_min: 360,
      included_items: ['Estacionamiento'],
      prices: [
        { amount: '18000.00', unit: 'fijo' },
        { amount: '14000.00', unit: 'fijo' },
      ],
      service_addons: [],
    },
  ],
  media: [foto('f1', 'aprobado', 0), foto('f2', 'pendiente', 1), foto('f3', 'rechazado', 2)],
}

function abrir(ruta: string, cambios: object = {}) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'mis_permisos'
        ? { data: PERMISOS_DUENO, error: null }
        : nombre === 'admin_negocio'
          ? { data: { ...NEGOCIO, ...cambios }, error: null }
          : nombre === 'admin_solicitudes'
            ? {
                data: [
                  {
                    id: 'n1',
                    nombre: 'Salón Las Palmas',
                    tipo_persona: 'fisica',
                    municipio: 'Tepic',
                    estado: 'Nayarit',
                    status: 'pendiente',
                    enviado: '2026-12-02T18:00:00Z',
                    dueno: 'Carmen López',
                    correo: 'carmen@ejemplo.test',
                    documentos: 3,
                    categorias: ['salones'],
                  },
                ],
                error: null,
              }
            : { data: [], error: null },
    ),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
      mfa: mfaCon('aal2'),
    },
    rpc,
    storage: {
      from: () => ({ download: () => Promise.resolve({ data: null, error: new Error('x') }) }),
    },
    from: (tabla: string) => ({
      select: () => ({
        eq: () => Promise.resolve({ data: TABLAS[tabla] ?? [], error: null }),
      }),
    }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  Object.assign(rpc, { router })
  return rpc as typeof rpc & { router: typeof router }
}

describe('Administración · revisión', () => {
  it('una cuenta del equipo que abre el Inicio llega a su panel', async () => {
    const { router } = abrir('/')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/inicio'))
  })

  it('las solicitudes empiezan en blanco y cada una se abre con sus documentos', async () => {
    abrir('/admin/solicitudes')
    const fila = await screen.findByRole('region', { name: 'Salón Las Palmas' })
    expect(screen.getByText(/Elige una solicitud de la lista/)).toBeInTheDocument()
    await userEvent.click(within(fila).getByRole('button', { name: /Salón Las Palmas/ }))
    expect(await within(fila).findByRole('button', { name: /INE o pasaporte/ })).toHaveAttribute(
      'aria-current',
    )
    const decision = screen.getByRole('form', { name: 'Decisión de la solicitud' })
    expect(within(decision).getByText(/Falta revisar:/)).toHaveTextContent(
      'Falta revisar: INE o pasaporte, Constancia de situación fiscal (RFC)',
    )
    expect(screen.getByRole('button', { name: 'Aprobar negocio' })).toBeDisabled()
    // Al cerrarla, la derecha vuelve a quedar en blanco.
    await userEvent.click(within(fila).getByRole('button', { name: /Salón Las Palmas/ }))
    expect(screen.getByText(/Elige una solicitud de la lista/)).toBeInTheDocument()
  })

  it('marcar un documento pasa al siguiente y, con todos bien, se aprueba', async () => {
    const rpc = abrir('/admin/solicitudes?negocio=n1')
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    await userEvent.click(screen.getByRole('button', { name: 'Está bien' }))
    expect(screen.getByRole('heading', { name: /Constancia/ })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Está bien' }))
    await userEvent.click(screen.getByRole('button', { name: 'Aprobar negocio' }))
    expect(await screen.findByText('Aprobaste Salón Las Palmas.')).toBeInTheDocument()
    expect(rpc).toHaveBeenCalledWith('admin_revisar_negocio', {
      p_negocio: 'n1',
      p_decision: 'aprobado',
      p_nota: '',
      p_documentos: {},
    })
  })

  it('si la página se recarga a media revisión, sigue en el mismo documento con sus marcas', async () => {
    abrir('/admin/solicitudes')
    const fila = await screen.findByRole('region', { name: 'Salón Las Palmas' })
    await userEvent.click(within(fila).getByRole('button', { name: /Salón Las Palmas/ }))
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    await userEvent.click(screen.getByRole('button', { name: 'Está bien' }))
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    await userEvent.type(screen.getByLabelText('¿Qué tiene que corregir?'), 'Falta una hoja.')
    cleanup()

    abrir('/admin/solicitudes')
    expect(await screen.findByRole('heading', { name: /Constancia/ })).toBeInTheDocument()
    expect(screen.getByLabelText('¿Qué tiene que corregir?')).toHaveValue('Falta una hoja.')
    expect(screen.getByRole('button', { name: /INE o pasaporte.*Bien/ })).toBeInTheDocument()
  })

  it('cada documento por corregir lleva su nota y se mandan juntas', async () => {
    const rpc = abrir('/admin/solicitudes?negocio=n1')
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    expect(screen.queryByLabelText('¿Qué tiene que corregir?')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    // Se queda en el documento, con su cuadro a la vista y el botón todavía apagado.
    await userEvent.type(screen.getByLabelText('¿Qué tiene que corregir?'), 'Se ve borrosa.')
    expect(screen.getByRole('button', { name: 'Pedir correcciones' })).toBeDisabled()

    await userEvent.click(
      screen.getByRole('button', { name: 'Constancia de situación fiscal (RFC)' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    expect(screen.getByRole('radio', { name: /^Aprobar/ })).toBeDisabled()
    expect(screen.getByText(/Falta escribir qué tiene que corregir/)).toBeInTheDocument()
    const enviar = screen.getByRole('button', { name: 'Pedir correcciones' })
    expect(enviar).toBeDisabled()
    await userEvent.type(screen.getByLabelText('¿Qué tiene que corregir?'), 'Falta una hoja.')
    await userEvent.click(enviar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('admin_revisar_negocio', {
        p_negocio: 'n1',
        p_decision: 'falta_info',
        p_nota:
          'INE o pasaporte: Se ve borrosa.\nConstancia de situación fiscal (RFC): Falta una hoja.',
        p_documentos: { d1: 'rechazado', d2: 'rechazado' },
      }),
    )
  })

  it('marcar por corregir avisa que todavía no se manda y lleva a lo que falta', async () => {
    const rpc = abrir('/admin/solicitudes?negocio=n1')
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    expect(screen.getByText(/El proveedor se entera hasta que picas/)).toBeInTheDocument()
    await userEvent.click(
      screen.getByRole('button', { name: 'Constancia de situación fiscal (RFC)' }),
    )
    expect(rpc).not.toHaveBeenCalledWith('admin_revisar_negocio', expect.anything())
  })

  it('un documento ya aprobado se puede cambiar sin que la pantalla salte a otro', async () => {
    const [ine, rfc] = NEGOCIO.documentos
    abrir('/admin/solicitudes?negocio=n1', {
      documentos: [ine, { ...rfc, status: 'aprobado' }],
    })
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    await userEvent.click(screen.getByRole('button', { name: /^Constancia.*Bien/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    expect(screen.getByRole('heading', { level: 2, name: /Constancia/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'INE o pasaporte' })).toBeInTheDocument()
  })

  it('a un negocio ya aprobado se le pueden pedir correcciones, confirmando', async () => {
    const rpc = abrir('/admin/negocios/n1?ver=documentos', {
      status: 'aprobado',
      documentos: NEGOCIO.documentos.map((d) => ({ ...d, status: 'aprobado' })),
    })
    const ine = await screen.findByRole('radiogroup', { name: 'INE o pasaporte' })
    expect(screen.queryByRole('button', { name: /^Pedir correcciones/ })).toBeNull()
    await userEvent.click(within(ine).getByRole('radio', { name: 'Por corregir' }))
    await userEvent.type(screen.getByLabelText(/Nota para el proveedor/), 'La INE ya venció.')
    const enviar = screen.getByRole('button', { name: 'Pedir correcciones (1)' })
    expect(enviar).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Rechazar solicitud' })).toBeNull()
    await userEvent.click(screen.getByRole('checkbox', { name: /deja de verse/ }))
    await userEvent.click(enviar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('admin_revisar_negocio', {
        p_negocio: 'n1',
        p_decision: 'falta_info',
        p_nota: 'La INE ya venció.',
        p_documentos: { d1: 'rechazado', d2: 'aprobado' },
      }),
    )
  })

  it('pedir correcciones pide una nota y manda los documentos marcados', async () => {
    const rpc = abrir('/admin/negocios/n1')
    expect(await screen.findByRole('heading', { name: 'Salón Las Palmas' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Pedir correcciones/ }))
    expect(
      await screen.findByText('Escribe qué tiene que corregir el proveedor.'),
    ).toBeInTheDocument()

    const ine = screen.getByRole('radiogroup', { name: 'INE o pasaporte' })
    await userEvent.click(within(ine).getByRole('radio', { name: 'Por corregir' }))
    await userEvent.type(
      screen.getByLabelText(/Nota para el proveedor/),
      'La INE se ve borrosa, súbela de nuevo.',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Pedir correcciones (1)' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('admin_revisar_negocio', {
        p_negocio: 'n1',
        p_decision: 'falta_info',
        p_nota: 'La INE se ve borrosa, súbela de nuevo.',
        p_documentos: { d1: 'rechazado', d2: 'aprobado' },
      }),
    )
  })

  it('con documentos por corregir no sale "Aprobar negocio"; aprobar un permiso lo manda', async () => {
    const rpc = abrir('/admin/negocios/n1')
    const ine = await screen.findByRole('radiogroup', { name: 'INE o pasaporte' })
    expect(screen.getByRole('button', { name: 'Aprobar negocio' })).toBeInTheDocument()
    await userEvent.click(within(ine).getByRole('radio', { name: 'Por corregir' }))
    expect(screen.queryByRole('button', { name: 'Aprobar negocio' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Pedir correcciones (1)' })).toBeInTheDocument()
    await userEvent.click(within(ine).getByRole('radio', { name: 'Bien' }))
    expect(screen.getByRole('button', { name: 'Aprobar negocio' })).toBeInTheDocument()

    const permiso = screen.getByText('Licencia de funcionamiento municipal').closest('li')!
    await userEvent.click(within(permiso).getByRole('button', { name: 'Aprobar' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('admin_revisar_permiso', {
        p_permiso: 'p1',
        p_decision: 'aprobado',
        p_nota: '',
      }),
    )
  })

  it('un negocio aprobado se abre en Negocios con sus servicios, y cada uno ahí mismo', async () => {
    const { router } = abrir('/admin/negocios/n1', {
      status: 'aprobado',
      servicios: [
        {
          id: 's1',
          nombre: 'Salón Grande',
          categoria: 'salones',
          lugar: 'Av. 1',
          estado: 'publicado',
        },
        { id: 's2', nombre: 'Banquete', categoria: 'catering', lugar: null, estado: 'borrador' },
      ],
      permisos: [{ ...NEGOCIO.permisos[0], lugar: 'Av. 1', status: 'aprobado' }],
    })
    const tarjeta = await screen.findByRole('link', { name: /Salón Grande/ })
    expect(screen.getByRole('link', { name: 'Servicios · 2' })).toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'Negocios', current: 'page' })).toBeInTheDocument()
    expect(await within(tarjeta).findByText('Desde $14,000 por evento')).toBeInTheDocument()
    expect(within(tarjeta).getByText('Publicado')).toBeInTheDocument()
    expect(screen.queryByText('Documentos del negocio')).toBeNull()

    await userEvent.click(tarjeta)
    expect(router.state.location.pathname).toBe('/admin/negocios/n1')
    expect(await screen.findByRole('heading', { name: 'Salón Grande' })).toBeInTheDocument()
    expect(screen.getByText('Estacionamiento')).toBeInTheDocument()
    // La foto rechazada no sale; la que falta revisar lo dice.
    expect(screen.getAllByRole('button', { name: /Ver foto/ })).toHaveLength(2)
    expect(screen.getByText('Por revisar')).toBeInTheDocument()
    expect(screen.getByText('Licencia de funcionamiento municipal')).toBeInTheDocument()
  })
})
