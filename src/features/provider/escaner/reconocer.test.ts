import { describe, expect, it } from 'vitest'
import { esDocumento } from './reconocer'

// Bloque B1 · RF-056 · Con lo que se leyó, ¿es el documento que se pidió? Datos inventados (muestra del INE).

const FRENTE = `MÉXICO INSTITUTO NACIONAL ELECTORAL
CREDENCIAL PARA VOTAR
NOMBRE GOMEZ VELAZQUEZ MARGARITA
DOMICILIO VIAD. TLALPAN 100
CLAVE DE ELECTOR GMVLMR80070501M100
CURP AÑO DE REGISTRO SECCIÓN VIGENCIA`
const VUELTA = `IDMEX1836577171<<4094011111110
8007058M2912316MEX<03<<12345<8
GOMEZ<<VELAZQUEZ<MARGARITA<<<<`
const PASAPORTE = `P<MEXGOMEZ<VELAZQUEZ<<MARGARITA<<<<<<<<<<<<<
G000000000MEX8007057F2801011<<<<<<<<<<<<<<04`

describe('reconocer el documento', () => {
  it('cada uno es el suyo y no otro', () => {
    const textos = {
      'ine-frente': FRENTE,
      'ine-vuelta': VUELTA,
      pasaporte: PASAPORTE,
    } as const
    const tipos = Object.keys(textos) as (keyof typeof textos)[]
    for (const pide of tipos)
      for (const hay of tipos) expect(esDocumento(pide, textos[hay])).toBe(pide === hay)
  })
  it('perdona una letra mal leída en las palabras largas', () => {
    expect(
      esDocumento('ine-frente', FRENTE.replace('INSTITUTO', 'INSTlTUTO').replace('DOMI', 'D0MI')),
    ).toBe(true)
  })
  it('en el modelo para el extranjero, con etiquetas juntas, basta la clave completa', () => {
    const texto = 'INSTITUTO NACIONAL ELECTORAL\nMOMERE / NAME\nCLAVE DEELECTOR GMVLMRB0070801M100'
    expect(esDocumento('ine-frente', texto)).toBe(true)
    expect(esDocumento('ine-frente', texto.replace('0801M100', ''))).toBe(false)
  })
  it('si solo se lee el título, los datos están borrosos: todavía no', () => {
    expect(esDocumento('ine-frente', 'INSTITUTO NACIONAL ELECTORAL CREDENCIAL PARA VOTAR')).toBe(
      false,
    )
  })
  it('una mesa, un teclado u otra tarjeta no cuentan', () => {
    for (const x of ['', 'Q W E R T Y ~ ; | ae oe', 'BANCO DEBITO 4242 VALIDA HASTA NOMBRE']) {
      expect(esDocumento('ine-frente', x)).toBe(false)
      expect(esDocumento('ine-vuelta', x)).toBe(false)
      expect(esDocumento('hoja', x)).toBe(false)
    }
  })
  it('una hoja es la que trae varias palabras que se leen', () => {
    expect(
      esDocumento(
        'hoja',
        'Licencia de funcionamiento\nAyuntamiento de Tepic, Dirección de Ingresos\nSalón de eventos',
      ),
    ).toBe(true)
  })
})
