import type { RouteObject } from 'react-router'
import {
  CorreoConfirmadoPage,
  IniciarSesionPage,
  NuevaContrasenaPage,
  PerfilPage,
  PrivacidadPage,
  RecuperarPage,
  RegistroPage,
  TerminosPage,
  VerificarCorreoPage,
} from '@/features/auth'
import { Inicio, NoEncontrada, Sistema } from './pages'

// Rutas de la app. Cada bloque agrega aquí sus pantallas.

export const routes: RouteObject[] = [
  { path: '/', element: <Inicio /> },
  { path: '/sistema', element: <Sistema /> },
  // Cimiento 1.6 · Acceso (RF-001, RF-004, RF-006, RF-007, RF-009)
  { path: '/registro', element: <RegistroPage /> },
  { path: '/iniciar-sesion', element: <IniciarSesionPage /> },
  { path: '/verificar-correo', element: <VerificarCorreoPage /> },
  { path: '/verificar-correo/confirmado', element: <CorreoConfirmadoPage /> },
  { path: '/recuperar', element: <RecuperarPage /> },
  { path: '/recuperar/nueva', element: <NuevaContrasenaPage /> },
  { path: '/cuenta', element: <PerfilPage /> },
  { path: '/terminos', element: <TerminosPage /> },
  { path: '/privacidad', element: <PrivacidadPage /> },
  { path: '*', element: <NoEncontrada /> },
]
