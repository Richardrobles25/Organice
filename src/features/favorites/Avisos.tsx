import { useEffect } from 'react'
import { Link, useLocation } from 'react-router'
import { Icon } from '@/shared/components'
import { useFavoritos } from './almacen'
import s from './favoritos.module.css'

// RF-026 · Lo que sale al tocar un corazón: el aviso "Guardado en Favoritos" (con deshacer) o, sin
// sesión, la invitación a entrar. Figma: "Aviso · guardado" y "Ventana · inicia sesión para guardar".

const DURA_MS = 6000

export function AvisosFavoritos() {
  const { aviso, pideSesion, alternar, cerrarAviso, cerrarInvitacion } = useFavoritos()
  const lugar = useLocation()
  const desde = encodeURIComponent(lugar.pathname + lugar.search)

  useEffect(() => {
    if (!aviso) return
    const reloj = setTimeout(cerrarAviso, DURA_MS)
    return () => clearTimeout(reloj)
  }, [aviso, cerrarAviso])

  useEffect(() => {
    if (!pideSesion) return
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrarInvitacion()
    document.addEventListener('keydown', tecla)
    return () => document.removeEventListener('keydown', tecla)
  }, [pideSesion, cerrarInvitacion])

  return (
    <>
      {aviso && (
        <div className={s.aviso} role="status" key={`${aviso.tipo}-${aviso.negocio.id}`}>
          <span className={s.miniatura}>
            {aviso.negocio.photo && <img src={aviso.negocio.photo} alt="" />}
          </span>
          <p>
            <strong>
              {aviso.tipo === 'guardado' ? 'Guardado en Favoritos' : 'No se pudo guardar'}
            </strong>
            <span>
              {aviso.tipo === 'guardado'
                ? aviso.negocio.name
                : 'Revisa tu internet e intenta otra vez.'}
            </span>
          </p>
          {aviso.tipo === 'guardado' && (
            <>
              <Link to="/favoritos" onClick={cerrarAviso}>
                Ver favoritos
              </Link>
              <button type="button" onClick={() => alternar(aviso.negocio)}>
                Deshacer
              </button>
            </>
          )}
        </div>
      )}

      {pideSesion && (
        <div className={s.capa}>
          <div className={s.velo} onClick={cerrarInvitacion} aria-hidden="true" />
          <div
            className={s.ventana}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-invita"
          >
            <button
              type="button"
              className={s.cerrar}
              aria-label="Cerrar"
              onClick={cerrarInvitacion}
            >
              ×
            </button>
            <span className={s.circulo}>
              <Icon name="heart" size={22} />
            </span>
            <h2 id="titulo-invita">Inicia sesión para guardar tus favoritos</h2>
            <p>Guarda los salones que te gustaron y encuéntralos en cualquier dispositivo.</p>
            <a className={s.oscuro} href={`/iniciar-sesion?desde=${desde}`}>
              Iniciar sesión
            </a>
            <a className={s.claro} href="/registro">
              Crear cuenta
            </a>
            <button type="button" className={s.sinCuenta} onClick={cerrarInvitacion}>
              Continuar sin cuenta
            </button>
          </div>
        </div>
      )}
    </>
  )
}
