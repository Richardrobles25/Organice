import { preload } from 'react-dom'
import login from './foto-login.jpg'
import recuperar from './foto-recuperar.jpg'
import registro from './foto-registro.jpg'
import verificar from './foto-verificar.jpg'
import previaLogin from './previa-login.jpg'
import previaRecuperar from './previa-recuperar.jpg'
import previaRegistro from './previa-registro.jpg'
import previaVerificar from './previa-verificar.jpg'

/**
 * Foto de una pantalla de acceso y su versión diminuta (40 px, ~1 KB). Vite mete la diminuta dentro
 * del código, así que se ve al instante, desenfocada, mientras baja la foto completa: nunca queda un
 * hueco negro.
 */
export type FotoAcceso = { src: string; previa: string }

export const fotoLogin: FotoAcceso = { src: login, previa: previaLogin }
export const fotoRecuperar: FotoAcceso = { src: recuperar, previa: previaRecuperar }
export const fotoRegistro: FotoAcceso = { src: registro, previa: previaRegistro }
export const fotoVerificar: FotoAcceso = { src: verificar, previa: previaVerificar }

/** Pide al navegador todas las fotos de acceso para que al cambiar de pantalla ya estén listas. */
export function precargarFotosAcceso() {
  for (const src of [login, registro, recuperar, verificar]) preload(src, { as: 'image' })
}
