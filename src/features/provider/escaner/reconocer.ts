// Bloque B1 · RF-056 y RF-062 · Antes de tomar la foto sola, se lee el cuadro: solo cuenta si se
// reconoce el documento que se pidió. Si está borroso no se alcanza a leer, así que tampoco se toma.
// No guarda ni manda lo que leyó, y no dice si el documento es auténtico.

export type Busca = 'ine-frente' | 'ine-vuelta' | 'pasaporte' | 'hoja'

/** ¿Son la misma palabra, perdonando una letra mal leída en las largas? */
function parecida(a: string, b: string): boolean {
  if (a === b) return true
  if (b.length < 6 || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  return Math.max(a.length, b.length) - i - j <= 1
}

const palabras = (texto: string) =>
  texto
    .toUpperCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Z0-9]+/)
    .filter(Boolean)

/** Letra grande de arriba. */
const TITULO = ['INSTITUTO', 'ELECTORAL', 'CREDENCIAL', 'VOTAR']
/** Letra chica de los datos: si se lee, la foto está nítida. */
const DATOS = [
  'NOMBRE',
  'DOMICILIO',
  'CLAVE',
  'ELECTOR',
  'CURP',
  'REGISTRO',
  'NACIMIENTO',
  'SECCION',
  'VIGENCIA',
]

const cuantas = (leidas: string[], buscadas: string[]) =>
  buscadas.filter((b) => leidas.some((l) => parecida(l, b))).length

/** ¿Lo que se leyó es el documento que se pidió, y se lee bien? */
export function esDocumento(busca: Busca, texto: string): boolean {
  if (busca === 'ine-frente') {
    const leidas = palabras(texto)
    const datos = cuantas(leidas, DATOS)
    // La clave de elector y la CURP (18 letras y números) son de lo más chico: si una se lee completa,
    // basta con un dato más.
    const clave = leidas.some((p) => /^[A-Z]{4}[A-Z0-9]{13,15}$/.test(p) && /\d{4}/.test(p))
    return cuantas(leidas, TITULO) >= 2 && (datos >= 3 || (clave && datos >= 1))
  }
  if (busca === 'hoja') {
    // Cualquier hoja con texto: varias palabras de verdad, no manchas.
    const largas = palabras(texto).filter((p) => /^[A-Z]{4,}$/.test(p) && /[AEIOU]/.test(p))
    return new Set(largas).size >= 6
  }
  // La vuelta de la INE y el pasaporte traen abajo renglones para máquina, llenos de "<".
  const renglones = texto
    .toUpperCase()
    .split('\n')
    .map((r) => r.replace(/\s/g, ''))
    .filter((r) => r.length >= 24)
  const conMarca = renglones.filter((r) => r.includes('<')).length
  return busca === 'ine-vuelta'
    ? conMarca >= 2 && renglones.some((r) => /[I1LT][DO0]MEX[0-9OIB]{6}/.test(r))
    : conMarca >= 2 && renglones.some((r) => /^P[A-Z<][A-Z]{3}/.test(r))
}

/** Parte de la foto que se lee: con menos imagen, el teléfono contesta más rápido. */
const ZONA: Record<Busca, { desde: number; hasta: number; ancho: number }> = {
  'ine-frente': { desde: 0, hasta: 1, ancho: 1100 },
  'ine-vuelta': { desde: 0.62, hasta: 1, ancho: 1000 },
  pasaporte: { desde: 0.7, hasta: 1, ancho: 1200 },
  hoja: { desde: 0, hasta: 0.5, ancho: 1100 },
}

/** Se carga aparte: si no está o no baja, la cámara abre igual y la foto se toma a mano. */
const lector = () => import('./lector')

export const prepararLector = async () => void (await (await lector()).cargarLector())
export const soltarLector = async () => (await lector()).soltarLector()

export async function reconocer(busca: Busca, foto: HTMLCanvasElement): Promise<boolean> {
  const { desde, hasta, ancho } = ZONA[busca]
  const c = document.createElement('canvas')
  c.width = ancho
  c.height = Math.round((ancho * foto.height * (hasta - desde)) / foto.width)
  const ctx = c.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(
    foto,
    0,
    foto.height * desde,
    foto.width,
    foto.height * (hasta - desde),
    0,
    0,
    c.width,
    c.height,
  )
  const { cargarLector, leer, PARA_MAQUINA } = await lector()
  const maquina = busca === 'ine-vuelta' || busca === 'pasaporte'
  const { texto } = await leer(
    await cargarLector(),
    c,
    maquina ? '6' : '11',
    maquina ? PARA_MAQUINA : '',
  )
  return esDocumento(busca, texto)
}
