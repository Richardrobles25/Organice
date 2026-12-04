import { createElement, useState } from 'react'
import { faltaCodigo } from './api'
import { DialogoCodigo } from './DosPasos'

/**
 * Pieza 1.11 · Para los cambios delicados (equipo y comisiones) la base pide haber escrito el código
 * de dos pasos hace poco. `conCodigo` hace la acción y, si la base lo pide, muestra `dialogo` para
 * escribirlo y la repite una vez. Si la persona cancela, la promesa falla con "cancelado".
 */
export function useCodigoReciente() {
  const [pendiente, setPendiente] = useState<{ listo: () => void; cancelar: () => void }>()

  function pedirCodigo() {
    return new Promise<void>((listo, cancelar) =>
      setPendiente({ listo, cancelar: () => cancelar(new Error('cancelado')) }),
    )
  }

  async function conCodigo<T>(accion: () => Promise<T>): Promise<T> {
    try {
      return await accion()
    } catch (e) {
      if (!faltaCodigo(e)) throw e
      await pedirCodigo()
      return accion()
    }
  }

  const dialogo = pendiente
    ? createElement(DialogoCodigo, {
        alListo: () => {
          pendiente.listo()
          setPendiente(undefined)
        },
        alCancelar: () => {
          pendiente.cancelar()
          setPendiente(undefined)
        },
      })
    : null

  return { conCodigo, dialogo }
}
