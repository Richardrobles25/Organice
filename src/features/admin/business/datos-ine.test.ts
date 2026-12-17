import { describe, expect, it } from 'vitest'
import { casiMismoNombre } from './comprobar'
import { control, curpBien, leerDatos, noCuadra } from './datos-ine'

// Bloque B1 · RF-085 · Los datos de la identificación. Renglones inventados con el formato de la guía
// del INE (julio de 2026).

/** Reverso con dígitos de control correctos. */
const renglones = (cic: string, ocr: string, vence: string, emision = '03') => [
  `IDMEX${cic}${control(cic)}<<${ocr}`,
  `800705${control('800705')}M${vence}${control(vence)}MEX<${emision}<<12345<7`,
  'GOMEZ<VELAZQUEZ<<MARGARITA<<<<',
]

describe('dígito de control', () => {
  it('coincide con el ejemplo de la norma', () => {
    expect(control('520727')).toBe('3')
    expect(control('AB2134<<<')).toBe('5')
  })
})

describe('modelos con renglones para máquina (D a J)', () => {
  it('saca todo lo que pide la consulta', () => {
    expect(leerDatos(renglones('183657717', '4094011111110', '291231'), '')).toEqual({
      documento: 'ine',
      nombre: 'GOMEZ VELAZQUEZ MARGARITA',
      vence: '2029-12-31',
      cic: '183657717',
      identificador: '011111110',
      ocr: '4094011111110',
      clave: '',
      emision: '03',
      curp: '',
      seguro: true,
    })
  })
  it('corrige letras donde solo puede haber números', () => {
    const r = renglones('183657717', '4094011111110', '291231')
    r[0] = r[0].replace('183657717', 'I836S77I7')
    expect(leerDatos(r, '')).toMatchObject({ cic: '183657717', seguro: true })
  })
  it('si un número no cuadra lo entrega, pero sin darlo por seguro', () => {
    const r = renglones('183657717', '4094011111110', '291231')
    r[0] = r[0].replace('183657717', '183657718')
    expect(leerDatos(r, '')).toMatchObject({ cic: '183657718', seguro: false })
  })
  it('no toma como nombre un renglón lleno de números', () => {
    const [uno, dos] = renglones('183657717', '4094011111110', '361231')
    const frente = 'NOMBRE\nGOMEZ\nVELAZQUEZ\nMARGARITA\nDOMICILIO\nVICTORIA 25'
    expect(leerDatos([uno, dos, '7012<0AM351Z31<11MEX'], frente)?.nombre).toBe(
      'GOMEZ VELAZQUEZ MARGARITA',
    )
  })
  it('solo con el frente da lo que alcanza, sin decir que es un modelo anterior', () => {
    expect(
      leerDatos([], 'INSTITUTO NACIONAL ELECTORAL\nVIGENCIA\nGMVLMR80070501M100\n2019 - 2029'),
    ).toMatchObject({
      documento: 'ine',
      clave: 'GMVLMR80070501M100',
      vence: '2029-12-31',
      cic: '',
    })
  })
})

describe('otros documentos', () => {
  it('modelos A, B y C: clave de elector, emisión y OCR, no el folio', () => {
    const texto = `INSTITUTO FEDERAL ELECTORAL
REGISTRO FEDERAL DE ELECTORES
NOMBRE
GOMEZ
VELAZQUEZ
MARGARITA
DOMICILIO
FOLIO 0606010112345 AÑO DE REGISTRO 1991 02
CLAVE DE ELECTOR GMVLMR80070501M000
0122081809202`
    expect(leerDatos([], texto)).toMatchObject({
      documento: 'ine_anterior',
      nombre: 'GOMEZ VELAZQUEZ MARGARITA',
      clave: 'GMVLMR80070501M000',
      emision: '02',
      ocr: '0122081809202',
    })
  })
  it('pasaporte: nombre y vencimiento', () => {
    const datos = leerDatos(
      [
        'P<MEXGOMEZ<VELAZQUEZ<<MARGARITA<<<<<<<<<<<<<',
        `G123456780MEX800705${control('800705')}F291231${control('291231')}<<<<<<`,
      ],
      '',
    )
    expect(datos).toMatchObject({
      documento: 'pasaporte',
      nombre: 'GOMEZ VELAZQUEZ MARGARITA',
      vence: '2029-12-31',
      seguro: true,
    })
  })
  it('si no se lee nada útil devuelve null', () => {
    expect(leerDatos(['X7<'], 'manchas . , ~')).toBeNull()
  })
})

describe('CURP', () => {
  const CURP = 'GOVM800705MCLMLR07'
  const CLAVE = 'GMVLMR80070506M100'
  const NOMBRE = 'GOMEZ VELAZQUEZ MARGARITA'
  it('la encuentra y corrige lo que se confunde, con su último dígito', () => {
    expect(curpBien('HEGG560427MVZRRL04')).toBe(true)
    expect(leerDatos([], `CURP ${CURP}`)?.curp).toBe(CURP)
    expect(leerDatos([], 'CURPG0VM8OO7O5MCLMLRO7')?.curp).toBe(CURP)
    expect(curpBien('GOVM800705MCLMLR01')).toBe(false)
  })
  it('se cruza con la clave de elector y el nombre', () => {
    expect(noCuadra({ curp: CURP, clave: CLAVE, nombre: NOMBRE })).toEqual([])
    expect(noCuadra({ curp: CURP, clave: 'GMVLMR81070506H100', nombre: NOMBRE })).toHaveLength(2)
    // Una letra o el estado mal leídos.
    expect(noCuadra({ curp: CURP, clave: 'GOVLMR80070506M100', nombre: NOMBRE })).toHaveLength(1)
    expect(noCuadra({ curp: CURP, clave: 'GMVLMR80070537M100', nombre: NOMBRE })).toHaveLength(1)
    expect(noCuadra({ curp: CURP, clave: CLAVE, nombre: 'LOPEZ RUIZ CARMEN' })).toHaveLength(1)
    expect(noCuadra({ curp: '', clave: CLAVE, nombre: NOMBRE })).toEqual([])
  })
})

describe('si la vuelta y el frente no dicen lo mismo', () => {
  const frente = 'NOMBRE\nGOMEZ\nVELAZQUEZ\nMARGARITA\nDOMICILIO\nCURP GOVM800705MCLMLR07'
  const [uno, dos] = renglones('183657717', '4094011111110', '361231')
  it('toma el nombre que cuadra con la CURP', () => {
    expect(leerDatos([uno, dos, 'GOMEZK<KVELAZQUEZKKMARGARITA<<<'], frente)?.nombre).toBe(
      'GOMEZ VELAZQUEZ MARGARITA',
    )
  })
  it('lee la clave de elector aunque traiga espacios', () => {
    expect(leerDatos([], 'CLAVE DE ELECTOR GMVLMR 80070501 M100')?.clave).toBe('GMVLMR80070501M100')
  })
})

describe('nombre leído de una foto', () => {
  it('perdona una letra mal leída, no otro nombre', () => {
    expect(casiMismoNombre('COMEZ VELAZQUEZ MARGARLTA', 'Margarita Gómez Velázquez')).toBe(true)
    expect(casiMismoNombre('LOPEZ RUIZ CARMEN', 'Margarita Gómez Velázquez')).toBe(false)
    expect(casiMismoNombre('LUIS GOMEZ DIAZ', 'Laura Gómez Díaz')).toBe(false)
  })
})
