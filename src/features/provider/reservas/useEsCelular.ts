import { useEffect, useState } from 'react'

// En pantallas cargadas el celular lleva su propio diseño (decisión del 08/12/2026): se dibuja un
// componente distinto, con los mismos datos. 900 px es el mismo corte de la barra inferior.
const CONSULTA = '(max-width: 899px)'

function coincide() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(CONSULTA).matches
    : false
}

export function useEsCelular() {
  const [celular, setCelular] = useState(coincide)
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(CONSULTA)
    const cambio = () => setCelular(mq.matches)
    mq.addEventListener('change', cambio)
    return () => mq.removeEventListener('change', cambio)
  }, [])
  return celular
}
