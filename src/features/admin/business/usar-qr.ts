import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerEnlace, type EnlaceQr } from './comprobar'
import { leerQr } from './leer-qr'

export type EstadoQr = 'leyendo' | 'sin-qr' | 'fallo' | EnlaceQr

/** Busca el QR de un documento del almacén privado. Se lee en el navegador, no sale de ahí. */
export function useQr(ruta: string): EstadoQr {
  const { client } = useAuth()
  const [qr, setQr] = useState<EstadoQr>('leyendo')

  useEffect(() => {
    let vigente = true
    const poner = (e: EstadoQr) => vigente && setQr(e)
    void (async () => {
      const { data, error } = await client.storage.from('privado').download(ruta)
      if (error || !data) return poner('fallo')
      if (!vigente) return
      const texto = await leerQr(data)
      poner(texto ? leerEnlace(texto) : 'sin-qr')
    })().catch(() => poner('fallo'))
    return () => {
      vigente = false
    }
  }, [client, ruta])

  return qr
}
