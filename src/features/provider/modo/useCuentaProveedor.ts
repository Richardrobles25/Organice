import { useCallback, useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '@/features/auth'
import type { MenuProveedor } from '@/shared/components'
import { hayServiciosAprobados } from '../catalogo/aprobados'
import { leerMiNegocio, type MiNegocio } from '../registro/api'
import {
  aprobadoVisto,
  estadoDe,
  guardarModoProveedor,
  leerModoProveedor,
  type EstadoNegocio,
} from './modo'

// El negocio de la cuenta se pide una vez y se comparte entre pantallas; al guardar el registro se
// olvida para volver a leerlo.
const recordado = new Map<string, MiNegocio | null>()
// El encabezado no se vuelve a crear entre pantallas: se entera aquí de lo último que se leyó.
const oyentes = new Set<(cuenta: string, negocio: MiNegocio | null) => void>()

export function olvidarMiNegocio() {
  recordado.clear()
}

type CuentaProveedor = {
  cargando: boolean
  negocio: MiNegocio | null
  estado: EstadoNegocio
  /** Modo proveedor activo (solo puede estarlo con el negocio aprobado). */
  modoProveedor: boolean
  /** Cambia de pantalla cuando termina `animacion` (el interruptor deslizándose). */
  cambiarModo: (activo: boolean, animacion?: Promise<void>) => void
  /**
   * Arriba del menú de cuenta (`AppHeader` · `account.proveedor`): el interruptor "Modo proveedor"
   * con el negocio aprobado. Las cuentas del equipo no usan este menú (pieza 1.11).
   */
  menu: MenuProveedor | undefined
  /** A dónde lleva "Hazte proveedor" del encabezado (`AppHeader` · `hazteProveedor`); sin él, no se ve. */
  hazte: string | undefined
}

/**
 * Estado del negocio de quien está dentro y su modo (organizador o proveedor). Con el negocio
 * aprobado, el menú lleva el interruptor "Modo proveedor"; mientras tanto, "Hazte proveedor" o
 * "Mi negocio" con el punto en que va su registro.
 */
export function useCuentaProveedor(): CuentaProveedor {
  const { client, session } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const cuenta = session?.user.id
  // `undefined` = todavía no se sabe (no se muestra nada del negocio para no parpadear).
  const [leido, setLeido] = useState<{ cuenta: string; negocio: MiNegocio | null }>()
  const negocio: MiNegocio | null | undefined = !cuenta
    ? undefined
    : recordado.has(cuenta)
      ? recordado.get(cuenta)
      : leido?.cuenta === cuenta
        ? leido.negocio
        : undefined
  const [, redibujar] = useState(0)
  const modo = cuenta ? leerModoProveedor(cuenta) : false

  useEffect(() => {
    const alLeer = (c: string, n: MiNegocio | null) => setLeido({ cuenta: c, negocio: n })
    oyentes.add(alLeer)
    return () => void oyentes.delete(alLeer)
  }, [])

  // Aprobado ya no cambia; mientras tanto se vuelve a leer en cada pantalla, por si ya lo aprobaron.
  useEffect(() => {
    if (!cuenta) return
    if (recordado.get(cuenta)?.status === 'aprobado') return
    let vigente = true
    leerMiNegocio(client)
      .then((mio) => {
        recordado.set(cuenta, mio)
        oyentes.forEach((avisar) => avisar(cuenta, mio))
      })
      .catch(() => vigente && setLeido({ cuenta, negocio: null }))
    return () => {
      vigente = false
    }
  }, [client, cuenta, pathname])

  const estado = estadoDe(negocio ?? null)
  const modoProveedor = estado === 'aprobado' && modo

  const cambiarModo = useCallback(
    (activo: boolean, animacion: Promise<void> = Promise.resolve()) => {
      if (!cuenta) return
      // Si le aprobaron servicios y no lo ha visto, directo a "Servicios" con su aviso. Se pregunta
      // mientras el interruptor se desliza, para no esperar después.
      const aprobados = activo ? hayServiciosAprobados(client) : Promise.resolve(false)
      void Promise.all([aprobados, animacion]).then(([hay]) => {
        guardarModoProveedor(cuenta, activo)
        redibujar((n) => n + 1)
        void navigate(!activo ? '/' : hay ? '/proveedor/servicios' : '/proveedor')
      })
    },
    [client, cuenta, navigate],
  )

  // Interruptor "Modo proveedor": siempre que el negocio esté aprobado. Muestra el entorno en que
  // estás: apagado en las pantallas de organizador (el marco del proveedor lo enciende en las suyas).
  // Recién aprobado, además, "Hazte proveedor" una última vez, hasta ver "¡Tu negocio fue aprobado!".
  const recienAprobado = !!cuenta && estado === 'aprobado' && !aprobadoVisto(cuenta)
  const menu: MenuProveedor | undefined =
    session && estado === 'aprobado' ? { activo: false, onCambiar: cambiarModo } : undefined

  // "Hazte proveedor" en el encabezado: sin sesión o sin negocio, a la página para proveedores; con
  // el registro empezado, siempre al punto en que va; aprobado, una última vez (bienvenida) y luego
  // ya no aparece.
  let hazte: string | undefined
  if (!session) hazte = '/proveedores'
  else if (negocio === undefined) hazte = undefined
  else if (estado === 'aprobado') hazte = recienAprobado ? '/proveedor/bienvenida' : undefined
  else if (estado === 'ninguno') hazte = '/proveedores'
  else if (estado === 'revision' || estado === 'correcciones')
    hazte = '/proveedor/registro/revision'
  else hazte = '/proveedor/registro'

  return {
    cargando: negocio === undefined,
    negocio: negocio ?? null,
    estado,
    modoProveedor,
    cambiarModo,
    menu,
    hazte,
  }
}
