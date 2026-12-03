import { Navigate, type RouteObject } from 'react-router'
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
import {
  CaptacionPage,
  DocumentosPage,
  EditarServicioPage,
  NuevoServicioPage,
  InicioProveedorPage,
  RegistroNegocioPage,
  RevisionPage,
  ServicioListoPage,
  ServiciosPage,
  SeccionPendientePage,
} from '@/features/provider'
import { InicioPage, ResultadosPage } from '@/features/search'
import { NoEncontrada, Sistema } from './pages'

// Rutas de la app. Cada bloque agrega aquí sus pantallas.

export const routes: RouteObject[] = [
  { path: '/', element: <InicioPage /> },
  { path: '/sistema', element: <Sistema /> },
  // Bloque A1 · Búsqueda (RF-013)
  { path: '/buscar', element: <ResultadosPage /> },
  // Cimiento 1.6 · Acceso (RF-001, RF-004, RF-006, RF-007, RF-009)
  { path: '/registro', element: <RegistroPage /> },
  { path: '/iniciar-sesion', element: <IniciarSesionPage /> },
  { path: '/verificar-correo', element: <VerificarCorreoPage /> },
  { path: '/verificar-correo/confirmado', element: <CorreoConfirmadoPage /> },
  { path: '/recuperar', element: <RecuperarPage /> },
  { path: '/recuperar/nueva', element: <NuevaContrasenaPage /> },
  { path: '/cuenta', element: <PerfilPage /> },
  { path: '/terminos', element: <TerminosPage /> },
  // Bloque B1 · Página para proveedores y registro de su negocio (RF-056)
  { path: '/proveedores', element: <CaptacionPage /> },
  { path: '/proveedor/registro', element: <RegistroNegocioPage /> },
  { path: '/proveedor/registro/documentos', element: <DocumentosPage /> },
  { path: '/proveedor/registro/revision', element: <RevisionPage /> },
  // Modo proveedor: inicio y sus secciones (las que aún no existen muestran "Muy pronto").
  { path: '/proveedor', element: <InicioProveedorPage /> },
  // Bloque B1 · Catálogo y precios (RF-062, RF-063)
  { path: '/proveedor/servicios', element: <ServiciosPage /> },
  { path: '/proveedor/servicios/nuevo', element: <NuevoServicioPage /> },
  { path: '/proveedor/servicios/:id', element: <EditarServicioPage /> },
  { path: '/proveedor/servicios/:id/listo', element: <ServicioListoPage /> },
  // Mi negocio (perfil y galería) llega en el grupo siguiente; mientras, lleva a Servicios.
  { path: '/proveedor/negocio', element: <Navigate to="/proveedor/servicios" replace /> },
  { path: '/proveedor/:seccion', element: <SeccionPendientePage /> },
  { path: '/privacidad', element: <PrivacidadPage /> },
  { path: '*', element: <NoEncontrada /> },
]
