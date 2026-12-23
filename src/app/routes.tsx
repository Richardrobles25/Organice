import { ArmadorPage, ChecklistPage, ComparadorPage, ServiciosEventoPage } from '@/features/planner'
import {
  InicioAdmin,
  NegocioPage,
  NegociosAdminPage,
  PagosProveedoresPage,
  PermisosPage,
  SolicitudesPage,
} from '@/features/admin/business'
import {
  BienvenidaEquipoPage,
  BitacoraPage,
  ConfiguracionPage,
  ContrasenaEquipoPage,
  EquipoPage,
  InicioPanelPage,
  PendientePage,
  PersonaEquipoPage,
} from '@/features/admin/team'
import { PrivacidadAdminPage, SolicitudPrivacidadPage } from '@/features/admin/privacidad'
import { AvisosPage, NuevoAvisoPage } from '@/features/admin/avisos'
import { InterruptoresPage } from '@/features/admin/interruptores'
import { FotosPage } from '@/features/admin/fotos'
import { ReportesUsuariosPage } from '@/features/admin/reportes'
import { CasoPage, CasosPage } from '@/features/admin/casos'
import { IntentosContactoPage } from '@/features/admin/contacto'
import { NotificacionesPage } from '@/features/notifications'
import { VisitasPage } from '@/features/visits'
import {
  ApartarPage,
  CalificarPage as CalificarProveedorPage,
  CancelarReservaPage,
  MisReservasPage,
  ReprogramarPage,
  ReservaPage,
} from '@/features/bookings'
import { EventoPage, MisEventosPage } from '@/features/events'
import { Navigate, type RouteObject } from 'react-router'
import { NegocioPublicoPage } from '@/features/catalog'
import { CompartidosPage, FavoritosPage } from '@/features/favorites'
import {
  CorreoConfirmadoPage,
  IniciarSesionPage,
  NuevaContrasenaPage,
  PerfilPage,
  PrivacidadCuentaPage,
  PrivacidadPage,
  RecuperarPage,
  RegistroPage,
  TerminosPage,
  VerificarCorreoPage,
} from '@/features/auth'
import {
  BienvenidaPage,
  CalificarClientePage,
  CancelarReservaProveedorPage,
  CaptacionPage,
  DocumentosPage,
  EditarServicioPage,
  FinanzasPage,
  GaleriaPage,
  NuevoServicioPage,
  PerfilNegocioPage,
  InicioProveedorPage,
  ModificarReservaProveedorPage,
  PagosProveedorPage,
  ReclamacionesPage,
  RegistroNegocioPage,
  ResenasRecibidasPage,
  ReservaProveedorPage,
  ReservasProveedorPage,
  RevisionPage,
  RostroPage,
  RostroTelefonoPage,
  EscanearTelefonoPage,
  ServicioListoPage,
  ServiciosPage,
  SeccionPendientePage,
} from '@/features/provider'
import { CalendarioPage } from '@/features/provider/calendar'
import { CategoriasPage, InicioPage, ResultadosPage } from '@/features/search'
import { NoEncontrada, Sistema } from './pages'

// Rutas de la app. Cada bloque agrega aquí sus pantallas.

