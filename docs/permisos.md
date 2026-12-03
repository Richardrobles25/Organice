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
| `guardar_negocio(nombre, categorías, estado, municipio, colonia, zona horaria, WhatsApp, descripción, completo, tipo de persona)` | Cualquier cuenta activa | Paso 1 del registro (RF-056): crea o actualiza su borrador. Si la cuenta era de cliente, recibe también el rol de proveedor (misma cuenta, dos modos; nunca `admin`). Ya enviada la solicitud no se cambia desde aquí |
| `mi_negocio()` | Cualquier cuenta | Su negocio (borrador, en revisión o aprobado): retoma el registro y decide a dónde lleva el enlace "Hazte proveedor" del encabezado y si el menú de cuenta lleva el interruptor "Modo proveedor" |
| `mis_documentos()` | Dueño del negocio | Paso 2 del registro (RF-056): los documentos del negocio que le tocan, subidos o no: INE, comprobante y constancia fiscal; si es persona moral, también acta constitutiva y poder del representante. Las licencias van con cada servicio |
| `guardar_documento(tipo, ruta, nombre, tamaño)`, `quitar_documento(tipo)` | Dueño del negocio, con la solicitud sin enviar o con correcciones | Registra o quita un archivo ya subido a `privado/proveedores/<negocio>/documentos/`; devuelve la ruta del archivo anterior para borrarlo |
| `enviar_solicitud()` | Dueño del negocio | Envía la solicitud (pide el paso 1 completo y todos los documentos); después ya no se cambian los documentos |
| `cancelar_solicitud()` | Dueño de un negocio no aprobado | "Cancelar solicitud" (RF-056): borra su negocio (categorías, contacto y documentos) y le quita el rol de proveedor. La app borra antes los archivos del cubo privado, porque después la carpeta ya no es suya. Aprobado o suspendido, no |
| `guardar_servicio(servicio, datos)` | Dueño del negocio | Catálogo (RF-062, RF-063): crea (`servicio` vacío) o edita un servicio con sus tarifas (un precio normal y excepciones con nombre, fechas que pueden repetirse cada año y/o días; unidad y monto), su anticipo propio (20 % a 50 %, o el del negocio) y si se publica. Cada servicio nuevo recibe su propio espacio para apartarse. Otra cuenta recibe error |
| `mi_catalogo()` | Dueño del negocio | Todos sus servicios, publicados y borradores, con tarifas, foto principal, precio "desde" y el anticipo que aplica |
| `precio_de_fecha(servicio, fecha)` | Todos (con los permisos de lectura de `prices`) | Precio que se cobra ese día: la tarifa más específica que aplique (RF-062). Track A la usa al calcular el total de una reserva |
| `mis_cuotas()` | Dueño de un negocio | Su comisión (la propia que le fijó administración o la general, 7 %) y la tarifa de servicio al cliente (3 %, activa o no), para mostrarle cuánto le queda. `app_settings` y `providers.commission_rate` siguen siendo solo de administración |
| `soy_admin()` | Cualquier cuenta | Si es de administración, para mostrarle su panel (cada función revisa el permiso de nuevo) |
| `admin_negocios()` | Administración | Negocios con dueño, correo, estado y comisión (Administración · Negocios). Otra cuenta recibe error |
| `admin_solicitudes()`, `admin_negocio(negocio)`, `admin_permisos(estado)` | Administración | Revisión (RF-085): solicitudes enviadas (por revisar y esperando correcciones), el detalle de un negocio con sus documentos, servicios y permisos, y los permisos por revisar. Los documentos se abren con enlaces firmados de 5 minutos del cubo privado |
| `admin_revisar_negocio(negocio, decisión, nota, documentos)` | Administración | Aprueba (todos sus documentos quedan aprobados), pide correcciones (marca qué documentos y deja una nota que ve el dueño en `mi_negocio().review_note`) o rechaza. Avisa al dueño y queda en `audit_logs` |
| `admin_revisar_permiso(permiso, decisión, nota)` | Administración | Aprueba o pide corrección (con nota) de un permiso de servicio; al aprobar el último obligatorio, el servicio se publica solo. Avisa al dueño y queda en `audit_logs` |
| `fijar_comision(negocio, tasa, motivo)` | Administración | Pone la comisión propia de un negocio (de 0 a la general) o la quita (`tasa` vacía); lo marca como fundador y guarda en `audit_logs` el antes, el después y el motivo. Track A cobra con `private.comision_de(negocio)` |
| `testimonios(límite)` | Todos, incluso sin cuenta | Testimonios del registro (RF-001, RF-043): reseñas publicadas de 4 o 5 estrellas, máximo 12; de quien la escribió solo el nombre, la inicial del apellido y su foto de perfil, sin proveedor ni reserva |
| `my_client_rating()` | Usuario | Su promedio como cliente |
| `get_invitation(token)`, `rsvp_invitation(token, respuesta, acompañantes, notas)` | Invitado sin cuenta | Ver y confirmar |
| `admin_read_conversation(conversación)` | Admin, solo con disputa | Leer el chat; queda en la bitácora |
| `search_providers(fecha, invitados, categoría)`, `search_nearby_dates(fecha, invitados, categoría)` | Todos, incluso sin cuenta | Búsqueda por fecha (RF-013): solo proveedores aprobados con algún turno libre y cupo; no muestran qué ocupa cada horario |
| `login_bloqueado_hasta(correo)`, `registrar_intento_login(correo, éxito)` | Solo el servidor (función `iniciar-sesion`) | Bloqueo de 15 minutos tras 5 intentos fallidos (RF-006) |

