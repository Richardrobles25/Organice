import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '@/features/auth'
import { Encabezado, Pestanas, ultimaBusqueda } from '@/features/search'
import { Alert, Button } from '@/shared/components'
import { favoritosCompartidos, type Favorito } from './api'
import s from './favoritos.module.css'
import { ListaFavoritos } from './Lista'

// RF-026 · La lista de favoritos que alguien compartió con un enlace. La ve quien tenga el enlace,
// con o sin cuenta; no puede cambiarla (sus corazones guardan en su propia lista).

type Estado = { clave: string; lista?: Favorito[] }

export function CompartidosPage() {
  const { client } = useAuth()
  const { codigo = '' } = useParams()
  const [ultima] = useState(ultimaBusqueda)
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState<Estado>()
  const clave = `${codigo}#${intento}`

  useEffect(() => {
    let activo = true
    favoritosCompartidos(client, codigo, ultima.fecha).then(
      (lista) => activo && setEstado({ clave, lista }),
      () => activo && setEstado({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, codigo, ultima.fecha, clave])

  const actual = estado?.clave === clave ? estado : undefined
  const nombre = actual?.lista?.[0]?.owner_name

  return (
    <div className={s.pagina}>
      <Encabezado celular={{ titulo: 'Lista compartida' }} />
      <main className={s.principal}>
        <header className={s.cabecera}>
          <div>
            <h1>{nombre ? `Favoritos de ${nombre}` : 'Favoritos compartidos'}</h1>
            <p>Una lista de salones y proveedores que te compartieron.</p>
          </div>
        </header>

        {!actual ? (
          <p className={s.mensaje} role="status">
            Cargando la lista…
          </p>
        ) : !actual.lista ? (
          <div className={s.mensaje}>
            <Alert type="error" title="No pudimos cargar la lista">
              Revisa tu internet y vuelve a intentarlo.
            </Alert>
            <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </Button>
          </div>
        ) : actual.lista.length === 0 ? (
          <div className={s.vacio}>
            <h2>Esta lista está vacía o el enlace ya no sirve</h2>
            <p>Pídele a quien te lo mandó que te comparta el enlace otra vez.</p>
            <Link className={s.oscuro} to="/">
              Explorar
            </Link>
          </div>
        ) : (
          <ListaFavoritos favoritos={actual.lista} fecha={ultima.fecha} />
        )}
      </main>
      <Pestanas />
    </div>
  )
}
