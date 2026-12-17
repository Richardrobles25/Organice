import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Button } from '@/shared/components'
import { formatDate } from '@/shared/lib/formato'
import { POR_PAGINA } from '../business/agrupar'
import { NegocioEnCola, PaginasDeCola } from '../business/Cola'
import { normalizar } from '../business/comprobar'
import { MarcoAdmin } from '../business/MarcoAdmin'
import { usePaginas } from '../team/paginas'
import a from '../business/Admin.module.css'
import p from '../business/Permisos.module.css'
import {
  agruparFotos,
  contarFotos as contar,
  leerFotosPorRevisar,
  revisarFotos,
  type AvisoFotos as Aviso,
  type DecisionFotos as Decision,
  type FotoPorRevisar,
  type LugarFotos as Lugar,
} from './api'
import { RevisarFotos } from './RevisarFotos'

// RF-094 · Fotos que suben los proveedores, por negocio y servicio (mismas tres columnas que
// Permisos). Todas empiezan marcadas: se aprueban juntas, o se dejan marcadas solo las que no
// pasan y se rechazan con un motivo. El cliente ve una foto hasta que se aprueba. Aquí van las de
// servicios ya publicados y las del negocio; las de un servicio nuevo salen en Permisos.

export function FotosPage() {
  const [version, setVersion] = useState(0)
  return (
    <MarcoAdmin seccion="fotos" version={version} ancho="completo">
      <Fotos alCambiar={() => setVersion((v) => v + 1)} />
    </MarcoAdmin>
  )
}

function Fotos({ alCambiar }: { alCambiar: () => void }) {
  const { client } = useAuth()
  const [params] = useSearchParams()
  const [lista, setLista] = useState<FotoPorRevisar[]>()
  const [falla, setFalla] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const [abiertos, setAbiertos] = useState<Record<string, boolean>>({})
  const [elegido, setElegido] = useState<string | undefined>(
    // La Bandeja y la ficha del negocio abren directo las de un servicio.
    params.get('ver') ?? undefined,
  )
  const [aviso, setAviso] = useState<Aviso>()

  const cargar = useCallback(
    () =>
      leerFotosPorRevisar(client).then(
        (l) => {
          // Las de un servicio nuevo se revisan junto con sus permisos (PermisosPage).
          setLista(l.filter((f) => !f.primera))
          setFalla(false)
        },
        () => setFalla(true),
      ),
    [client],
  )
  useEffect(() => {
    void cargar()
  }, [cargar])

  const negocios = useMemo(() => {
    const q = normalizar(busqueda.trim())
    return agruparFotos(
      (lista ?? []).filter(
        (f) => !q || normalizar(`${f.nombre_negocio} ${f.nombre_servicio ?? ''}`).includes(q),
      ),
    )
  }, [lista, busqueda])
  const orden = negocios.flatMap((n) => n.lugares.map((lugar) => ({ lugar, negocio: n })))
  const actual = orden.find((x) => x.lugar.clave === elegido)
  const paginas = usePaginas(negocios, POR_PAGINA, actual ? negocios.indexOf(actual.negocio) : -1)

  function elegir(x: (typeof orden)[number]) {
    setElegido(x.lugar.clave)
    setAbiertos((v) => ({ ...v, [x.negocio.negocio]: true }))
  }

  async function decidir(lugar: Lugar, ids: string[], decision: Decision, nota: string) {
    setAviso(undefined)
    try {
      await revisarFotos(client, ids, decision, nota)
    } catch (err) {
      setAviso({ tipo: 'error', texto: (err as Error).message })
      return false
    }
    // Si ya no quedan de este servicio, sigue el que va después.
    if (ids.length === lugar.fotos.length) {
      const i = orden.findIndex((x) => x.lugar.clave === lugar.clave)
      const otro = orden[i + 1] ?? orden[0]
      if (otro && otro.lugar.clave !== lugar.clave) elegir(otro)
      else setElegido(undefined)
    }
    setLista((l) => l?.filter((f) => !ids.includes(f.id)))
    setAviso({
      tipo: 'bien',
      texto: `${decision === 'aprobado' ? 'Aprobaste' : 'Rechazaste'} ${contar(ids.length)} de ${lugar.nombre}.`,
    })
    alCambiar()
    return true
  }

  if (falla)
    return (
      <div className={p.mensaje} role="alert">
        <p>No pudimos cargar las fotos.</p>
        <Button variant="secondary" onClick={() => void cargar()}>
          Intentar de nuevo
        </Button>
      </div>
    )
  if (!lista) return <div className={a.cargando} aria-busy="true" />
  if (lista.length === 0)
    return (
      <div className={p.mensaje}>
        {aviso && <p role="status">{aviso.texto}</p>}
        <p>No hay fotos por revisar.</p>
        <p>Las de un servicio nuevo se revisan en Permisos, junto con sus documentos.</p>
      </div>
    )

  return (
    <div className={p.columnas} data-viendo={!!actual || undefined}>
      <div className={p.cola}>
        <header>
          <h1>Fotos · {lista.length}</h1>
          <p>Por revisar, la más antigua primero</p>
          <input
            type="search"
            aria-label="Buscar fotos"
            placeholder="Buscar negocio o servicio"
            value={busqueda}
            onChange={(ev) => {
              setBusqueda(ev.target.value)
              paginas.irA(0)
            }}
          />
        </header>
        <PaginasDeCola paginas={paginas} />
        <div className={p.negocios}>
          {negocios.length === 0 && (
            <p className={p.sinResultados}>No encontramos fotos con esa búsqueda.</p>
          )}
          {paginas.visibles.map((n) => {
            const abierto = abiertos[n.negocio] ?? n === actual?.negocio
            return (
              <NegocioEnCola
                key={n.negocio}
                nombre={n.nombre}
                detalle={`${contar(n.total)} · desde el ${formatDate(n.desde)}`}
                abierto={abierto}
                alAlternar={() => setAbiertos((v) => ({ ...v, [n.negocio]: !abierto }))}
              >
                <div className={p.servicio}>
                  <ul>
                    {n.lugares.map((lugar) => (
                      <li key={lugar.clave}>
                        <button
                          type="button"
                          aria-current={lugar.clave === elegido || undefined}
                          onClick={() => {
                            setAviso(undefined)
                            setElegido(lugar.clave)
                          }}
                        >
                          {lugar.nombre}
                          <small>{contar(lugar.fotos.length)}</small>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </NegocioEnCola>
            )
          })}
        </div>
      </div>
      {actual ? (
        <RevisarFotos
          key={actual.lugar.clave}
          negocio={actual.negocio}
          lugar={actual.lugar}
          aviso={aviso}
          alDecidir={(ids, decision, nota) => decidir(actual.lugar, ids, decision, nota)}
          alVolver={() => setElegido(undefined)}
        />
      ) : (
        <div className={`${p.mensaje} ${p.enBlanco}`}>
          {aviso && <p role="status">{aviso.texto}</p>}
          <p>Elige un servicio de la lista para ver sus fotos.</p>
        </div>
      )}
    </div>
  )
}
