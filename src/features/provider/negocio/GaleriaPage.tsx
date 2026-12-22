import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Alert } from '@/shared/components'
import { fotoChica } from '@/shared/lib/archivos'
import { AvisoFijo } from '../catalogo/Avisos'
import { MarcoProveedor } from '../inicio/MarcoProveedor'
import type { MiNegocio } from '../registro/api'
import { leerGaleria, ponerImagen, type GrupoGaleria } from './api'
import { PestanasMiNegocio } from './PerfilNegocioPage'
import n from './Negocio.module.css'
import styles from '../catalogo/Catalogo.module.css'
import e from '../catalogo/EditarServicio.module.css'

// Bloque B1 · RF-060 · Galería (Figma · D04 · B4.2): las fotos de tus servicios, agrupadas por
// servicio. Se suben y ordenan desde cada servicio; aquí solo se ven y se elige la portada.

export function GaleriaPage() {
  return (
    <MarcoProveedor seccion="negocio">{(negocio) => <Galeria negocio={negocio} />}</MarcoProveedor>
  )
}

function Galeria({ negocio }: { negocio: MiNegocio }) {
  const { client } = useAuth()
  const [grupos, setGrupos] = useState<GrupoGaleria[]>()
  const [filtro, setFiltro] = useState('todos')
  const [aviso, setAviso] = useState<{ tipo: 'error' | 'success'; texto: string; clave: number }>()

  const avisar = (tipo: 'error' | 'success', texto: string) =>
    setAviso((a) => ({ tipo, texto, clave: (a?.clave ?? 0) + 1 }))

  useEffect(() => {
    let vigente = true
    leerGaleria(client, negocio.id).then(
      (g) => vigente && setGrupos(g),
      () => vigente && avisar('error', 'No pudimos cargar tu galería.'),
    )
    return () => {
      vigente = false
    }
  }, [client, negocio.id])

  async function portada(url: string) {
    try {
      await ponerImagen(client, negocio.id, 'portada', url)
      avisar('success', 'Listo: es la nueva portada de tu perfil.')
    } catch {
      avisar('error', 'No pudimos cambiar la portada.')
    }
  }

  const lista = grupos ?? []
  const total = lista.reduce((t, g) => t + g.fotos.length, 0)
  const sinFotos = lista.filter((g) => g.fotos.length === 0)
  const visibles = lista.filter(
    (g) => g.fotos.length > 0 && (filtro === 'todos' || g.servicio === filtro),
  )

  return (
    <div className={e.pagina}>
      <header className={styles.cabecera}>
        <div>
          <h1>Galería</h1>
          <p className={styles.atenuado}>
            Las fotos de cada uno de tus servicios, en un solo lugar. Para agregar o cambiar fotos,
            entra al servicio.
          </p>
        </div>
      </header>
      <PestanasMiNegocio />
      {aviso && (
        <AvisoFijo>
          <Alert
            key={aviso.clave}
            type={aviso.tipo}
            title={aviso.texto}
            duracion={aviso.tipo === 'success' ? 5000 : undefined}
            onCerrar={() => setAviso(undefined)}
          />
        </AvisoFijo>
      )}

      {grupos && lista.length === 0 && (
        <p className={styles.vacio}>
          Todavía no tienes servicios.{' '}
          <Link to="/proveedor/servicios/nuevo">Agrega el primero</Link> para subir sus fotos.
        </p>
      )}

      {lista.length > 0 && (
        <div className={styles.filtros} role="group" aria-label="Servicios">
          <button
            type="button"
            aria-pressed={filtro === 'todos'}
            onClick={() => setFiltro('todos')}
          >
            Todos <span>{total}</span>
          </button>
          {lista.map((g) => (
            <button
              key={g.servicio}
              type="button"
              aria-pressed={filtro === g.servicio}
              onClick={() => setFiltro(g.servicio)}
            >
              {g.nombre} <span>{g.fotos.length}</span>
            </button>
          ))}
        </div>
      )}

      {sinFotos.map((g) => (
        <div key={g.servicio} className={n.aviso}>
          <span>
            <strong>"{g.nombre}" todavía no tiene fotos</strong>
            Un servicio sin fotos casi no recibe reservas. Agrega al menos 3.
          </span>
          <Link to={`/proveedor/servicios/${g.servicio}`}>Agregar fotos</Link>
        </div>
      ))}

      {visibles.map((g) => (
        <section key={g.servicio} className={n.grupo}>
          <header>
            <h2>{g.nombre}</h2>
            <span>
              {g.fotos.length} {g.fotos.length === 1 ? 'foto' : 'fotos'}
            </span>
            <Link to={`/proveedor/servicios/${g.servicio}`}>Editar fotos</Link>
          </header>
          <ul className={n.fotos}>
            {g.fotos.map((f) => (
              <li key={f.id}>
                <img src={fotoChica(f.url)} alt="" loading="lazy" />
                <button type="button" onClick={() => void portada(f.url)}>
                  Usar como portada
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
