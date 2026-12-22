import { useCallback, useEffect, useRef } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recordarSesion } from './sesion-temporal'

// RF-004 · Quien se registra en la computadora y abre el enlace del correo en el teléfono entra solo
// también en la computadora.
//
// La sesión que abre el enlace es del equipo donde se abrió. Para entrar en este, la pantalla de
// espera vuelve a intentar el inicio de sesión con la contraseña que la persona acaba de escribir:
// Supabase contesta `email_not_confirmed` hasta que el correo queda verificado. La contraseña vive
// solo en la memoria de esta pestaña (nunca en el navegador ni en la dirección) y se borra al entrar;
// si se recarga la página, se pide en "Inicia sesión".
//
// Va directo a Supabase y no por la función `iniciar-sesion`: esa llama desde un mismo servidor y la
// espera de una persona gastaría el límite de todas.

type Datos = { correo: string; contrasena: string; recordar: boolean }

let datos: Datos | null = null

export function esperarVerificacion(correo: string, contrasena: string, recordar = true) {
  datos = { correo, contrasena, recordar }
}

export function olvidarEspera() {
  datos = null
}

const SEGUIDO_MS = 5_000
const DESPACIO_MS = 15_000
/** Pasado este tiempo se pregunta más despacio, y luego solo al volver a la pestaña. */
const HASTA_SEGUIDO_MS = 5 * 60_000
const HASTA_DESPACIO_MS = 60 * 60_000
const PAUSA_POR_LIMITE_MS = 60_000

export type Respuesta = 'entro' | 'falta' | 'sin_datos' | 'error'

/** Intenta entrar cada pocos segundos hasta que el correo queda verificado. */
export function useEntrarAlVerificar(client: SupabaseClient, correo: string | null) {
  const enCurso = useRef<Promise<Respuesta>>(undefined)
  const pausa = useRef(0)

  const intentar = useCallback((): Promise<Respuesta> => {
    const d = datos
    if (!d || d.correo !== correo) return Promise.resolve('sin_datos')
    enCurso.current ??= client.auth
      .signInWithPassword({ email: d.correo, password: d.contrasena })
      .then(({ error }): Respuesta => {
        if (!error) {
          recordarSesion(d.recordar)
          olvidarEspera()
          return 'entro'
        }
        if (error.code === 'email_not_confirmed') return 'falta'
        if (error.code === 'invalid_credentials') {
          // Cambió su contraseña mientras tanto: ya no sirve insistir.
          olvidarEspera()
          return 'sin_datos'
        }
        if (error.status === 429) pausa.current = Date.now() + PAUSA_POR_LIMITE_MS
        return 'error'
      })
      .catch((): Respuesta => 'error')
      .finally(() => {
        enCurso.current = undefined
      })
    return enCurso.current
  }, [client, correo])

  useEffect(() => {
    if (datos?.correo !== correo) return
    const inicio = Date.now()
    let reloj: ReturnType<typeof setTimeout>
    const preguntar = () => {
      if (Date.now() >= pausa.current) void intentar()
    }
    const programar = () => {
      const lleva = Date.now() - inicio
      if (!datos || lleva > HASTA_DESPACIO_MS) return
      reloj = setTimeout(
        () => {
          preguntar()
          programar()
        },
        lleva < HASTA_SEGUIDO_MS ? SEGUIDO_MS : DESPACIO_MS,
      )
    }
    const alVolver = () => {
      if (document.visibilityState === 'visible') preguntar()
    }
    programar()
    document.addEventListener('visibilitychange', alVolver)
    window.addEventListener('focus', alVolver)
    return () => {
      clearTimeout(reloj)
      document.removeEventListener('visibilitychange', alVolver)
      window.removeEventListener('focus', alVolver)
    }
  }, [correo, intentar])

  return intentar
}

/** Si esta pestaña puede entrar sola (no se recargó desde que escribió su contraseña). */
export const puedeEntrarSolo = (correo: string | null) => datos !== null && datos.correo === correo
