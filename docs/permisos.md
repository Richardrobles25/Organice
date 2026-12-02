# Permisos (cimiento 1.4)

Decididos por Nicolás el 28/11/2026; Ricardo los aprueba al revisar el pull request. Están en `supabase/migrations/20261128000001_permisos.sql` y se prueban en `supabase/tests/database/03_permisos.test.sql`.

**Todo está cerrado por defecto**, también las tablas nuevas: cada migración que cree una tabla debe dar sus permisos y políticas.

| Información | Visitante | Usuario | Proveedor | Admin |
|---|---|---|---|---|
| Proveedores aprobados, servicios, precios, fotos aprobadas | Ver | Ver | Ver; edita lo suyo | Ver |
| Proveedores sin aprobar | — | — | Solo el suyo | Ver |
| Teléfono y WhatsApp del proveedor | — | Con anticipo pagado | El suyo | Ver |
| Teléfono y correo del cliente | — | — | Con anticipo pagado | Ver |
| Ocupado o libre (sin decir quién) | Ver | Ver | Ver | Ver |
| RFC, CLABE y documentos | — | — | Los suyos | Ver |
| Perfil | — | El suyo | El suyo | Ver |
| Eventos, favoritos, invitados | — | Los suyos | Los suyos como usuario | Ver (favoritos no) |
| Reservas y pagos | — | Los suyos | Los de su negocio | Ver |
| Chat | — | Los suyos | Los suyos | Solo con disputa, queda en bitácora |
| Reseñas publicadas | Ver | Ver; escribe las suyas | Ver; responde | Ver |
| Calificación de clientes | — | Solo su promedio | De quien le pagó anticipo, y las que él escribió | Ver |
| Tasa de cancelación, comisiones, multas | — | — | Las suyas | Ver |
| Categorías, banners, plantillas | Ver | Ver | Ver | Editar |
| Cupones, configuración, bitácora | — | — | — | Todo (la bitácora no se borra) |

## Importante al programar

- **No usar `select('*')`** en `providers`, `bookings`, `payments`, `resource_slots`, `provider_billing`, `billing_profiles`, `calendar_connections`, `api_keys` ni `webhooks`: hay columnas ocultas y la consulta fallaría. Pedir las columnas por nombre.
- **No hay escritura directa** en reservas, pagos, reembolsos ni horarios. Llegan como funciones (contratos 1.5 y sus bloques).
- **Cambios delicados del admin** (aprobar proveedores, moderar, reembolsar, suspender reseñas) también serán funciones que anoten en la bitácora, en los bloques B6 y B7.
- Al registrarse una persona, el trigger `on_auth_user_created` (1.6) crea su perfil, su rol (`usuario` o `proveedor`, nunca `admin`) y sus consentimientos con los datos que manda `signUp`. Ver `supabase/migrations/20261128000002_registro.sql`.
- **Iniciar sesión pasa por la función de borde `iniciar-sesion`** (RF-006), no directo a Supabase Auth: cuenta los intentos fallidos y bloquea el correo 15 minutos tras 5 seguidos. Los intentos viven en `private.login_attempts`, que solo usa el servidor. Límite: quien llame a la API de Auth sin la app se salta el conteo (le aplican los límites por IP de Supabase); cerrarlo del todo requiere el hook de verificación de contraseña, que no está en el plan gratuito.
- **Si cambia `profiles.phone`, la base borra `phone_verified_at`** (trigger `profiles_telefono_cambiado`): un teléfono nuevo siempre se vuelve a verificar (RF-005).
- **Cambiar la contraseña** solo se hace con la sesión que abre el enlace de recuperar (la app lo revisa) y, en Supabase, `secure_password_change` pide volver a identificarse a las sesiones viejas.

## Funciones disponibles

| Función | Quién | Para qué |
|---|---|---|
| `booking_client(reserva)` | Proveedor de la reserva, admin | Nombre; teléfono y correo si ya pagó el anticipo |
| `provider_booking_commissions(proveedor)` | Dueño, admin | Comisión de cada reserva |
| `my_provider_internal(proveedor)` | Dueño, admin | Tasa de cancelación, de cierre y cuenta de pago |
| `provider_reviews(proveedor)` | Todos | Reseñas publicadas |
| `guardar_negocio(nombre, categorías, estado, municipio, colonia, zona horaria, WhatsApp, descripción)` | Cualquier cuenta activa | Paso 1 del registro (RF-056): crea o actualiza su borrador. Si la cuenta era de cliente, recibe también el rol de proveedor (misma cuenta, dos modos; nunca `admin`). Ya enviada la solicitud no se cambia desde aquí |
| `mi_negocio()` | Cualquier cuenta | Su negocio (borrador, en revisión o aprobado): retoma el registro y decide a dónde lleva el enlace "Hazte proveedor" del encabezado y si el menú de cuenta lleva el interruptor "Modo proveedor" |
| `testimonios(límite)` | Todos, incluso sin cuenta | Testimonios del registro (RF-001, RF-043): reseñas publicadas de 4 o 5 estrellas, máximo 12; de quien la escribió solo el nombre, la inicial del apellido y su foto de perfil, sin proveedor ni reserva |
| `my_client_rating()` | Usuario | Su promedio como cliente |
| `get_invitation(token)`, `rsvp_invitation(token, respuesta, acompañantes, notas)` | Invitado sin cuenta | Ver y confirmar |
| `admin_read_conversation(conversación)` | Admin, solo con disputa | Leer el chat; queda en la bitácora |
| `search_providers(fecha, invitados, categoría)`, `search_nearby_dates(fecha, invitados, categoría)` | Todos, incluso sin cuenta | Búsqueda por fecha (RF-013): solo proveedores aprobados con algún turno libre y cupo; no muestran qué ocupa cada horario |
| `login_bloqueado_hasta(correo)`, `registrar_intento_login(correo, éxito)` | Solo el servidor (función `iniciar-sesion`) | Bloqueo de 15 minutos tras 5 intentos fallidos (RF-006) |

## Pendiente

- Verificación en dos pasos obligatoria para el admin (RF-008, bloque B8).
- Reportes de chat: no existe tabla; por ahora solo las disputas abren un chat al admin.
- Permisos de archivos (Storage), cuando se suban fotos y documentos.
- Que una cuenta suspendida pierda acceso (RF-084, bloque B6).
