// Achica las fotos en otro hilo, una a la vez: así la página sigue respondiendo mientras suben.
import { achicarFoto } from './achicar'

type Pedido = { id: number; archivo: File; tope: number }

const yo = self as unknown as {
  onmessage: (e: MessageEvent<Pedido>) => void
  postMessage: (respuesta: unknown) => void
}
let fila = Promise.resolve()

yo.onmessage = ({ data: { id, archivo, tope } }) => {
  fila = fila.then(async () => {
    try {
      yo.postMessage({ id, lista: await achicarFoto(archivo, tope) })
    } catch {
      yo.postMessage({ id })
    }
  })
}
