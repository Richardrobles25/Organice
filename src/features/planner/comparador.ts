// RF-025 · Comparador: qué filas se enseñan, quién gana cada una y la lista elegida.
// Solo entran filas con datos reales: si nadie tiene el dato, la fila no sale.
import type { Servicio } from '@/features/catalog/api'
import { formatMoney } from '@/shared/lib/formato'
import type { Opcion } from './api'
import type { Elegido } from './armador'

/** Figma: el negocio que se está viendo y hasta 3 más. */
export const MAXIMO = 4

export type Turno = {
  id: string
  nombre: string
  libre: boolean
  sinAbrir?: boolean
  total: number | null
}

export type Columna = {
  id: string
  slug: string
  nombre: string
  foto: string | null
  colonia: string | null
  rating: number | null
  politica: string | null
  servicio: Servicio
  /** Lo que cuesta en la fecha, con los invitados pedidos; `null` sin fecha o sin precio. */
  total: number | null
  anticipo: number | null
  /** Turnos de la fecha; `null` si no hay fecha o no se pudieron leer. */
  turnos: Turno[] | null
  /** Comparando para una fiesta: lo que se agregaría y lo que ya está en ella. */
  opcion?: Opcion
  puesto?: Elegido
}

export type Celda = {
  texto: string
  tipo?: 'si' | 'no' | 'extra' | 'libre' | 'parcial' | 'ocupado' | 'nada' | 'estrella'
  mejor?: boolean
}
export type Fila = { nombre: string; celdas: Celda[]; fuerte?: boolean }
export type Grupo = { nombre: string; filas: Fila[] }

const UNIDAD = { fijo: 'evento', persona: 'persona', hora: 'hora', dia: 'día' } as const
const NADA: Celda = { texto: 'Sin dato', tipo: 'nada' }
const dinero = (n: number) => formatMoney(n, { cents: false })
const clave = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()

/** Marca al mejor (o a los empatados). Si todos empatan no hay mejor. */
function conMejor(celdas: Celda[], valores: (number | null)[], gana: 'menor' | 'mayor'): Celda[] {
  const hay = valores.filter((v): v is number => v !== null)
  if (hay.length < 2 || new Set(hay).size < 2) return celdas
  const tope = gana === 'menor' ? Math.min(...hay) : Math.max(...hay)
  return celdas.map((c, i) => (valores[i] === tope ? { ...c, mejor: true } : c))
}

function estado(c: Columna): Celda {
  if (c.puesto?.booking_id) return { texto: 'Ya lo apartaste', tipo: 'libre' }
  if (!c.turnos) return NADA
  const libres = c.turnos.filter((t) => t.libre).map((t) => t.nombre.toLowerCase())
  if (!libres.length && c.turnos.some((t) => t.sinAbrir))
    return { texto: 'Todavía no abre esa fecha', tipo: 'ocupado' }
  if (!libres.length) return { texto: 'No está libre', tipo: 'ocupado' }
  return {
    texto: `Libre: ${libres.length > 1 ? `${libres.slice(0, -1).join(', ')} y ${libres.at(-1)}` : libres[0]}`,
    tipo: libres.length === c.turnos.length ? 'libre' : 'parcial',
  }
}

const alcanza = (c: Columna, invitados: number | null) =>
  !invitados || !c.servicio.capacityMax || c.servicio.capacityMax >= invitados

/** ¿Se puede apartar o agregar desde aquí? */
export const turnosPorApartar = (c: Columna, invitados: number | null) =>
  alcanza(c, invitados) ? (c.turnos ?? []).filter((t) => t.libre && t.total !== null) : []