export const routes: RouteObject[] = [
  {
    path: '/',
    element: (
      <InicioAdmin>
        <InicioPage />
      </InicioAdmin>
    ),
  },
  { path: '/sistema', element: <Sistema /> },
  // Bloque A1 · Búsqueda (RF-013) y categorías (RF-014)
  { path: '/buscar', element: <ResultadosPage /> },
  { path: '/categorias', element: <CategoriasPage /> },
  // Bloque A1 · Ficha del proveedor y su calendario (RF-020, RF-021); sin servicio, el perfil del
  // negocio (RF-127)
  { path: '/negocio/:slug', element: <NegocioPublicoPage /> },
  // Bloque A1 · Favoritos (RF-026)
  { path: '/favoritos', element: <FavoritosPage /> },
  { path: '/favoritos/compartidos/:codigo', element: <CompartidosPage /> },
  // Cimiento 1.6 · Acceso (RF-001, RF-004, RF-006, RF-007, RF-009)
  { path: '/registro', element: <RegistroPage /> },
  { path: '/iniciar-sesion', element: <IniciarSesionPage /> },
  { path: '/verificar-correo', element: <VerificarCorreoPage /> },
  { path: '/verificar-correo/confirmado', element: <CorreoConfirmadoPage /> },
  { path: '/recuperar', element: <RecuperarPage /> },
  { path: '/recuperar/nueva', element: <NuevaContrasenaPage /> },
  { path: '/cuenta', element: <PerfilPage /> },
  { path: '/cuenta/privacidad', element: <PrivacidadCuentaPage /> },
  { path: '/terminos', element: <TerminosPage /> },
  { path: '/notificaciones', element: <NotificacionesPage /> },
  { path: '/visitas', element: <VisitasPage /> },
  { path: '/armar', element: <ArmadorPage /> },
  { path: '/armar/:id', element: <ArmadorPage /> },
  // Bloque A4 · Comparador (RF-025)
  { path: '/comparar', element: <ComparadorPage /> },
  { path: '/reservar', element: <ApartarPage /> },
  { path: '/reservas', element: <MisReservasPage /> },
  { path: '/reservas/:id', element: <ReservaPage /> },
  { path: '/reservas/:id/cancelar', element: <CancelarReservaPage /> },
  { path: '/reservas/:id/reprogramar', element: <ReprogramarPage /> },
  // Bloque A6 · Calificar al proveedor (RF-043)
  { path: '/reservas/:id/calificar', element: <CalificarProveedorPage /> },
  { path: '/cuenta/eventos', element: <MisEventosPage /> },
  { path: '/eventos/:id', element: <EventoPage /> },
  { path: '/eventos/:id/checklist', element: <ChecklistPage /> },
  { path: '/eventos/:id/servicios', element: <ServiciosEventoPage /> },
  // Bloque B1 · Página para proveedores y registro de su negocio (RF-056)
  { path: '/proveedores', element: <CaptacionPage /> },
  { path: '/proveedor/registro', element: <RegistroNegocioPage /> },
  { path: '/proveedor/registro/documentos', element: <DocumentosPage /> },
  { path: '/proveedor/registro/rostro', element: <RostroPage /> },
  { path: '/proveedor/registro/revision', element: <RevisionPage /> },
  // Lo que abre el QR en el teléfono para grabar el video del rostro, sin iniciar sesión (RF-057)
  { path: '/rostro', element: <RostroTelefonoPage /> },
  // Lo mismo para escanear un documento o un permiso (RF-056, RF-062)
  { path: '/escanear', element: <EscanearTelefonoPage /> },
  // Modo proveedor: inicio y sus secciones (las que aún no existen muestran "Muy pronto").
  { path: '/admin', element: <Navigate to="/admin/inicio" replace /> },
  { path: '/admin/inicio', element: <InicioPanelPage /> },
  { path: '/admin/pendiente/:modulo', element: <PendientePage /> },
  { path: '/admin/contrasena', element: <ContrasenaEquipoPage /> },
  { path: '/admin/configuracion', element: <ConfiguracionPage /> },
  { path: '/admin/solicitudes', element: <SolicitudesPage /> },
  { path: '/admin/permisos', element: <PermisosPage /> },
  { path: '/admin/fotos', element: <FotosPage /> },
  { path: '/admin/negocios', element: <NegociosAdminPage /> },
  { path: '/admin/negocios/:id', element: <NegocioPage /> },
  { path: '/admin/pagos', element: <PagosProveedoresPage /> },
  { path: '/admin/equipo', element: <EquipoPage /> },
  { path: '/admin/equipo/:id', element: <PersonaEquipoPage /> },
  { path: '/admin/bitacora', element: <BitacoraPage /> },
  { path: '/admin/privacidad', element: <PrivacidadAdminPage /> },
  { path: '/admin/privacidad/:id', element: <SolicitudPrivacidadPage /> },
  { path: '/admin/avisos', element: <AvisosPage /> },
  { path: '/admin/avisos/nuevo', element: <NuevoAvisoPage /> },
  { path: '/admin/interruptores', element: <InterruptoresPage /> },
  { path: '/admin/reportes-usuarios', element: <ReportesUsuariosPage /> },
  { path: '/admin/casos', element: <CasosPage /> },
  { path: '/admin/intentos-de-contacto', element: <IntentosContactoPage /> },
  { path: '/admin/casos/:id', element: <CasoPage /> },
  { path: '/equipo/bienvenida', element: <BienvenidaEquipoPage /> },
  { path: '/proveedor', element: <InicioProveedorPage /> },
  { path: '/proveedor/bienvenida', element: <BienvenidaPage /> },
  // Bloque B1 · Catálogo y precios (RF-062, RF-063)
  { path: '/proveedor/servicios', element: <ServiciosPage /> },
  { path: '/proveedor/servicios/nuevo', element: <NuevoServicioPage /> },
  { path: '/proveedor/servicios/:id', element: <EditarServicioPage /> },
  { path: '/proveedor/servicios/:id/listo', element: <ServicioListoPage /> },
  // Bloque B1 · Mi negocio: la marca (RF-059, RF-060)
  { path: '/proveedor/negocio', element: <PerfilNegocioPage /> },
  { path: '/proveedor/negocio/galeria', element: <GaleriaPage /> },
  // Bloque B2 · Calendario del proveedor (RF-064)
  { path: '/proveedor/calendario', element: <CalendarioPage /> },
  // Bloque B3 · Reservas del proveedor (RF-069 a RF-072, RF-044, RF-120, RF-121)
  { path: '/proveedor/reservas', element: <ReservasProveedorPage /> },
  { path: '/proveedor/reservas/:id', element: <ReservaProveedorPage /> },
  { path: '/proveedor/reservas/:id/cancelar', element: <CancelarReservaProveedorPage /> },
  { path: '/proveedor/reservas/:id/modificar', element: <ModificarReservaProveedorPage /> },
  { path: '/proveedor/reservas/:id/calificar', element: <CalificarClientePage /> },
  // Bloque B5 · Dinero del proveedor (RF-073, RF-076)
  { path: '/proveedor/finanzas', element: <FinanzasPage /> },
  { path: '/proveedor/finanzas/pagos', element: <PagosProveedorPage /> },
  { path: '/proveedor/reclamaciones', element: <ReclamacionesPage /> },
  // Bloque A6 · Reseñas recibidas (RF-043 a RF-045)
  { path: '/proveedor/resenas', element: <ResenasRecibidasPage /> },
  { path: '/proveedor/:seccion', element: <SeccionPendientePage /> },
  { path: '/privacidad', element: <PrivacidadPage /> },
  { path: '*', element: <NoEncontrada /> },
]
