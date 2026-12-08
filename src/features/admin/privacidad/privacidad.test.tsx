import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'
import { olvidarPermisos } from '../team/api'
import { mfaCon, PERMISOS_SOPORTE } from '../team/datos-de-prueba'
import { diasHabilesHasta, plazo, type SolicitudPrivacidad } from './api'

// Pieza 1.11 · RF-109 · Solicitudes de privacidad (derechos ARCO).

const SESION = {
  access_token: 't',
  user: { id: 'p1', email: 'soporte@ejemplo.test', user_metadata: { full_name: 'Laura' } },
} as unknown as Session

const base: SolicitudPrivacidad = {
  id: 's1',
  cuenta: 'c1',
  nombre: 'Ana López',
  correo: 'ana@ejemplo.test',
  tipo: 'cancelacion',
  estado: 'abierta',
  detalle: 'Borren mis datos, por favor.',
  llego: '2026-12-07T18:00:00Z',
  vence: '2027-01-04',
  respuesta: null,
  atendio: null,
  resuelta: null,
}

const DATOS = {
  perfil: {
    nombre: 'Ana',
    apellido: 'López',
    telefono: '3111234567',
    nacimiento: null,
    estado: 'activa',
    desde: '2026-03-14T10:00:00Z',
  },
  correo: 'ana@ejemplo.test',
  conteos: { eventos: 1, reservas: 2, favoritos: 3, consentimientos: 2 },
  promociones: true,
  impedimentos: [] as string[],
}

function abrir(ruta: string, lista: SolicitudPrivacidad[], datos = DATOS) {
  const rpc = vi.fn((nombre: string) =>
    Promise.resolve(
      nombre === 'mis_permisos'
        ? { data: PERMISOS_SOPORTE, error: null }
        : nombre === 'privacidad_lista'
          ? { data: lista, error: null }
          : nombre === 'privacidad_datos'
            ? { data: datos, error: null }
            : { data: null, error: null },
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
    from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }),
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, { initialEntries: [ruta] })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
  return { rpc, router }
}

describe('Solicitudes de privacidad', () => {
  beforeEach(() => {
    olvidarPermisos()
    localStorage.clear()
  })

  it('cuenta los días hábiles sin sábados ni domingos', () => {
    const lunes = new Date(2026, 11, 7)
    expect(diasHabilesHasta('2026-12-08', lunes)).toBe(1)
    expect(diasHabilesHasta('2026-12-14', lunes)).toBe(5)
    expect(diasHabilesHasta('2027-01-04', lunes)).toBe(20)
    expect(diasHabilesHasta('2026-12-04', lunes)).toBe(-1)
  })

  it('marca en beige las que vencen pronto y en rojo las vencidas', () => {
    const hoy = new Date(2026, 11, 7)
    expect(plazo({ ...base, vence: '2026-12-09' }, hoy)).toEqual({
      texto: '2 días hábiles',
      tono: 'por_vencer',
    })
    expect(plazo({ ...base, vence: '2026-12-04' }, hoy).tono).toBe('vencida')
    expect(plazo({ ...base, estado: 'resuelta' }, hoy).texto).toBe('Respondida')
  })

  it('Soporte ve la lista en su menú, con el derecho y el plazo', async () => {
    abrir('/admin/privacidad', [
      base,
      { ...base, id: 's2', nombre: 'Beto Ruiz', tipo: 'acceso', estado: 'resuelta' },
    ])
    expect(await screen.findByRole('heading', { name: 'Solicitudes de privacidad' })).toBeVisible()
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('aria-current', 'page')
    const tabla = await screen.findByRole('table', { name: 'Solicitudes de privacidad' })
    expect(within(tabla).getByText('Ana López')).toBeVisible()
    expect(within(tabla).getByText('Cancelación')).toBeVisible()
    // Las respondidas no salen en "Abiertas".
    expect(within(tabla).queryByText('Beto Ruiz')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Respondidas · 1/ }))
    expect(within(tabla).getByText('Beto Ruiz')).toBeVisible()
  })

  it('no deja borrar si algo lo impide y explica qué', async () => {
    abrir('/admin/privacidad/s1', [base], {
      ...DATOS,
      impedimentos: ['Tiene reservas por venir: se cancelan con su reembolso.'],
    })
    expect(await screen.findByRole('heading', { name: 'Ana López' })).toBeVisible()
    expect(await screen.findByRole('button', { name: 'Borrar sus datos' })).toBeDisabled()
    expect(screen.getByRole('note')).toHaveTextContent('Tiene reservas por venir')
  })

  it('borra con confirmación y cierra con una respuesta', async () => {
    const { rpc } = abrir('/admin/privacidad/s1', [base])
    await userEvent.click(await screen.findByRole('button', { name: 'Borrar sus datos' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sí, borrar' }))
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('privacidad_borrar', { p_solicitud: 's1' }),
    )
    const cerrar = screen.getByRole('button', { name: 'Resolver y cerrar' })
    expect(cerrar).toBeDisabled()
    await userEvent.type(
      screen.getByRole('textbox', { name: /Respuesta para Ana/ }),
      'Hola Ana, borramos tus datos personales.',
    )
    await userEvent.click(cerrar)
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('privacidad_cerrar', {
        p_solicitud: 's1',
        p_estado: 'resuelta',
        p_respuesta: 'Hola Ana, borramos tus datos personales.',
      }),
    )
  })
})
