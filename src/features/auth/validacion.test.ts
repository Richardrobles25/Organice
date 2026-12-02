import { describe, expect, it } from 'vitest'
import { contrasenaValida, correoValido, validarRegistro } from './validacion'

const bueno = {
  nombre: 'Ana Ramírez',
  correo: 'ana@ejemplo.test',
  contrasena: 'Fiesta-2027',
  confirmacion: 'Fiesta-2027',
  acepta: true,
}

describe('contraseña', () => {
  it('pide mínimo 8 caracteres con letras y números', () => {
    expect(contrasenaValida('fiesta2027')).toBe(true) // sin mayúscula ni símbolo: vale
    expect(contrasenaValida('FIESTA2027')).toBe(true)
    expect(contrasenaValida('Fiesta-2027')).toBe(true) // con símbolo también vale
    expect(contrasenaValida('fies27')).toBe(false) // corta
    expect(contrasenaValida('fiestaboda')).toBe(false) // sin número
    expect(contrasenaValida('20272027')).toBe(false) // sin letra
  })

  it('acepta letras con acento y ñ', () => {
    expect(contrasenaValida('ñandú2027')).toBe(true)
  })
})

describe('correo', () => {
  it('reconoce correos con formato válido', () => {
    expect(correoValido(' ana@gmail.com ')).toBe(true)
    expect(correoValido('ana@gmail')).toBe(false)
    expect(correoValido('ana gmail.com')).toBe(false)
  })
})

describe('registro', () => {
  it('sin errores cuando todo está bien', () => {
    expect(validarRegistro(bueno)).toEqual({})
  })

  it('marca cada campo con su mensaje', () => {
    const errores = validarRegistro({
      nombre: ' ',
      correo: 'no-es-correo',
      contrasena: 'corta',
      confirmacion: 'otra',
      acepta: false,
    })
    expect(errores).toEqual({
      nombre: 'Escribe tu nombre completo.',
      correo: 'Escribe un correo válido, como ana@gmail.com.',
      contrasena: 'Tu contraseña todavía no cumple todo lo de abajo.',
      confirmacion: 'Las contraseñas no coinciden.',
      acepta: 'Debes aceptar los Términos y el Aviso de privacidad',
    })
  })

  it('pide repetir la contraseña si quedó vacía', () => {
    expect(validarRegistro({ ...bueno, confirmacion: '' }).confirmacion).toBe(
      'Repite tu contraseña.',
    )
  })
})
