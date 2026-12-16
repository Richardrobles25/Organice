import { useEffect, useState } from 'react'
import { useAuth } from '@/features/auth'
import { leerEnlace, type EnlaceQr as Enlace } from './comprobar'
import { leerQr } from './leer-qr'
import s from './Comprobar.module.css'

// Bloque B1 · RF-085 · A dónde lleva el QR de un documento. Solo se puede abrir si es una página
// oficial; un sitio ajeno se nombra, pero no se enlaza.

type Estado = 'leyendo' | 'sin-qr' | 'fallo' | Enlace

export function EnlaceQr({ ruta }: { ruta: string }) {
  const { client } = useAuth()
  const [qr, setQr] = useState<Estado>('leyendo')

  useEffect(() => {
    let vigente = true
    const poner = (e: Estado) => vigente && setQr(e)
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

  if (qr === 'leyendo') return <span aria-busy="true">Buscando un QR…</span>
  if (qr === 'sin-qr') return <span>No encontramos un QR en el documento</span>
  if (qr === 'fallo') return <span>No pudimos leer el documento</span>
  if (qr.tipo === 'oficial')
    return (
      <span>
        Lleva a {qr.sitio}
        <a href={qr.url} target="_blank" rel="noopener noreferrer" className={s.enlace}>
          Abrir y comparar los datos
        </a>
      </span>
    )
  if (qr.tipo === 'ajeno')
    return <span className={s.alerta}>Lleva a {qr.sitio}, que no es una página oficial</span>
  return <span>No trae un enlace, solo este texto: {qr.texto.slice(0, 120)}</span>
}
