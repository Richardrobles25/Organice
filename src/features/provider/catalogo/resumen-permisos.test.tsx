import { render, screen } from '@testing-library/react'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { routes } from '@/app/routes'
import { AuthProvider } from '@/features/auth'

// Bloque B1 · RF-062 · Paso 6: el resumen nunca dice "No pide permisos" de un salón solo porque
// la lista todavía no llega o no se pudo leer.

const SESION = {
  user: { id: 'p1', email: 'jardin@ejemplo.test', user_metadata: { full_name: 'Carmen' } },
} as unknown as Session

const negocio = {
  id: 'n1',
  name: 'Jardín Los Almendros',
  description: null,
  state: 'Nayarit',
  municipality: 'Tepic',
  colonia: null,
  time_zone: 'America/Mazatlan',
  status: 'aprobado',
  submitted_at: '2026-12-01T00:00:00Z',
  categorias: ['salones'],
  whatsapp: '+523115550198',
  person_type: 'fisica',
}

const salon = {
  id: 's1',
  name: 'Renta del salón con jardín',
  description: 'Salón con jardín para 200 personas.',
  kind: 'principal',
  categoria: 'salones',
  active: false,
  capacity_max: 200,
  duration_min: 480,
  included_items: [],
  deposit_pct: 30,
  requires_deposit: true,
  deposit_pct_efectivo: 30,
  requires_deposit_efectivo: true,
  price_from: 15000,
  price_unit: 'fijo',
  foto: null,
  tarifas: [],
  estado: 'borrador',
  place: null,
  permit_answers: {},
  created_at: '2026-12-03T00:00:00Z',
}

const requisito = (codigo: string, nombre: string, estado: string | null) => ({
  id: codigo,
  codigo,
  nombre,
  emisor: null,
  obligatorio: true,
  por_lugar: true,
  pregunta_clave: null,
  permiso: estado ? `p-${codigo}` : null,
  ruta: estado ? `n1/${codigo}.pdf` : null,
  archivo: estado ? `${codigo}.pdf` : null,
  estado,
  nota: null,
})

/** Consulta encadenable de mentira: `.from(...).select(...).eq(...)` responde una lista vacía. */
function consulta(): unknown {
  const q: unknown = new Proxy(
    {},
    {
      get: (_, k) =>
        k === 'then' ? (listo: (r: unknown) => void) => listo({ data: [], error: null }) : () => q,
    },
  )
  return q
}

function abrir(requisitos: () => Promise<unknown>) {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: SESION } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    rpc: vi.fn((nombre: string) =>
      nombre === 'requisitos_servicio'
        ? requisitos()
        : Promise.resolve(
            nombre === 'mi_negocio'
              ? { data: [negocio], error: null }
              : nombre === 'mi_catalogo'
                ? { data: [salon], error: null }
                : { data: [], error: null },
          ),
    ),
    from: consulta,
  } as unknown as SupabaseClient
  const router = createMemoryRouter(routes, {
    initialEntries: ['/proveedor/servicios/nuevo?paso=6&id=s1'],
  })
  render(
    <AuthProvider client={client}>
      <RouterProvider router={router} />
    </AuthProvider>,
  )
}

describe('Paso 6 · permisos en el resumen', () => {
  it('mientras revisa, lo dice y no deja publicar', async () => {
    abrir(() => new Promise(() => undefined))
    expect(await screen.findByText('Revisando tus permisos…')).toBeInTheDocument()
    expect(screen.queryByText('No pide permisos')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Publicar|Enviar a revisión/ })).toBeDisabled()
  })

  it('muestra cada permiso obligatorio del salón con su estado', async () => {
    abrir(() =>
      Promise.resolve({
        data: [
          requisito('licencia', 'Licencia de funcionamiento municipal', 'aprobado'),
          requisito('pc', 'Protección Civil', 'pendiente'),
        ],
        error: null,
      }),
    )
    expect(
      await screen.findByText(
        'Licencia de funcionamiento municipal: aprobado · Protección Civil: por revisar',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Enviar a revisión' })).toBeEnabled()
  })

  it('si no se pudo leer, no dice que no pide permisos', async () => {
    abrir(() => Promise.resolve({ data: null, error: { message: 'sin red' } }))
    expect(
      await screen.findByText('No pudimos revisar tus permisos. Vuelve al paso 4 para verlos.'),
    ).toBeInTheDocument()
    expect(screen.queryByText('No pide permisos')).not.toBeInTheDocument()
  })
})
