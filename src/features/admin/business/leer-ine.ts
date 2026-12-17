// Bloque B1 · RF-085 · Lee el texto de la identificación en la computadora de quien revisa: ni la
// imagen ni los datos se mandan a ningún servicio, y nada se guarda. El lector (PaddleOCR, unos 28 MB)
// se baja de la propia app la primera vez que se usa.
import { girar, hojas } from './hojas'
import { leerDatos, type DatosIne } from './datos-ine'
import { aparte } from './lectura/aparte'
import type { Renglon } from './lectura/letras'

const lector = aparte<{ imagen: ImageBitmap }, Renglon[]>(
  () => new Worker(new URL('./lectura/letras.worker.ts', import.meta.url), { type: 'module' }),
)

/** Suelta la memoria del lector al terminar. */
export const soltarLector = lector.apagar

/** Qué tanto se leyó, para quedarse con el mejor giro. */
const puntos = (d: DatosIne | null) =>
  !d
    ? 0
    : (d.seguro ? 10 : 0) +
      (d.cic ? 4 : 0) +
      (d.clave ? 2 : 0) +
      (d.curp ? 2 : 0) +
      (d.vence ? 1 : 0) +
      (d.nombre ? 1 : 0)

export async function leerIne(archivo: Blob): Promise<DatosIne | null> {
  const paginas = await hojas(archivo, 2200)
  let mejor: DatosIne | null = null
  for (const grados of [0, 180, 90, 270]) {
    const renglones: string[] = []
    for (const pagina of paginas) {
      const imagen = await createImageBitmap(girar(pagina, grados))
      renglones.push(...(await lector.pedir({ imagen }, [imagen])).map((r) => r.texto))
    }
    const datos = leerDatos(renglones, renglones.join('\n'))
    if (puntos(datos) > puntos(mejor)) mejor = datos
    if (puntos(mejor) >= 5) break
  }
  return mejor
}
