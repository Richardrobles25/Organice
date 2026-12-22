import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from './api'
import { mfaCon, PERMISOS_DUENO, PERMISOS_SOPORTE } from './datos-de-prueba'

// Pieza 1.11 · Marco del panel: menú lateral de módulos por rol, Bandeja de Soporte, módulos que
// traen otros bloques, búsqueda ⌘K y Configuración (solo el dueño la cambia).

const SESION = {
  access_token: 't',
  user: { id: 'p1', email: 'equipo@ejemplo.test', user_metadata: { full_name: 'Ana' } },
} as unknown as Session

const PERMISOS_FINANZAS = {
  roles: ['finanzas'],
  permisos: ['ver_dinero', 'reembolsar', 'multar', 'cupones', 'ver_bitacora_dinero'],
  estado: 'activo',
  solo_lectura: false,
}

const SOLICITUD = {
  id: 'n1',
  nombre: 'Banquetes Nayar',
  tipo_persona: 'fisica',
  municipio: 'Tepic',
  estado: 'Nayarit',
  status: 'pendiente',
  enviado: '2026-12-02T10:00:00Z',
  dueno: 'Jorge Medina',
  correo: 'j@ejemplo.test',
  documentos: 3,
  categorias: ['catering'],
}
const PERMISO = {
  id: 'pp1',
  negocio: 'n2',
  nombre_negocio: 'Terraza Cerro Azul',
  requisito: 'Licencia de funcionamiento',
  emisor: 'Ayuntamiento',
  obligatorio: true,
  categoria: 'salones',
  lugar: null,
  ruta: 'x.pdf',
  archivo: 'licencia.pdf',
  status: 'en_revision',
  nota: null,
  subido: '2026-12-01T10:00:00Z',
  servicios: 'Renta',
}

const FOTO = {
  id: 'f1',
  url: 'https://fotos.test/1.webp',
  seccion: null,
  principal: true,
  subida: '2026-12-16T10:00:00Z',
  negocio: 'n1',
  nombre_negocio: 'Eventos Uno',
  servicio: 's1',
  nombre_servicio: 'Salón Uno',
}

let alCambiarSesion: (evento: string, session: Session) => void

function abrir(ruta: string, permisos: unknown, negocios: unknown[] = []) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'mis_permisos'
        ? { data: permisos, error: null }
        : nombre === 'admin_solicitudes'
          ? { data: [SOLICITUD], error: null }
          : nombre === 'admin_negocios'
            ? { data: negocios, error: null }
            : nombre === 'admin_permisos'
              ? { data: [PERMISO], error: null }
              : nombre === 'admin_fotos'
                ? { data: [FOTO, { ...FOTO, id: 'f2' }], error: null }
                : nombre === 'configuracion_general'
                  ? {
                      data: {
                        comision_general: 0.07,
                        tarifa_servicio: { activa: false, porcentaje: 0.03 },
                        limites: {
                          reembolso_dueno: 5000,
                          multa_dueno: 3000,
                          cancelacion_proveedor: 0.1,
                          respuesta_horas: 24,
                        },
                      },
                      error: null,
                    }
                  : { data: [], error: null },
    ),
  )
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn((f: typeof alCambiarSesion) => {
        alCambiarSesion = f
        return { data: { subscription: { unsubscribe: vi.fn() } } }
      }),
      signOut: vi.fn(),
      mfa: mfaCon('aal2'),
    },
    rpc,
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { router, rpc, client }
}

