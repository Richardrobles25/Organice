import '@testing-library/jest-dom/vitest'
import { cleanup, configure, getConfig } from '@testing-library/react'
import { afterEach } from 'vitest'

// React deja para "un instante después" los efectos (pedir datos, poner el foco). En una máquina
// lenta, como la de GitHub, la prueba se adelantaba y fallaba a veces. Por eso, tras cada espera
// (`findBy`, `waitFor`) o acción de `userEvent`, se deja que React termine lo pendiente.
// Se guarda el original porque algunas pruebas usan un reloj falso.
const { setImmediate: turno } = globalThis as unknown as {
  setImmediate: (listo: () => void) => void
}
const { asyncWrapper } = getConfig()
configure({
  asyncWrapper: (accion) =>
    asyncWrapper(async () => {
      const resultado = await accion()
      for (let i = 0; i < 3; i++) await new Promise<void>((listo) => turno(listo))
      return resultado
    }),
})

afterEach(() => {
  cleanup()
  // Las pruebas que no abren pantallas no tienen navegador.
  globalThis.sessionStorage?.clear()
})
