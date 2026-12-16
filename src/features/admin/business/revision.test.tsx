import { render, screen, waitFor, within } from '@testing-library/react'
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

function abrir(ruta: string) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'mis_permisos'
        ? { data: PERMISOS_DUENO, error: null }
        : nombre === 'admin_negocio'
          ? { data: NEGOCIO, error: null }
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
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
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
    expect(screen.getByText('Falta marcar 2 documentos para decidir.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Aprobar negocio' })).toBeNull()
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

  it('con algo por corregir no se aprueba: pide la nota y manda los documentos marcados', async () => {
    const rpc = abrir('/admin/solicitudes?negocio=n1')
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    await userEvent.click(screen.getByRole('button', { name: 'Por corregir' }))
    await userEvent.click(screen.getByRole('button', { name: 'Está bien' }))
    expect(screen.getByRole('radio', { name: /^Aprobar/ })).toBeDisabled()
    const enviar = screen.getByRole('button', { name: 'Pedir correcciones' })
    expect(enviar).toBeDisabled()
    await userEvent.type(screen.getByLabelText('¿Qué tiene que corregir?'), 'La INE se ve borrosa.')
    await userEvent.click(enviar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('admin_revisar_negocio', {
        p_negocio: 'n1',
        p_decision: 'falta_info',
        p_nota: 'La INE se ve borrosa.',
        p_documentos: { d1: 'rechazado', d2: 'aprobado' },
      }),
    )
  })

  it('compara al momento lo que se copia del documento, sin mandarlo', async () => {
    const rpc = abrir('/admin/solicitudes?negocio=n1')
    await screen.findByRole('heading', { name: 'INE o pasaporte' })
    const nombre = screen.getByRole('textbox', { name: 'Nombre en el documento' })
    await userEvent.type(nombre, 'LOPEZ RUIZ CARMEN')
    expect(screen.getByText('Coincide con el dueño')).toBeInTheDocument()
    await userEvent.clear(nombre)
    await userEvent.type(nombre, 'Mario Peña')
    expect(screen.getByText('No coincide con Carmen López')).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox', { name: 'Año en que vence' }), '2020')
    expect(screen.getByText('Ya venció')).toBeInTheDocument()
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('Mario')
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
})