export function grupos(
  columnas: Columna[],
  { conFecha, invitados }: { conFecha: boolean; invitados: number | null },
): Grupo[] {
  const fila = (nombre: string, ver: (c: Columna) => Celda | null, fuerte = false): Fila => ({
    nombre,
    celdas: columnas.map((c) => ver(c) ?? NADA),
    fuerte,
  })
  const mejor = (f: Fila, valor: (c: Columna) => number | null, gana: 'menor' | 'mayor'): Fila => ({
    ...f,
    celdas: conMejor(f.celdas, columnas.map(valor), gana),
  })

  // Sin fecha se enseña el precio de lista; solo se compara entre precios de la misma unidad.
  const unidades = new Set(columnas.map((c) => c.servicio.precio?.unit))
  const precio = conFecha
    ? mejor(
        fila('Precio', (c) => (c.total === null ? null : { texto: dinero(c.total) }), true),
        (c) => c.total,
        'menor',
      )
    : mejor(
        fila(
          'Precio desde',
          ({ servicio: { precio: p } }) =>
            p && { texto: `${dinero(p.amount)} / ${UNIDAD[p.unit]}` },
          true,
        ),
        (c) => (unidades.size === 1 ? (c.servicio.precio?.amount ?? null) : null),
        'menor',
      )

  const incluidos = new Map<string, string>()
  for (const { servicio } of columnas)
    for (const x of [...servicio.incluye, ...servicio.extras.map((a) => a.nombre)])
      if (!incluidos.has(clave(x))) incluidos.set(clave(x), x.trim())

  const todos: Grupo[] = [
    {
      nombre: 'Precio',
      filas: [
        precio,
        conFecha
          ? mejor(
              fila('Lo que pagas al apartar', (c) =>
                c.anticipo === null ? null : { texto: dinero(c.anticipo) },
              ),
              (c) => c.anticipo,
              'menor',
            )
          : fila('Anticipo para apartar', (c) => ({ texto: `${c.servicio.anticipoPct}%` })),
        fila('Para apartar', (c) => ({
          texto: !c.servicio.pideAnticipo
            ? 'Sin pagar, por 24 horas'
            : c.anticipo !== null && c.anticipo === c.total
              ? 'Pagas el total'
              : 'Pagas el anticipo',
        })),
      ],
    },
    {
      nombre: columnas.some((c) => c.servicio.capacityMax)
        ? 'Capacidad y espacio'
        : 'Detalles del servicio',
      filas: [
        mejor(
          fila(
            'Invitados',
            (c) =>
              c.servicio.capacityMax
                ? {
                    texto: `Hasta ${c.servicio.capacityMax}${alcanza(c, invitados) ? '' : ` · no caben ${invitados}`}`,
                  }
                : null,
            true,
          ),
          (c) => c.servicio.capacityMax,
          'mayor',
        ),
        fila('Duración', ({ servicio: { durationMin: d } }) =>
          d ? { texto: `${Math.round((d / 60) * 10) / 10} horas` } : null,
        ),
        fila('Zona', (c) => (c.colonia ? { texto: c.colonia } : null)),
      ],
    },
    {
      nombre: 'Qué incluye',
      filas: [...incluidos].map(([k, nombre]) =>
        fila(nombre, ({ servicio }) => {
          if (servicio.incluye.some((x) => clave(x) === k)) return { texto: 'Incluido', tipo: 'si' }
          const extra = servicio.extras.find((a) => clave(a.nombre) === k)
          return extra
            ? { texto: `Extra: ${dinero(extra.precio)}`, tipo: 'extra' }
            : { texto: 'No incluido', tipo: 'no' }
        }),
      ),
    },
    {
      nombre: 'Políticas',
      filas: [
        fila('Cancelación', (c) => (c.politica ? { texto: c.politica } : null)),
        // Regla de negocio: igual para todos.
        fila('Devolución completa', () => ({ texto: 'Los primeros 7 días y antes del evento' })),
      ],
    },
    {
      nombre: 'Opiniones',
      filas: [
        mejor(
          fila(
            'Calificación',
            (c) =>
              c.rating === null
                ? { texto: 'Sin reseñas', tipo: 'nada' }
                : { texto: c.rating.toFixed(1), tipo: 'estrella' },
            true,
          ),
          (c) => c.rating,
          'mayor',
        ),
      ],
    },
    { nombre: 'Disponibilidad', filas: conFecha ? [fila('Estado', estado)] : [] },
  ]
  return limpiar(todos, (f) => f.celdas.some((c) => c.tipo !== 'nada'))
}

/** RF-025 · "Mostrar solo diferencias". */
export const soloDiferencias = (lista: Grupo[]) =>
  limpiar(lista, (f) => new Set(f.celdas.map((c) => c.texto)).size > 1)

const limpiar = (lista: Grupo[], deja: (f: Fila) => boolean) =>
  lista.map((g) => ({ ...g, filas: g.filas.filter(deja) })).filter((g) => g.filas.length)

// ------------------------------------------------------------ La lista elegida
const guardada = (categoria: string) => `organice:comparar:${categoria}`

export const limpiarLista = (lista: string[]) =>
  [...new Set(lista.map((x) => x.trim()).filter(Boolean))].slice(0, MAXIMO)

/** Lo que se va juntando para comparar, por categoría, mientras siga abierta la pestaña. */
export function leerLista(categoria: string): string[] {
  try {
    return limpiarLista((sessionStorage.getItem(guardada(categoria)) ?? '').split(','))
  } catch {
    return []
  }
}

export function guardarLista(categoria: string, lista: string[]) {
  try {
    sessionStorage.setItem(guardada(categoria), limpiarLista(lista).join(','))
  } catch {
    // Sin almacenamiento: la lista sigue en la dirección.
  }
}

export type Contexto = {
  categoria: string
  fecha?: string
  invitados?: number | null
  evento?: string | null
  enEvento?: boolean
}

export function aComparar(c: Contexto, lista?: string[]) {
  const p = new URLSearchParams({ categoria: c.categoria })
  if (c.evento) {
    p.set('evento', c.evento)
    if (c.enEvento) p.set('desde', 'evento')
  } else {
    if (c.fecha) p.set('fecha', c.fecha)
    if (c.invitados) p.set('invitados', String(c.invitados))
  }
  if (lista) p.set('n', lista.join(','))
  return `/comparar?${p}`
}
