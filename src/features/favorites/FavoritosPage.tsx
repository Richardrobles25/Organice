import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth'
import { Encabezado, Pestanas, ultimaBusqueda } from '@/features/search'
import { Alert, Button, Icon } from '@/shared/components'
import { useFavoritos } from './almacen'
import { codigoParaCompartir, misFavoritos, type Favorito } from './api'
import s from './favoritos.module.css'
import { ListaFavoritos } from './Lista'

// RF-026 · "Mis favoritos": los negocios guardados, y el botón para compartir la lista.
// Figma: "Favoritos" y "Favoritos · celular".

type Estado = { clave: string; lista?: Favorito[] }

export function FavoritosPage() {
  const { client, session, loading } = useAuth()
  const { ids, listo } = useFavoritos()
  const [ultima] = useState(ultimaBusqueda)
  const [intento, setIntento] = useState(0)
  const [estado, setEstado] = useState<Estado>()
  const [compartir, setCompartir] = useState<'copiado' | 'error' | string>()
  const usuario = session?.user.id
  // Se vuelve a pedir la lista si se guarda algo que todavía no está en ella (p. ej. "Deshacer").
  const faltan = estado?.lista
    ? [...ids].filter((id) => !estado.lista?.some((f) => f.provider_id === id)).length
    : 0
  const clave = `${usuario}#${intento}#${faltan > 0}`

  useEffect(() => {
    if (!usuario) return
    let activo = true
    misFavoritos(client, ultima.fecha).then(
      (lista) => activo && setEstado({ clave, lista }),
      () => activo && setEstado({ clave }),
    )
    return () => {
      activo = false
    }
  }, [client, usuario, ultima.fecha, clave])

  const compartirLista = async () => {
    try {
      const enlace = `${location.origin}/favoritos/compartidos/${await codigoParaCompartir(client)}`
      if (navigator.share) {
        await navigator.share({ title: 'Mis favoritos en Organice', url: enlace })
        return
      }
      await navigator.clipboard.writeText(enlace)
      setCompartir('copiado')
    } catch (e) {
      // Cerrar la hoja de compartir del teléfono no es un error.
      if ((e as Error | undefined)?.name !== 'AbortError') setCompartir('error')
    }
  }

  // Lo que se quita desaparece al instante; la base ya se actualizó aparte.
  const lista = estado?.lista?.filter((f) => !listo || ids.has(f.provider_id))

  return (
    <div className={s.pagina}>
      <Encabezado celular={{ titulo: 'Favoritos', pestana: true }} />
      <main className={s.principal}>
        <header className={s.cabecera}>
          <div>
            <h1>Favoritos</h1>
            <p>Guarda salones y proveedores para revisarlos cuando quieras.</p>
          </div>
          {!!lista?.length && (
            <Button variant="secondary" onClick={() => void compartirLista()}>
              Compartir lista
            </Button>
          )}
        </header>

        {compartir === 'copiado' && (
          <Alert type="success" title="Enlace copiado">
            Pégalo en un mensaje para tu familia. Quien lo abra verá tu lista, sin poder cambiarla.
          </Alert>
        )}
        {compartir === 'error' && (
          <Alert type="error" title="No pudimos crear el enlace">
            Revisa tu internet y vuelve a intentarlo.
          </Alert>
        )}

        {loading ? (
          <p className={s.mensaje} role="status">
            Cargando…
          </p>
        ) : !usuario ? (
          <div className={s.vacio}>
            <span className={s.circulo}>
              <Icon name="heart" size={22} />
            </span>
            <h2>Inicia sesión para ver tus favoritos</h2>
            <p>Guarda los salones que te gustaron y encuéntralos en cualquier dispositivo.</p>
            <a className={s.oscuro} href="/iniciar-sesion?desde=%2Ffavoritos">
              Iniciar sesión
            </a>
            <a className={s.claro} href="/registro">
              Crear cuenta
            </a>
          </div>
        ) : !estado ? (
          <p className={s.mensaje} role="status">
            Cargando tus favoritos…
          </p>
        ) : !lista ? (
          <div className={s.mensaje}>
            <Alert type="error" title="No pudimos cargar tus favoritos">
              Revisa tu internet y vuelve a intentarlo.
            </Alert>
            <Button variant="secondary" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </Button>
          </div>
        ) : lista.length === 0 ? (
          <div className={s.vacio}>
            <span className={s.circulo}>
              <Icon name="heart" size={22} />
            </span>
            <h2>Todavía no guardas nada</h2>
            <p>Toca el corazón de un salón o proveedor y aparecerá aquí.</p>
            <Link className={s.oscuro} to="/">
              Explorar
            </Link>
          </div>
        ) : (
          <ListaFavoritos favoritos={lista} fecha={ultima.fecha} />
        )}
      </main>
      <Pestanas activa="/favoritos" />
    </div>
  )
}
