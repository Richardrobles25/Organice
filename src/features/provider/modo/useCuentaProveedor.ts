import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { guardarModoAdmin } from '@/features/admin/business/modoAdmin'
import { soyAdmin } from '@/features/admin/business/api'
import { useAuth } from '@/features/auth'
import type { MenuProveedor } from '@/shared/components'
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
// Si la cuenta es de administración (para ofrecer su panel en el menú de cuenta).
const esAdmin = new Map<string, boolean>()

export function olvidarMiNegocio() {
  recordado.clear()
  esAdmin.clear()
}

type CuentaProveedor = {
  cargando: boolean
  negocio: MiNegocio | null
  estado: EstadoNegocio
  /** Modo proveedor activo (solo puede estarlo con el negocio aprobado). */
  modoProveedor: boolean
  cambiarModo: (activo: boolean) => void
  /**
   * Arriba del menú de cuenta (`AppHeader` · `account.proveedor`): el interruptor "Modo proveedor"
   * con el negocio aprobado y, en una cuenta de administración, su panel.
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
  const admin = !!cuenta && esAdmin.get(cuenta) === true
  const modo = cuenta ? leerModoProveedor(cuenta) : false

  useEffect(() => {
    if (!cuenta) return
    if (recordado.has(cuenta)) return
    let vigente = true
    leerMiNegocio(client)
      .then((mio) => {
        recordado.set(cuenta, mio)
        if (vigente) setLeido({ cuenta, negocio: mio })
      })
      .catch(() => vigente && setLeido({ cuenta, negocio: null }))
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  useEffect(() => {
    if (!cuenta || esAdmin.has(cuenta)) return
    let vigente = true
    soyAdmin(client).then((si) => {
      esAdmin.set(cuenta, si)
      if (vigente && si) redibujar((n) => n + 1)
    })
    return () => {
      vigente = false
    }
  }, [client, cuenta])

  const estado = estadoDe(negocio ?? null)
  const modoProveedor = estado === 'aprobado' && modo

  const cambiarModo = useCallback(
    (activo: boolean) => {
      if (!cuenta) return
      guardarModoProveedor(cuenta, activo)
      guardarModoAdmin(cuenta, false)
      redibujar((n) => n + 1)
      navigate(activo ? '/proveedor' : '/', { viewTransition: true })
    },
    [cuenta, navigate],
  )

  // Interruptor "Modo proveedor": siempre que el negocio esté aprobado. Muestra el entorno en que
  // estás: apagado en las pantallas de organizador (el marco del proveedor lo enciende en las suyas).
  // Recién aprobado, además, "Hazte proveedor" una última vez, hasta ver "¡Tu negocio fue aprobado!".
  // Una cuenta de administración tiene, además, su panel.
  const recienAprobado = !!cuenta && estado === 'aprobado' && !aprobadoVisto(cuenta)
  const otros = admin
    ? [
        {
          label: 'Administración',
          detalle: 'Solicitudes, permisos y negocios',
          onElegir: () => {
            if (cuenta) guardarModoAdmin(cuenta, true)
            navigate('/admin/solicitudes', { viewTransition: true })
          },
        },
      ]
    : undefined
  const menu: MenuProveedor | undefined =
    session && (estado === 'aprobado' || admin)
      ? {
          activo: false,
          onCambiar: estado === 'aprobado' ? cambiarModo : undefined,
          otros,
        }
      : undefined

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
