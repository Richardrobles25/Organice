import { useEffect, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useAuth } from '@/features/auth'
import { Alert, Button, CodeInput } from '@/shared/components'
import s from './Equipo.module.css'

// Pieza 1.11 · RF-008 · Verificación en dos pasos del equipo. Sin ella no se entra al panel: la
// primera vez se activa con una app de códigos (Google Authenticator, Authy…) y después se escribe
// el código cada vez que se inicia sesión.

type Factor = { id: string; status: string; factor_type: string }
type Preparado = { factor: string; alta?: { qr: string; clave: string } }

// Se prepara una sola vez por cliente: en desarrollo React monta los efectos dos veces y activar
// dos veces seguidas falla (el segundo alta choca con el primero).
const preparaciones = new Map<SupabaseClient, Promise<Preparado>>()

function preparar(client: SupabaseClient): Promise<Preparado> {
  let p = preparaciones.get(client)
  if (!p) {
    p = (async () => {
      const { data, error } = await client.auth.mfa.listFactors()
      if (error) throw error
      const todos = ((data as { all?: Factor[] }).all ?? []).filter((f) => f.factor_type === 'totp')
      const verificado = todos.find((f) => f.status === 'verified')
      if (verificado) return { factor: verificado.id }
      // Si quedó una activación a medias, se borra y se empieza de nuevo.
      for (const f of todos) await client.auth.mfa.unenroll({ factorId: f.id })
      const alta = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'ORGANICE' })
      if (alta.error) throw alta.error
      return {
        factor: alta.data.id,
        alta: { qr: alta.data.totp.qr_code, clave: alta.data.totp.secret },
      }
    })()
    preparaciones.set(client, p)
    // Si falla, el siguiente intento empieza de cero.
    p.catch(() => preparaciones.delete(client))
  }
  return p
}

export function DosPasos({
  alTerminar,
  alCancelar,
  confirmar = false,
}: {
  alTerminar?: () => void
  alCancelar?: () => void
  /** Dentro del diálogo de un cambio delicado: sin tarjeta propia y con "Confirmar". */
  confirmar?: boolean
}) {
  const { client } = useAuth()
  const [factor, setFactor] = useState<string>()
  // Al activarla: el código QR y la clave para escribirla a mano.
  const [alta, setAlta] = useState<{ qr: string; clave: string }>()
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState<string>()
  const [enviando, setEnviando] = useState(false)
  const [intento, setIntento] = useState(0)
  const formulario = useRef<HTMLFormElement>(null)

  // El cursor queda solo en la primera casilla al abrir, y otra vez si el código no fue correcto:
  // se escribe sin dar clic.
  useEffect(() => {
    if (factor && !enviando) formulario.current?.querySelector('input')?.focus()
  }, [factor, enviando, intento])

  useEffect(() => {
    let vigente = true
    preparar(client).then(
      (listo) => {
        if (!vigente) return
        setFactor(listo.factor)
        setAlta(listo.alta)
      },
      () => vigente && setError('No pudimos preparar la verificación. Recarga la página.'),
    )
    return () => {
      vigente = false
    }
  }, [client])

  async function verificar(e: FormEvent) {
    e.preventDefault()
    if (!factor || codigo.length < 6) return
    setEnviando(true)
    setError(undefined)
    const { error } = await client.auth.mfa.challengeAndVerify({ factorId: factor, code: codigo })
    setEnviando(false)
    if (error) {
      setIntento((n) => n + 1)
      setCodigo('')
      // El factor ya no existe (por ejemplo, se abrió el alta en otra pestaña): se prepara uno nuevo y
      // hay que volver a escanear.
      if ((error as { code?: string }).code === 'mfa_factor_not_found') {
        preparaciones.delete(client)
        try {
          const listo = await preparar(client)
          setFactor(listo.factor)
          setAlta(listo.alta)
          setError(
            'El código QR cambió. Borra ORGANICE de tu app de verificación y escanea el código nuevo.',
          )
        } catch {
          setError('No pudimos preparar la verificación. Recarga la página.')
        }
        return
      }
      setError('Ese código no es correcto o ya cambió. Escribe el que aparece ahora en tu app.')
      return
    }
    // Ya verificado: la próxima vez se pide el código, no el alta.
    preparaciones.delete(client)
    alTerminar?.()
  }

  return (
    <section className={confirmar ? s.dosPasosDialogo : s.dosPasos} aria-labelledby="dos-pasos">
      <h1 id="dos-pasos">
        {alta
          ? 'Activa la verificación en dos pasos'
          : confirmar
            ? 'Confirma con tu código'
            : 'Escribe tu código'}
      </h1>
      {alta ? (
        <>
          <p className={s.atenuado}>
            Las cuentas del equipo la necesitan para entrar al panel. Escanea este código con Google
            Authenticator, Authy u otra app de códigos y escribe el número de 6 dígitos que te
            muestra.
          </p>
          <img className={s.qr} src={alta.qr} alt="Código QR para tu app de verificación" />
          <p className={s.clave}>
            ¿No puedes escanearlo? Escribe esta clave en tu app: <code>{alta.clave}</code>
          </p>
        </>
      ) : (
        <p className={s.atenuado}>
          {confirmar
            ? 'Para hacer este cambio, escribe el código de 6 dígitos que ves ahora en tu app de verificación.'
            : 'Abre tu app de verificación y escribe el código de 6 dígitos de ORGANICE.'}
        </p>
      )}
      {error && <Alert key={intento} type="error" title={error} />}
      <form ref={formulario} onSubmit={verificar} className={s.formCodigo}>
        <CodeInput value={codigo} onChange={setCodigo} disabled={!factor || enviando} />
        <Button type="submit" loading={enviando} disabled={!factor || codigo.length < 6}>
          {alta ? 'Activar y entrar' : confirmar ? 'Confirmar' : 'Entrar'}
        </Button>
        {alCancelar && (
          <button type="button" className={s.cancelar} onClick={alCancelar}>
            Cancelar
          </button>
        )}
      </form>
    </section>
  )
}

/** Diálogo que pide volver a escribir el código antes de un cambio delicado (`useCodigoReciente`).
 * Va directo en `body`: así cubre toda la pantalla aunque la página tenga animaciones. */
export function DialogoCodigo({
  alListo,
  alCancelar,
}: {
  alListo: () => void
  alCancelar: () => void
}) {
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && alCancelar()
    document.addEventListener('keydown', alTeclear)
    return () => document.removeEventListener('keydown', alTeclear)
  }, [alCancelar])
  return createPortal(
    <div className={s.fondo} role="presentation">
      <div className={s.dialogo} role="dialog" aria-modal="true" aria-labelledby="dos-pasos">
        <DosPasos alTerminar={alListo} alCancelar={alCancelar} confirmar />
      </div>
    </div>,
    document.body,
  )
}
