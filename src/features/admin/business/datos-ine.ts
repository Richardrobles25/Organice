// Bloque B1 · RF-085 · Saca los datos de una INE del texto que se leyó de la foto. Los modelos
// vigentes (E, F, G, H y los de junio de 2026, I y J) y el D traen en el reverso tres renglones para
// máquina con todo lo necesario; los A, B y C, que ya no son vigentes, solo letra normal. Formato
// según la guía del INE "ABC de la Credencial para Votar" (julio de 2026). Es una sugerencia: quien
// revisa lo compara con la foto y lo corrige.

export type DatosIne = {
  documento: 'ine' | 'ine_anterior' | 'pasaporte'
  nombre: string
  /** `AAAA-MM-DD`, o vacío si no se leyó. */
  vence: string
  cic: string
  identificador: string
  /** Los 13 dígitos del reverso (12 en el modelo A). */
  ocr: string
  clave: string
  emision: string
  curp: string
  /** Los dígitos de control cuadran: es muy probable que se haya leído bien. */
  seguro: boolean
}

const A_NUMERO: Record<string, string> = {
  O: '0',
  Q: '0',
  D: '0',
  U: '0',
  I: '1',
  L: '1',
  Z: '2',
  A: '4',
  S: '5',
  G: '6',
  T: '7',
  B: '8',
}
const A_LETRA: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '4': 'A',
  '5': 'S',
  '6': 'G',
  '8': 'B',
}
/** Donde solo puede haber números, una O es un 0. */
const numeros = (t: string) => [...t].map((c) => A_NUMERO[c] ?? c).join('')
const letras = (t: string) => [...t].map((c) => A_LETRA[c] ?? c).join('')

/** Dígito de control de los documentos de viaje (ICAO 9303): pesos 7, 3, 1. */
export function control(t: string): string {
  const suma = [...t].reduce((total, c, i) => {
    const valor = c === '<' ? 0 : /\d/.test(c) ? Number(c) : c.charCodeAt(0) - 55
    return total + valor * [7, 3, 1][i % 3]
  }, 0)
  return String(suma % 10)
}

/** `AAMMDD` a `AAAA-MM-DD`, o vacío si no es una fecha. */
function fecha(t: string): string {
  const [, a, m, d] = /^(\d\d)(\d\d)(\d\d)$/.exec(t) ?? []
  if (!a || +m < 1 || +m > 12 || +d < 1 || +d > 31) return ''
  return `20${a}-${m}-${d}`
}

/** "GOMEZ<VELAZQUEZ<<MARGARITA<<<" a "GOMEZ VELAZQUEZ MARGARITA". */
function nombreDe(renglon: string): string {
  // Al final, los "<" a veces se leen como C, K, L, S o E: se quitan si van pegados a otros "<".
  const limpio = renglon.replace(/<[<CKLSE]*$/, '').replace(/<<[CKLSE<]{2,}$/, '')
  // Una letra suelta al final es un "<" mal leído.
  return letras(limpio)
    .replace(/<+/g, ' ')
    .trim()
    .replace(/( [A-Z])+$/, '')
    .replace(/[CKL]{2,}$/, '')
}

const DIGITO = '[0-9OQDUILZASGTB]'

const DE_CURP = '0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'

/** ¿El último dígito de la CURP cuadra con los demás? Casi cualquier letra mal leída lo descuadra. */
export function curpBien(curp: string): boolean {
  if (!/^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z\d]\d$/.test(curp)) return false
  const suma = [...curp.slice(0, 17)].reduce((t, c, i) => t + DE_CURP.indexOf(c) * (18 - i), 0)
  return (10 - (suma % 10)) % 10 === Number(curp[17])
}

/** La CURP dentro de un texto: 4 letras, 6 números, sexo, 5 letras, una letra o número y un número. */
function buscarCurp(texto: string): string {
  const forma = new RegExp(
    `([A-Z0-9]{4})(${DIGITO}{6})([HMX])([A-Z0-9]{5})([A-Z0-9])(${DIGITO})`,
    'g',
  )
  let primera = ''
  for (const r of texto.split('\n')) {
    for (const m of r.replace(/[^A-Z0-9]/g, '').matchAll(forma)) {
      const [inicio, medio] = [letras(m[1]), letras(m[4])]
      if (/\d/.test(inicio + medio)) continue
      const armar = (h: string) => inicio + numeros(m[2]) + m[3] + medio + h + numeros(m[6])
      // El penúltimo es número para quien nació antes del 2000 y letra para los demás (el dígito de
      // control no distingue un 0 de una O). Quien se registra es mayor de edad.
      const del2000 = Number(numeros(m[2]).slice(0, 2)) < 30
      const [uno, otro] = del2000 ? [letras, numeros] : [numeros, letras]
      const opciones = [uno(m[5]), otro(m[5])].map(armar)
      const buena = opciones.find(curpBien)
      if (buena) return buena
      primera ||= opciones[0]
    }
  }
  return primera
}

