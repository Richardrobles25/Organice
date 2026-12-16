import { render, screen } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { expect, it, vi } from 'vitest'
import { AuthProvider } from '@/features/auth'
import { direccionSat, leerPaginaSat } from '../../../../supabase/functions/constancia-sat/leer'
import { ConstanciaSat } from './ConstanciaSat'

// RF-085 · Consulta de la constancia fiscal en el SAT. RFC y nombres inventados.

const BASE = 'https://siat.sat.gob.mx/app/qr/faces/pages/mobile/validadorqr.jsf'
const QR = `${BASE}?D1=10&D2=1&D3=12345678901_LORC800101AB1`
const qr = vi.hoisted(() => ({ actual: '' as unknown }))
vi.mock('./usar-qr', () => ({ useQr: () => qr.actual }))

const renglon = (dato: string, valor: string) =>
  `<tr><td role="gridcell"><span style="font-weight: bold;">${dato}:</span></td>
   <td role="gridcell" style="text-align:left;">${valor} </td></tr>`
const pagina = (rfc: string, ...renglones: string[]) =>
  `<html><body><li>El RFC: ${rfc}, tiene asociada la siguiente información.</li>
   <table><tbody>${renglones.join('')}</tbody></table></body></html>`

it('solo acepta el QR de una constancia del SAT y arma la dirección de nuevo', () => {
  expect(direccionSat(QR + '&otro=1')).toBe(QR)
  for (const malo of [
    QR.replace('siat.sat.gob.mx', 'siat.sat.gob.mx.ejemplo.test'),
    QR.replace('https://', 'https://a@ejemplo.test/?x='),
    QR.replace('https', 'http'),
    QR.replace('/app/qr', '/otra'),
    QR.replace('D1=10', 'D1=9'),
    BASE + '?D1=10&D2=1&D3=0',
    'http://localhost:54321',
    'no es un enlace',
  ])
    expect(direccionSat(malo), malo).toBeNull()
})

it('toma nombre, RFC y situación, y deja fuera CURP, correo y domicilio', () => {
  const fisica = pagina(
    'LORC800101AB1',
    renglon('CURP', 'CURPINVENTADA'),
    renglon('Nombre', 'MAR&Iacute;A'),
    renglon('Apellido Paterno', 'PEÑA'),
    renglon('Apellido Materno', 'RU&#205;Z'),
    renglon('Situación del contribuyente', 'ACTIVO'),
    renglon('Nombre de la vialidad', 'CALLE INVENTADA'),
  )
  expect(leerPaginaSat(fisica)).toEqual({
    rfc: 'LORC800101AB1',
    nombre: 'MARÍA PEÑA RUÍZ',
    situacion: 'ACTIVO',
  })
  expect(
    leerPaginaSat(
      pagina(
        'ABC010101AB1',
        renglon('Denominación o Razón Social', 'FIESTAS &amp; MAS'),
        renglon('Situaci&oacute;n del contribuyente', 'SUSPENDIDO'),
      ),
    ),
  ).toEqual({ rfc: 'ABC010101AB1', nombre: 'FIESTAS & MAS', situacion: 'SUSPENDIDO' })
})

it('distingue una constancia que no existe de una página que cambió', () => {
  expect(leerPaginaSat('<p>No se encontró información de la cédula</p>')).toBe('no_encontrada')
  expect(leerPaginaSat('<p>Al RFC: ABC010101AB1 no se le ha emitido su Cédula</p>')).toBe(
    'no_encontrada',
  )
  expect(leerPaginaSat('<h1>Mantenimiento</h1>')).toBeNull()
})

function abrir(respuesta: unknown, enlace: unknown = { tipo: 'oficial', sitio: 'x', url: QR }) {
  qr.actual = enlace
  const invoke = vi.fn().mockResolvedValue(respuesta)
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
    },
    functions: { invoke },
  } as unknown as SupabaseClient
  render(
    <AuthProvider client={client}>
      <ConstanciaSat
        ruta="a.pdf"
        idNegocio="n1"
        persona="fisica"
        negocio="Salón Las Palmas"
        dueno="Carmen López"
        aMano={<p>cajas</p>}
      />
    </AuthProvider>,
  )
  return invoke
}
const sat = (nombre: string, situacion = 'ACTIVO', rfc = 'LORC800101AB1') => ({
  data: { encontrada: true, rfc, nombre, situacion },
  error: null,
})

it('muestra lo que contesta el SAT sin pedir que se escriba nada', async () => {
  const invoke = abrir(sat('CARMEN LOPEZ RUIZ'))
  expect(await screen.findByText('Coincide con el dueño')).toBeInTheDocument()
  expect(screen.getByText('Activo')).toBeInTheDocument()
  expect(screen.queryByText('cajas')).toBeNull()
  expect(invoke).toHaveBeenCalledWith('constancia-sat', { body: { negocio: 'n1', qr: QR } })
})

it('avisa si es de otra persona, está suspendida o es de una empresa', async () => {
  abrir(sat('MARIO PEÑA', 'SUSPENDIDO', 'ABC010101AB1'))
  expect(
    await screen.findByText('No coincide con Carmen López ni con Salón Las Palmas'),
  ).toBeInTheDocument()
  expect(screen.getByText('Suspendido')).toHaveClass(/alerta/)
  expect(screen.getByText(/Es de una empresa/)).toBeInTheDocument()
})

it('avisa si el SAT no la tiene', async () => {
  abrir({ data: { encontrada: false }, error: null })
  expect(await screen.findByText(/El SAT no tiene una constancia/)).toBeInTheDocument()
})

it('si el SAT no contesta o no hay QR, quedan las cajas para hacerlo a mano', async () => {
  abrir({ data: null, error: new Error('502') })
  expect(await screen.findByText(/El SAT no contestó/)).toBeInTheDocument()
  expect(screen.getByText('cajas')).toBeInTheDocument()
})

it('no manda nada al servidor si el QR no es de una constancia', () => {
  const invoke = abrir(null, { tipo: 'ajeno', sitio: 'ejemplo.test' })
  expect(screen.getByText('cajas')).toBeInTheDocument()
  expect(invoke).not.toHaveBeenCalled()
})