describe('Panel del equipo', () => {
  beforeEach(() => olvidarPermisos())

  it('al renovarse la sesión, la pantalla no se vacía ni pierde lo que se escribió', async () => {
    const { client } = abrir('/admin/solicitudes', PERMISOS_SOPORTE)
    const buscar = await screen.findByLabelText('Buscar solicitudes')
    await userEvent.type(buscar, 'nayar')
    // La respuesta de los dos pasos tarda: antes, en ese rato se desmontaba todo.
    vi.spyOn(client.auth.mfa, 'getAuthenticatorAssuranceLevel').mockReturnValue(
      new Promise(() => {}),
    )
    act(() => alCambiarSesion('TOKEN_REFRESHED', { ...SESION, access_token: 'otro' }))
    expect(screen.getByLabelText('Buscar solicitudes')).toBe(buscar)
    expect(buscar).toHaveValue('nayar')
  })

  it('si falla la conexión al leer los permisos, no manda al inicio: vuelve a preguntar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { router, rpc } = abrir('/admin/solicitudes', PERMISOS_SOPORTE)
      rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } } as never)
      await waitFor(() => expect(rpc).toHaveBeenCalledWith('mis_permisos'))
      expect(screen.queryByLabelText('Buscar solicitudes')).toBeNull()
      expect(router.state.location.pathname).toBe('/admin/solicitudes')
      await act(async () => vi.advanceTimersByTimeAsync(3100))
      expect(await screen.findByLabelText('Buscar solicitudes')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('Soporte abre su Bandeja con solicitudes y permisos juntos, el más antiguo primero', async () => {
    abrir('/admin', PERMISOS_SOPORTE)
    expect(await screen.findByRole('heading', { name: 'Bandeja' })).toBeInTheDocument()
    const tabla = await screen.findByRole('table', { name: 'Bandeja' })
    const filas = within(tabla).getAllByRole('row').slice(1)
    expect(filas[0]).toHaveTextContent('Licencia de funcionamiento')
    expect(filas[1]).toHaveTextContent('Banquetes Nayar')
    expect(filas[2]).toHaveTextContent('2 fotos · Salón Uno')
    expect(within(filas[2]).getByRole('cell', { name: 'Abrir' })).toHaveAttribute(
      'href',
      '/admin/fotos?ver=s1',
    )
    const menu = screen.getByRole('navigation', { name: 'Módulos' })
    expect(within(menu).getByRole('link', { name: /Bandeja/ })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(menu).queryByRole('link', { name: /Movimientos/ })).toBeNull()
  })

  it('RF-094 · el Inicio del dueño lleva a las fotos por revisar', async () => {
    const { router } = abrir('/admin', PERMISOS_DUENO)
    await userEvent.click(await screen.findByRole('link', { name: /Fotos por revisar\s*2/ }))
    expect(router.state.location.pathname).toBe('/admin/fotos')
  })

  it('las listas largas se pasan por páginas con flechas', async () => {
    const muchas = Array.from({ length: 13 }, (_, i) => ({
      ...SOLICITUD,
      id: 'n' + i,
      nombre: 'Negocio ' + i,
      status: 'aprobado',
      creado: '2026-12-02T10:00:00Z',
    }))
    abrir('/admin/negocios', PERMISOS_SOPORTE, muchas)
    expect(await screen.findByText('1 a 10 de 13')).toBeInTheDocument()
    expect(screen.getByText('Negocio 9')).toBeInTheDocument()
    expect(screen.queryByText('Negocio 10')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Página anterior' })[0]).toBeDisabled()
    await userEvent.click(screen.getAllByRole('button', { name: 'Página siguiente' })[0])
    expect(screen.getByText('11 a 13 de 13')).toBeInTheDocument()
    expect(screen.getByText('Negocio 12')).toBeInTheDocument()
    expect(screen.queryByText('Negocio 0')).toBeNull()
  })

  it('Finanzas ve los módulos de dinero y no los de Soporte', async () => {
    abrir('/admin/inicio', PERMISOS_FINANZAS)
    expect(await screen.findByRole('heading', { name: 'Resumen' })).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Módulos' })
    expect(within(menu).getByRole('link', { name: /Movimientos/ })).toBeInTheDocument()
    expect(within(menu).getByRole('link', { name: /Configuración/ })).toBeInTheDocument()
    expect(within(menu).queryByRole('link', { name: /Solicitudes/ })).toBeNull()
    expect(within(menu).queryByRole('link', { name: /Equipo/ })).toBeNull()
  })

  it('un módulo que trae otro bloque dice cuál y quién lo programa', async () => {
    abrir('/admin/pendiente/disputas', PERMISOS_SOPORTE)
    expect(await screen.findByRole('heading', { name: 'Disputas' })).toBeInTheDocument()
    expect(screen.getByText(/Llega con el bloque B6/)).toBeInTheDocument()
    expect(screen.getByText(/lo programa Nicolás/)).toBeInTheDocument()
  })

  it('⌘K pone el cursor en la búsqueda de la barra y los resultados salen ahí mismo', async () => {
    const { router } = abrir('/admin/inicio', PERMISOS_SOPORTE)
    await screen.findByRole('heading', { name: 'Bandeja' })
    await userEvent.keyboard('{Meta>}k{/Meta}')
    const busqueda = screen.getByRole('combobox', { name: 'Buscar' })
    expect(busqueda).toHaveFocus()
    expect(screen.queryByRole('dialog')).toBeNull()
    await userEvent.type(busqueda, 'permis')
    expect(
      within(screen.getByRole('listbox', { name: 'Resultados' })).getByRole('option', {
        name: /Permisos/,
      }),
    ).toBeInTheDocument()
    await userEvent.keyboard('{Enter}')
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/permisos'))
  })

  it('Soporte no abre la Configuración; el dueño sí la cambia', async () => {
    const soporte = abrir('/admin/configuracion', PERMISOS_SOPORTE)
    await waitFor(() => expect(soporte.router.state.location.pathname).toBe('/admin/inicio'))
  })

  it('el dueño ve la configuración con los botones para cambiarla', async () => {
    abrir('/admin/configuracion', PERMISOS_DUENO)
    expect(await screen.findByRole('heading', { name: 'Configuración' })).toBeInTheDocument()
    const tarifa = await screen.findByRole('region', { name: 'Tarifa de servicio' })
    expect(within(tarifa).getByText('3 %')).toBeInTheDocument()
    expect(within(tarifa).getByText('Apagada')).toBeInTheDocument()
    expect(within(tarifa).getByRole('button', { name: 'Encender' })).toBeInTheDocument()
  })

  it('el dueño cambia un límite con su motivo', async () => {
    const { rpc } = abrir('/admin/configuracion', PERMISOS_DUENO)
    const tasa = await screen.findByRole('region', { name: 'Tasa de cancelación del proveedor' })
    expect(within(tasa).getByText('10 %')).toBeInTheDocument()
    expect(
      within(
        await screen.findByRole('region', { name: 'Reembolso que necesita a un dueño' }),
      ).getByText('$5,000.00'),
    ).toBeInTheDocument()
    await userEvent.click(within(tasa).getByRole('button', { name: 'Cambiar' }))
    const campo = within(tasa).getByRole('textbox', { name: 'Tasa de cancelación del proveedor' })
    await userEvent.clear(campo)
    await userEvent.type(campo, '15')
    await userEvent.type(
      within(tasa).getByRole('textbox', { name: /Motivo/ }),
      'Más margen al arrancar',
    )
    await userEvent.click(within(tasa).getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('cambiar_limite', {
        p_clave: 'cancelacion_proveedor',
        p_valor: 0.15,
        p_motivo: 'Más margen al arrancar',
      }),
    )
  })
})