const VACIO: DatosIne = {
  documento: 'ine',
  nombre: '',
  vence: '',
  cic: '',
  identificador: '',
  ocr: '',
  clave: '',
  emision: '',
  curp: '',
  seguro: false,
}

/** Los renglones para máquina, si están. */
function deRenglones(renglones: string[]): DatosIne | null {
  const limpios = renglones.map((r) => r.toUpperCase().replace(/[^A-Z0-9<]/g, ''))
  // Pasaporte: "P<MEXGOMEZ<VELAZQUEZ<<MARGARITA<<<" y debajo número, nacimiento y vencimiento.
  const p = limpios.findIndex((r) => /^P[<KCL]?MEX[A-Z<]{10,}$/.test(r))
  if (p >= 0) {
    const abajo = limpios.slice(p + 1, p + 3).join(' ')
    const m = new RegExp(`ME[XK](${DIGITO}{6})(${DIGITO})[MFX<](${DIGITO}{6})(${DIGITO})`).exec(
      abajo,
    )
    const vence = m ? numeros(m[3]) : ''
    return {
      ...VACIO,
      documento: 'pasaporte',
      nombre: nombreDe(limpios[p].replace(/^P[<KCL]?MEX/, '')),
      vence: fecha(vence),
      seguro: !!m && control(vence) === numeros(m[4]),
    }
  }

  const uno = new RegExp(
    `(?:MEX|[MN]EX|ME[XK])(${DIGITO}{9})(${DIGITO})[^0-9]{0,4}?(${DIGITO}{13})(?!\\d)`,
  )
  const i = limpios.findIndex((r) => uno.test(r))
  if (i < 0) return null
  const [, cicLeido, digito, trece] = uno.exec(limpios[i])!
  const [cic, ocr] = [numeros(cicLeido), numeros(trece)]
  const datos = { ...VACIO, cic, ocr, identificador: ocr.slice(4) }

  const dos = new RegExp(`^(${DIGITO}{6})(${DIGITO})[A-Z0-9<](${DIGITO}{6})(${DIGITO})[MN]?EX`)
  const j = limpios.findIndex((r, n) => n > i && dos.test(r))
  let venceBien = false
  if (j > 0) {
    const m = dos.exec(limpios[j])!
    const vence = numeros(m[3])
    datos.vence = fecha(vence)
    venceBien = control(vence) === numeros(m[4])
    datos.emision = /EX<+(\d\d)</.exec(limpios[j])?.[1] ?? ''
  }
  // El renglón del nombre es de puras letras; con muchos números es otro, o se leyó mal.
  const tres = limpios
    .slice((j > 0 ? j : i) + 1)
    .find((r) => /^[A-Z0-9]{2,}<+[A-Z0-9<]{3,}$/.test(r) && r.replace(/\D/g, '').length <= 2)
  if (tres) datos.nombre = nombreDe(tres)
  return { ...datos, seguro: control(cic) === numeros(digito) && venceBien }
}

/** El frente, o una credencial sin renglones para máquina: se busca por cómo se escribe cada dato. */
function deLetra(texto: string): Partial<DatosIne> {
  const t = texto.toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const datos: Partial<DatosIne> = {}
  // Clave de elector: 6 letras, 8 números, H o M y 3 números.
  const clave = new RegExp(`\\b([A-Z0-9]{6})(${DIGITO}{8})([HM])(${DIGITO}{3})\\b`)
  // Palabra por palabra y, por si la clave se leyó con espacios, el renglón junto sin su título.
  const juntos = t.split('\n').map((r) => r.replace(/^.*ELECTOR\b/, '').replace(/\s/g, ''))
  for (const palabra of [...t.split(/\s+/), ...juntos]) {
    const m = clave.exec(palabra)
    if (m && /[A-Z]{3}/.test(m[1])) {
      datos.clave = letras(m[1]) + numeros(m[2]) + m[3] + numeros(m[4])
      break
    }
  }
  datos.curp = buscarCurp(t)
  // "AÑO DE REGISTRO 2008 02": los dos últimos son el número de emisión.
  const emision = /REGISTR[^\d]{0,12}(?:19|20)\d\d\s*[-.]?\s*(\d\d)\b/.exec(t)
  if (emision) datos.emision = emision[1]
  const vigencia = /VIGENCIA[^\d]{0,12}((?:20)\d\d)(?:\s*[-.~=]+\s*(20\d\d))?/.exec(t)
  // A veces "VIGENCIA" y sus años quedan separados: "2019 - 2029" siempre son diez años.
  const rango = [...t.matchAll(/\b(20\d\d)\s*[-.~=]+\s*(20\d\d)\b/g)].find(
    (m) => +m[2] - +m[1] === 10,
  )
  const anio = rango?.[2] ?? vigencia?.[2] ?? vigencia?.[1]
  if (anio) datos.vence = `${anio}-12-31`
  // El folio del frente también trae 13 números, pero no es el OCR.
  const ocr = /(?:^|\D)(\d{12,13})(?:\D|$)/.exec(t.replace(/FOLIO\s*\d+/g, ' '))
  if (ocr) datos.ocr = ocr[1]
  // El nombre va debajo de NOMBRE, en hasta tres renglones, y termina en DOMICILIO.
  const bloque = /\bNOMBRE\b([\s\S]{3,160}?)\bDOMICILI/.exec(t)
  if (bloque) {
    const nombre = bloque[1]
      .split('\n')
      .map((r) => r.replace(/\b(FECHA|DE|NACIMIENTO|SEXO|EDAD|[HM])\b|[^A-Z ]/g, ' ').trim())
      .map((r) =>
        r
          .split(/\s+/)
          .filter((x) => x.length > 2)
          .join(' '),
      )
      .filter(Boolean)
      .slice(0, 3)
      .join(' ')
    if (nombre) datos.nombre = nombre
  }
  return datos
}

