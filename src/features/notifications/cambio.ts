import { createContext } from 'react'

/** La página de notificaciones avisa que marcó las suyas, para actualizar la campana. */
export const AvisarCambio = createContext<() => Promise<void> | void>(() => undefined)