## Permisos por servicio (nivel 2 del alta, RF-057, RF-062, RF-085)

| Tabla o función | Quién | Para qué |
|---|---|---|
| `permit_requirements` | Todos leen los activos; solo admin crea y edita | Documentos legales por categoría: obligatorio u opcional, pregunta de sí o no que lo activa, si va por lugar, estado o municipio |
| `provider_permits` | El dueño los ve; se escriben con `guardar_permiso` y `quitar_permiso`; admin los revisa (estado, nota) | Permisos de cada negocio, uno por requisito y lugar; el archivo va a `privado/proveedores/<negocio>/documentos/permisos/` |
| `requisitos_servicio(servicio)` | Dueño del servicio | Lo que pide ese servicio según su categoría, respuestas y lugar, con lo ya subido |
| `preguntas_categoria(categoría)` | Todos | Las preguntas de sí o no de una categoría |
| `mis_lugares()` | Dueño del negocio | Lugares que ya usan sus servicios (texto). La app usa ahora `mis_direcciones()` |
| `mis_direcciones()` | Dueño del negocio | Direcciones por campos que ya usan sus servicios, para reutilizarlas (y sus permisos) en otro servicio |
| `guardar_servicio` con `direccion` y `paquetes` | Dueño del negocio | La dirección por campos arma el lugar; si cambia una dirección escrita a mano que ningún otro servicio usa, sus permisos pasan a la nueva. Los paquetes solo con servicios del mismo negocio, con descuento de 1 % a 30 %. Cada excepción de tarifa lleva nombre |
| `paquetes_del_servicio(servicio)` | Todos | Los paquetes de un servicio (otro servicio, descuento, precio normal y foto) si los dos están publicados; el dueño y administración los ven siempre. `service_combos` se lee con la misma regla y solo se escribe con `guardar_servicio` |
| `guardar_permiso(servicio, requisito, ruta, nombre, tamaño)`, `quitar_permiso(servicio, requisito)` | Dueño del servicio | Registra o quita un permiso (no se quita uno aprobado); devuelve la ruta anterior para borrarla |
| `guardar_servicio(servicio, datos)` con `publicar` | Dueño del negocio | Sin los obligatorios subidos no deja publicar; con todos aprobados publica; si falta aprobar alguno queda "en revisión" y se publica solo cuando administración lo aprueba |
| Disparador `providers_aviso_aprobado` | Solo la base (nadie lo llama) | Cuando administración aprueba un negocio, le escribe al dueño un aviso en `notifications` (categoría `sistema`, tipo `negocio_aprobado`) que abre "¡Tu negocio fue aprobado!" (`/proveedor/bienvenida`). Cuando exista `notify` (Track B), pasa por ahí |

## Archivos (Supabase Storage)

Acordado con Nicolás el 02/12/2026. Migración `20261202000002_almacenamiento.sql`; para subir se usa `subirArchivo` (`src/shared/lib/archivos.ts`) o el componente `CargaArchivos` (`src/features/media`), que revisan tipo y tamaño, achican las fotos (lado máximo 2000 px, WebP) y muestran el avance.

| Cubeta | Quién lee | Carpeta | Quién sube y borra |
|---|---|---|---|
| `publico` (fotos JPG, PNG, WebP; máximo 10 MB) | Cualquiera, con el enlace | `proveedores/<negocio>/…` | El dueño del negocio |
| | | `usuarios/<cuenta>/…` (foto de perfil) | Esa misma cuenta |
| `privado` (fotos y PDF; máximo 10 MB) | El dueño y administración | `proveedores/<negocio>/documentos/…` | El dueño del negocio |

- Una foto en `publico` todavía no aparece en la app: se muestra cuando su fila de `media` está aprobada. El nombre del archivo es un uuid, así que su enlace no se adivina.
- Para agregar carpetas (adjuntos del chat, invitaciones) se suma una política con el mismo patrón: una función `private.carpeta_de_…` que revise que la carpeta es de quien sube.

## Pendiente

- Verificación en dos pasos obligatoria para el admin (RF-008, bloque B8).
- Reportes de chat: no existe tabla; por ahora solo las disputas abren un chat al admin.
- Que una cuenta suspendida pierda acceso (RF-084, bloque B6).