/**
 * El nombre viene dos veces: en la vuelta y en el frente. Vale el de la vuelta, salvo que sus
 * iniciales no sean las de la CURP y las del frente sí: entonces se leyó mal.
 */
function mejorNombre(vuelta: string, frente: string, curp: string): string {
  const bien = (nombre: string) => !!nombre && inicialesBien(curp, nombre)
  return curp && !bien(vuelta) && bien(frente) ? frente : vuelta || frente
}

/**
 * Los datos de la identificación, o `null` si no se leyó nada útil. `renglones` son los que se
 * leyeron para la zona de máquina; `texto`, todo lo demás.
 */
export function leerDatos(renglones: string[], texto: string): DatosIne | null {
  const maquina = deRenglones(renglones)
  const letra = deLetra(texto)
  if (maquina?.documento === 'pasaporte') return { ...maquina, curp: letra.curp ?? '' }
  if (maquina)
    return {
      ...maquina,
      clave: letra.clave ?? '',
      curp: letra.curp ?? '',
      nombre: mejorNombre(maquina.nombre, letra.nombre ?? '', letra.curp ?? ''),
      vence: maquina.vence || (letra.vence ?? ''),
    }
  if (!letra.clave && !letra.vence && !letra.nombre && !letra.curp) return null
  // Las del antiguo IFE sin renglones para máquina son A, B o C. Si no, falta o no se leyó la vuelta.
  const anterior = /FEDERAL\s+ELECTORAL|FEDERAL\s+DE\s+ELECTORES/.test(texto.toUpperCase())
  return { ...VACIO, ...letra, documento: anterior ? 'ine_anterior' : 'ine', seguro: false }
}

/** Letras 1, 3 y 4 de la CURP: iniciales de los apellidos y del nombre (X si no tiene segundo apellido). */
function inicialesBien(curp: string, nombre: string): boolean {
  const iniciales = nombre
    .toUpperCase()
    .replace(/Ñ/g, 'X')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/\s+/)
    .map((p) => p[0])
  return [curp[0], curp[2], curp[3]].every((l) => l === 'X' || iniciales.includes(l))
}

/**
 * Cuántas cosas no cuadran entre la clave de elector y la CURP (0 = todo cuadra). Las dos llevan la
 * inicial y la consonante que sigue de cada apellido y del nombre, la fecha de nacimiento y el sexo; la
 * clave, además, el estado: del 01 al 32, u 87 u 88 para quien nació fuera.
 */
export function fallasDeClave(clave: string, curp: string): number {
  if (clave.length !== 18) return 18
  const estado = Number(clave.slice(12, 14))
  const pares = [
    [0, 0],
    [1, 13],
    [2, 2],
    [3, 14],
    [5, 15],
    ...[0, 1, 2, 3, 4, 5].map((i) => [6 + i, 4 + i]),
    [14, 10],
  ]
  return (
    pares.filter(([i, j]) => clave[i] !== curp[j]).length +
    Number((estado < 1 || estado > 32) && estado !== 87 && estado !== 88)
  )
}

/**
 * Lo que no cuadra entre la CURP, la clave de elector y el nombre: los tres salen de los mismos datos
 * de la persona. Vacío si todo cuadra o falta con qué comparar.
 */
export function noCuadra({ curp, clave, nombre }: Pick<DatosIne, 'curp' | 'clave' | 'nombre'>) {
  const avisos: string[] = []
  if (curp.length !== 18) return avisos
  if (!curpBien(curp)) avisos.push('La CURP tiene alguna letra mal: corrígela con la foto.')
  if (clave.length === 18) {
    if (curp.slice(4, 10) !== clave.slice(6, 12))
      avisos.push('La fecha de nacimiento de la CURP no es la de la clave de elector.')
    if (curp[10] !== clave[14]) avisos.push('El sexo de la CURP no es el de la clave de elector.')
    // Solo si lo demás cuadra: aquí casi siempre es una letra mal leída.
    if (!avisos.length && fallasDeClave(clave, curp) > 0)
      avisos.push('La clave de elector no cuadra con la CURP: compárala con la foto.')
  }
  if (nombre && !inicialesBien(curp, nombre))
    avisos.push('Las iniciales de la CURP no son las del nombre.')
  return avisos
}
