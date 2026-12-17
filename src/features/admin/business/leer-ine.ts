// Bloque B1 · RF-085 · Lee el texto de la identificación en la computadora de quien revisa: ni la
// imagen ni los datos se mandan a ningún servicio, y nada se guarda. El lector (PaddleOCR, unos 28 MB)
// se baja de la propia app la primera vez que se usa.
import { girar, hojas, lienzo } from './hojas'
import { curpBien, fallasDeClave, leerDatos, type DatosIne } from './datos-ine'
import { emparejar } from './rasgos-cara'
import { aparte } from './lectura/aparte'
import type { Renglon } from './lectura/letras'

const lector = aparte<{ imagen: ImageBitmap }, Renglon[]>(
  () => new Worker(new URL('./lectura/letras.worker.ts', import.meta.url), { type: 'module' }),
)

/** Suelta la memoria del lector al terminar. */
export const soltarLector = lector.apagar

/** Alto de la letra (en puntos) al releer de cerca, y si antes se le sube el contraste. */
const ACERCAMIENTOS: [number, boolean][] = [
  [48, false],
  [72, true],
  [36, false],
  [60, false],
  [48, true],
  [96, false],
  [30, true],
  [84, true],
]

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

async function leer(de: HTMLCanvasElement): Promise<Renglon[]> {
  const imagen = await createImageBitmap(de)
  return lector.pedir({ imagen }, [imagen])
}

const completa = (d: DatosIne) => curpBien(d.curp) && !fallasDeClave(d.clave, d.curp)

/**
 * La clave de elector y la CURP van en la letra más chica: si no se leyeron bien, se vuelven a leer de
 * cerca a varios tamaños y se elige la lectura en la que las dos cuadran. Nunca se completa una letra a
 * la fuerza: si ninguna cuadra, la pantalla lo avisa.
 */
async function deCerca(datos: DatosIne, hoja: HTMLCanvasElement, r: Renglon): Promise<DatosIne> {
  const { x, y, ancho, alto } = r.caja
  const [x0, y0] = [x - ancho / 2 - alto, y - alto * 1.2]
  const [w, h] = [ancho + alto * 3, alto * 5]
  const claves = [datos.clave]
  let mejor = datos
  for (const [letra, contraste] of ACERCAMIENTOS) {
    const escala = letra / alto
    const { c, ctx } = lienzo(w * escala, h * escala)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(hoja, x0, y0, w, h, 0, 0, c.width, c.height)
    if (contraste) {
      const imagen = ctx.getImageData(0, 0, c.width, c.height)
      emparejar(imagen.data, true)
      ctx.putImageData(imagen, 0, 0)
    }
    const visto = leerDatos([], (await leer(c)).map((z) => z.texto).join('\n'))
    if (visto?.clave) claves.push(visto.clave)
    const curp = !curpBien(mejor.curp) && curpBien(visto?.curp ?? '') ? visto!.curp : mejor.curp
    const fallas = (clave: string) => (curpBien(curp) ? fallasDeClave(clave, curp) : clave ? 0 : 1)
    const clave = claves.reduce((a, b) => (fallas(b) < fallas(a) ? b : a))
    mejor = { ...mejor, curp, clave }
    if (completa(mejor)) break
  }
  return mejor
}

export async function leerIne(archivo: Blob): Promise<DatosIne | null> {
  const paginas = await hojas(archivo, 2200)
  let mejor: DatosIne | null = null
  for (const grados of [0, 180, 90, 270]) {
    const textos: string[] = []
    let chica: { hoja: HTMLCanvasElement; r: Renglon } | undefined
    for (const pagina of paginas) {
      const hoja = girar(pagina, grados)
      const renglones = await leer(hoja)
      textos.push(...renglones.map((r) => r.texto))
      const r = renglones.find((x) => /CLAVE.*ELEC/i.test(x.texto))
      if (r) chica ??= { hoja, r }
    }
    let datos = leerDatos(textos, textos.join('\n'))
    if (datos && !completa(datos) && chica) datos = await deCerca(datos, chica.hoja, chica.r)
    if (puntos(datos) > puntos(mejor)) mejor = datos
    if (puntos(mejor) >= 5) break
  }
  return mejor
}
