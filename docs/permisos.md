# Permisos (cimiento 1.4)

Decididos por Nicolás el 28/11/2026; Ricardo los aprueba al revisar el pull request. Están en `supabase/migrations/20261128000001_permisos.sql` y se prueban en `supabase/tests/database/03_permisos.test.sql`.

> **Roles del equipo interno (decisión del 04/12/2026, RF-122 a RF-124; pieza 1.11, migración `20261204000001_equipo_interno.sql`):** el rol `admin` se dividió en **Dueño de ORGANICE** (Ricardo y Nicolás), **Soporte** y **Finanzas**. Quien tenía `admin` pasó a dueño. Aquí "dueño" a secas es el dueño de un negocio; el del equipo se escribe siempre "Dueño de ORGANICE".

**Todo está cerrado por defecto**, también las tablas nuevas: cada migración que cree una tabla debe dar sus permisos y políticas.

El Dueño de ORGANICE ve y hace todo lo que ven Soporte y Finanzas juntos, más el equipo y la configuración.

| Información | Visitante | Usuario | Proveedor | Soporte | Finanzas |
|---|---|---|---|---|---|
| Proveedores aprobados, servicios, precios, fotos aprobadas | Ver | Ver | Ver; edita lo suyo | Ver | Ver |
| Proveedores sin aprobar | — | — | Solo el suyo | Ver y aprobar | Ver |
| Teléfono, WhatsApp y correo del proveedor | — | Nunca | El suyo | Ver | Ver |
| Teléfono y correo del cliente | — | El suyo | Nunca | Ver | Solo el correo |
| Ocupado o libre (sin decir quién) | Ver | Ver | Ver | Ver | Ver |
| Documentos de identidad y permisos | — | — | Los suyos | Ver | — |
| RFC y constancia fiscal | — | — | Los suyos | Ver | Ver |
| CLABE y cuenta de pago | — | — | Los suyos | — | Ver |
| Perfil | — | El suyo | El suyo | Ver | Nombre y correo |
| Eventos, favoritos, invitados | — | Los suyos | Los suyos como usuario | Ver (favoritos no) | — |
| Reservas | — | Las suyas | Las de su negocio | Ver, sin montos | Ver |
| Pagos, reembolsos, multas, comisiones, facturas | — | Los suyos | Los de su negocio | Solo el estado (pagado, pendiente, reembolsado) | Ver; reembolsa y multa |
| Chat | — | Los suyos | Los suyos | Solo con disputa, queda en bitácora | — |
| Reseñas publicadas | Ver | Ver; escribe las suyas | Ver; responde | Ver y modera | Ver |
| Calificación de clientes | — | Solo su promedio, sus eventos y su antigüedad | De quien le pagó anticipo (sin saber qué negocio la escribió), y las que él escribió | Ver y modera | — |
| Tasa de cancelación y de cierre | — | — | Las suyas | Ver | Ver |
| Categorías, banners, plantillas, requisitos de permisos | Ver | Ver | Ver | Editar | Ver |
| Cupones | — | — | — | Ver | Editar |
| Configuración (comisiones, tarifa de servicio) | — | — | — | — | Ver |
| Equipo | — | — | — | — | — |
| Bitácora (no se borra) | — | — | — | — | Solo la de dinero |

## Importante al programar

- **No usar `select('*')`** en `providers`, `bookings`, `payments`, `resource_slots`, `provider_billing`, `billing_profiles`, `calendar_connections`, `api_keys` ni `webhooks`: hay columnas ocultas y la consulta fallaría. Pedir las columnas por nombre.
- **No hay escritura directa** en reservas, pagos, reembolsos ni horarios. Llegan como funciones (contratos 1.5 y sus bloques).
- **Cambios delicados del equipo** (aprobar proveedores, moderar, reembolsar, suspender reseñas) también serán funciones que anoten en la bitácora, en los bloques B6 y B7.
- **Cada función del equipo revisa un permiso, no un rol** (desde la 1.11): `private.tiene_permiso('ver_dinero')`, `('reembolsar')`, etc. Así un rol nuevo o una persona con dos roles no obliga a reescribir funciones. Una función que devuelva montos a quien no tiene `ver_dinero` es un error de seguridad, aunque la pantalla no los muestre.
- Al registrarse una persona, el trigger `on_auth_user_created` (1.6) crea su perfil, su rol (`usuario` o `proveedor`, nunca uno del equipo) y sus consentimientos con los datos que manda `signUp`. Ver `supabase/migrations/20261128000002_registro.sql`.
- **Iniciar sesión pasa por la función de borde `iniciar-sesion`** (RF-006), no directo a Supabase Auth: cuenta los intentos fallidos y bloquea el correo 15 minutos tras 5 seguidos. Los intentos viven en `private.login_attempts`, que solo usa el servidor. Límite: quien llame a la API de Auth sin la app se salta el conteo (le aplican los límites por IP de Supabase); cerrarlo del todo requiere el hook de verificación de contraseña, que no está en el plan gratuito.
- **Si cambia `profiles.phone`, la base borra `phone_verified_at`** (trigger `profiles_telefono_cambiado`): un teléfono nuevo siempre se vuelve a verificar (RF-005).
- **Cambiar la contraseña** solo se hace con la sesión que abre el enlace de recuperar (la app lo revisa) y, en Supabase, `secure_password_change` pide volver a identificarse a las sesiones viejas.

## Funciones disponibles

| Función | Quién | Para qué |
|---|---|---|
| `booking_client(reserva)` | Proveedor de la reserva, admin | Nombre. El teléfono y el correo solo le llegan a quien atiende clientes (`atender_clientes`), nunca al proveedor. Migración `20261230000001` |
| `provider_booking_commissions(proveedor)` | Dueño, admin | Comisión de cada reserva |
| `my_provider_internal(proveedor)` | Dueño, admin | Tasa de cancelación, de cierre y cuenta de pago |
| `provider_reviews(proveedor)` | Todos | Reseñas publicadas |
| `guardar_negocio(nombre, categorías, estado, municipio, colonia, zona horaria, WhatsApp, descripción, completo, tipo de persona)` | Cualquier cuenta activa | Paso 1 del registro (RF-056): crea o actualiza su borrador. Si la cuenta era de cliente, recibe también el rol de proveedor (misma cuenta, dos modos; nunca `admin`). Ya enviada la solicitud no se cambia desde aquí |
| `mi_negocio()` | Cualquier cuenta | Su negocio (borrador, en revisión o aprobado): retoma el registro y decide a dónde lleva el enlace "Hazte proveedor" del encabezado y si el menú de cuenta lleva el interruptor "Modo proveedor" |
| `mis_documentos()` | Dueño del negocio | Paso 2 del registro (RF-056): los documentos del negocio que le tocan, subidos o no: INE, video del rostro (si su interruptor está encendido), comprobante y constancia fiscal; si es persona moral, también acta constitutiva y poder del representante. Las licencias van con cada servicio |
| `guardar_documento(tipo, ruta, nombre, tamaño)`, `quitar_documento(tipo)` | Dueño del negocio, con la solicitud sin enviar o con correcciones | Registra o quita un archivo ya subido a `privado/proveedores/<negocio>/documentos/`; devuelve la ruta del archivo anterior para borrarlo |
| `enviar_solicitud()` | Dueño del negocio | Envía la solicitud (pide el paso 1 completo y todos los documentos); después ya no se cambian los documentos |
| `cancelar_solicitud()` | Dueño de un negocio no aprobado | "Cancelar solicitud" (RF-056): borra su negocio (categorías, contacto y documentos) y le quita el rol de proveedor. La app borra antes los archivos del cubo privado, porque después la carpeta ya no es suya. Aprobado o suspendido, no |
| `guardar_servicio(servicio, datos)` | Dueño del negocio | Catálogo (RF-062, RF-063): crea (`servicio` vacío) o edita un servicio con sus tarifas (un precio normal y excepciones con nombre, fechas que pueden repetirse cada año y/o días; unidad y monto), su anticipo propio (20 % a 50 %, o el del negocio) y si se publica. Cada servicio nuevo recibe su propio espacio para apartarse. Otra cuenta recibe error |
| `mi_catalogo()` | Dueño del negocio | Todos sus servicios, publicados y borradores, con tarifas, foto principal, precio "desde" y el anticipo que aplica |
| `precio_de_fecha(servicio, fecha)` | Todos (con los permisos de lectura de `prices`) | Precio que se cobra ese día: la tarifa más específica que aplique (RF-062). Track A la usa al calcular el total de una reserva |
| `service_calendar(servicio, desde, hasta)` | Todos | Estado de cada turno (libre, ocupado, cerrado o pasado) de un servicio publicado de un negocio aprobado, máximo 62 días. No dice quién lo apartó (RF-021) |
| `mis_cuotas()` | Dueño de un negocio | Su comisión (la propia que le fijó administración o la general, 7 %) y la tarifa de servicio al cliente (3 %, activa o no), para mostrarle cuánto le queda. `app_settings` y `providers.commission_rate` siguen siendo solo de administración |
| `soy_admin()` | Cualquier cuenta | Si es de administración, para mostrarle su panel (cada función revisa el permiso de nuevo). En la 1.11 se reemplaza por `mis_permisos()` |
| `admin_negocios()` | Soporte y Finanzas | Negocios con dueño, correo y estado (Administración · Negocios); la comisión solo con `ver_dinero`. Otra cuenta recibe error |
| `admin_solicitudes()`, `admin_negocio(negocio)`, `admin_permisos(estado)` | Soporte | Revisión (RF-085): solicitudes enviadas (por revisar y esperando correcciones), el detalle de un negocio con sus documentos, servicios y permisos, y los permisos por revisar. Los documentos se abren con enlaces firmados de 5 minutos del cubo privado |
| `admin_revisar_negocio(negocio, decisión, nota, documentos)` | Soporte | Aprueba (todos sus documentos quedan aprobados), pide correcciones (marca qué documentos y deja una nota que ve el dueño en `mi_negocio().review_note`) o rechaza. Avisa al dueño y queda en `audit_logs` |
| `admin_revisar_permiso(permiso, decisión, nota)` | Soporte | Aprueba o pide corrección (con nota) de un permiso de servicio; al aprobar el último obligatorio, el servicio se publica solo. Avisa al dueño y queda en `audit_logs` |
| `admin_comprobar_permiso(permiso)` | Soporte (`aprobar_negocios`) | Folio, nombre y vencimiento de un permiso, el nombre del negocio y del dueño para compararlos, si ya venció y qué otros negocios usaron el mismo folio. Migración `20261215000005` |
| Función de servidor `constancia-sat` | Soporte (`aprobar_negocios`, lo revisa `admin_negocio`) | Consulta en el SAT la constancia fiscal de un negocio con el enlace de su QR. Solo visita esa página del SAT y solo regresa nombre, RFC y situación; no guarda ni anota nada |
| Función de servidor `traer-imagen` | Cualquiera con sesión | Descarga una foto arrastrada desde otra página (RF-060) cuando el navegador no puede. Solo visita direcciones públicas, revisa cada redirección, regresa solo imágenes de hasta 10 MB, no manda datos de la persona y no guarda nada |
| Función de servidor `calendario-externo` | Leer la agenda: quien tenga el enlace secreto. Conectar: el dueño, con sesión. Actualizar: cualquiera que conozca el id, como mucho una vez por minuto y sin devolver nada del calendario | RF-066. Se publica **sin verificar el JWT** (`verify_jwt: false` en `config.jsonc`), porque Google y Apple leen sin sesión. Solo visita direcciones públicas, revisa cada redirección, hasta 3 MB, y guarda solo horas ocupadas. En el enlace, quien reservó sale como "Ana G.", sin contacto |
| `rostro_iniciar(version)`, `rostro_estado()` | Dueño del negocio | Guarda el permiso para usar su video y crea un código de 20 minutos y un solo uso con 3 movimientos al azar (máximo 20 al día); el segundo dice si ya lo abrió o terminó el teléfono. Migración `20261216000002` |
| `rostro_abrir(codigo)` | Quien tenga el código, también sin sesión | Nombre del negocio y movimientos que debe hacer. El código se guarda cifrado en un solo sentido, no tal cual |
| `admin_video_rostro(documento)` | Soporte (`aprobar_negocios`) | Cuándo se grabó, qué movimientos se pidieron y si ya se borró |
| Función de servidor `video-rostro` | Quien tenga el código para subir; `limpiar`, cualquiera (la base decide qué borrar) | Da el permiso de subida, revisa que el video llegó y borra los que ya no se ocupan. Usa `rostro_ruta`, `rostro_terminar`, `rostro_por_borrar` y `rostro_borrado`, que solo el servidor puede llamar |
| `escaneo_iniciar(tipo, servicio, requisito)`, `escaneo_estado(codigo)` | Dueño del negocio | Crea un código de 20 minutos y un solo uso para escanear un documento o un permiso con el teléfono (máximo 60 al día; pedir otro vence el anterior); el segundo dice si ya lo abrió, terminó o venció. Migración `20261217000005` |
| `escaneo_abrir(codigo)` | Quien tenga el código, también sin sesión | Qué documento o permiso es y el nombre del negocio, nada más |
| Función de servidor `escanear-documento` | Quien tenga el código | Da el permiso para subir ese archivo, revisa que llegó, lo registra y borra el que reemplazó. Usa `escaneo_ruta`, `escaneo_archivo` y `escaneo_terminar`, que solo el servidor puede llamar |
| `admin_datos_permiso(permiso, folio, titular, vence)` | Soporte (`aprobar_negocios`) | Completa o corrige esos datos leyendo el documento, solo en revisión; queda en `audit_logs` |
| `fijar_comision(negocio, tasa, motivo)` | Dueño de ORGANICE | Pone la comisión propia de un negocio (de 0 a la general) o la quita (`tasa` vacía); lo marca como fundador y guarda en `audit_logs` el antes, el después y el motivo. Track A cobra con `private.comision_de(negocio)` |
| `testimonios(límite)` | Todos, incluso sin cuenta | Testimonios del registro (RF-001, RF-043): reseñas publicadas de 4 o 5 estrellas, máximo 12; de quien la escribió solo el nombre, la inicial del apellido y su foto de perfil, sin proveedor ni reserva |
| `my_client_rating()` | Usuario | Su promedio como cliente |
| `get_invitation(token)`, `rsvp_invitation(token, respuesta, acompañantes, notas)` | Invitado sin cuenta | Ver y confirmar |
| `admin_read_conversation(conversación)` | Soporte, solo con disputa | Leer el chat; queda en la bitácora |
| `direccion_salon(servicio)` | Todos, incluso sin cuenta | Dirección completa de un **salón publicado** (RF-020). Los demás servicios no la enseñan. La calle, el número, `place` y `permit_answers` ya no se leen de la tabla `services`: se da permiso columna por columna, así que una columna nueva necesita su `grant select`. Migración `20261221000001` |
| `search_services(fecha, invitados, categoría)`, `search_nearby_dates(fecha, invitados, categoría)` | Todos, incluso sin cuenta | Búsqueda por fecha (RF-013): una fila por servicio publicado, de proveedores aprobados, con algún turno libre y cupo; no muestran qué ocupa cada horario. Para filtrar y ordenar (RF-016, RF-017) `search_services` trae también lo que incluye el servicio, su ubicación (ya pública) y **cuántas** reservas confirmadas tiene, nunca de quién |
| `search_services_text(texto, fecha, límite)` | Todos, incluso sin cuenta | Búsqueda por nombre o palabra clave (RF-015), sin distinguir acentos ni mayúsculas: solo proveedores aprobados con algún servicio publicado y solo datos ya públicos (nombre, colonia, categoría, cupo, precio más bajo, foto aprobada). Con fecha dice si ese día tiene algo libre |
| `provider_profile(negocio, fecha, invitados)` | Todos, incluso sin cuenta | RF-127: perfil público de un negocio aprobado con algún servicio publicado: sus textos (sin datos de contacto), zona, logo y portada aprobados, servicios con su precio (con fecha, si están libres) y sus reseñas publicadas, con nombre e inicial de quien las escribió. Su dueño lo ve siempre, también con su logo y portada por aprobar. Nunca trae contacto, dirección, dueño ni tasas internas. Migración `20261228000001` |
| `search_businesses(texto, límite)` | Todos, incluso sin cuenta | RF-127: negocios con ese nombre (máximo 12), con las mismas reglas para ser públicos: nombre, municipio, cuántos servicios tiene y logo aprobado |
| `my_favorites(fecha)`, `share_favorites()` | Quien tenga sesión, solo lo suyo | Favoritos (RF-026): sus negocios guardados como tarjetas (solo aprobados; con fecha, si ese día tienen algo libre) y el código del enlace para compartir su lista |
| `shared_favorites(código, fecha)` | Todos, incluso sin cuenta, con el enlace | La lista de favoritos de quien compartió ese enlace: datos públicos de los negocios y solo el nombre de pila de la persona. Un enlace vencido no enseña nada |
| `armador_opciones(evento, categoría)`, `armador_resumen(evento)`, `armador_apartar(evento, forma de pago)` | Quien tenga sesión, solo sus eventos | Armador de fiesta (RF-027, 029, 030): lo libre el día del evento con su precio y turno, lo elegido con el precio de hoy y si sigue libre, y apartar todo junto (todo o nada, con las reglas de `create_booking`) |
| `checklist(evento)`, `usar_plantilla(evento, tipo)` | Quien tenga sesión, solo sus eventos | Checklist (RF-028): la plantilla no se pone sola, la persona la ve y la confirma (`usar_plantilla`; las plantillas se leen de `event_templates`); la tarea cuya categoría ya tiene una reserva activa se palomea sola (`done_by = 'reserva'`) y se despalomea si la reserva se cancela o expira: lo hacen los disparadores `bookings_checklist` y `events_checklist` (invitados) con `private.sincronizar_checklist`, sin que la persona abra la pantalla, así no llegan avisos de lo que ya está apartado. Cambiar de plantilla deja lo palomeado y las tareas propias. Las tareas se palomean, agregan y quitan directo en `event_tasks` (sus permisos de columna) y `events.task_reminders` prende o apaga los avisos. `private.avisar_tareas()` corre cada día con pg_cron (`avisar-tareas`, 9 a. m. de Tepic) y avisa 7, 3 y 1 día antes. Migración `20261216000001` |
| `login_bloqueado_hasta(correo)`, `registrar_intento_login(correo, éxito)` | Solo el servidor (función `iniciar-sesion`) | Bloqueo de 15 minutos tras 5 intentos fallidos (RF-006) |

> **Textos del negocio sin contacto (RF-127):** el disparador `providers_sin_contacto` no deja guardar teléfonos ni correos en `providers.name`, ni teléfonos, correos, enlaces o redes en `description` e `history` (error `22023` con el texto que hay que corregir). Usa el mismo filtro del chat.

## Permisos por servicio (nivel 2 del alta, RF-057, RF-062, RF-085)

| Tabla o función | Quién | Para qué |
|---|---|---|
| `permit_requirements` | Todos leen los activos; solo Soporte crea y edita | Documentos legales por categoría: obligatorio u opcional, pregunta de sí o no que lo activa, si va por lugar, estado o municipio |
| `provider_permits` | El dueño los ve; se escriben con `guardar_permiso` y `quitar_permiso`; Soporte los revisa (estado, nota) | Permisos de cada negocio, uno por requisito y lugar; el archivo va a `privado/proveedores/<negocio>/documentos/permisos/` |
| `requisitos_servicio(servicio)` | Dueño del servicio | Lo que pide ese servicio según su categoría, respuestas y lugar, con lo ya subido |
| `datos_permiso(permiso, folio, titular, vence)` | Dueño del negocio | Guarda lo que dice su documento mientras está en revisión; no acepta uno vencido |
| Disparador `provider_permits_cuidar` | Solo la base (nadie lo llama) | Un archivo nuevo borra los datos del anterior; un permiso vencido no se puede aprobar |
| `preguntas_categoria(categoría)` | Todos | Las preguntas de sí o no de una categoría |
| `mis_lugares()` | Dueño del negocio | Lugares que ya usan sus servicios (texto). La app usa ahora `mis_direcciones()` |
| `mis_direcciones()` | Dueño del negocio | Direcciones por campos que ya usan sus servicios, para reutilizarlas (y sus permisos) en otro servicio |
| `guardar_servicio` con `direccion` y `paquetes` | Dueño del negocio | La dirección por campos arma el lugar; si cambia una dirección escrita a mano que ningún otro servicio usa, sus permisos pasan a la nueva. Los paquetes solo con servicios del mismo negocio, con descuento de 1 % a 30 %. Cada excepción de tarifa lleva nombre |
| `paquetes_del_servicio(servicio)` | Todos | Los paquetes de un servicio (otro servicio, descuento, precio normal y foto) si los dos están publicados; el dueño y administración los ven siempre. `service_combos` se lee con la misma regla y solo se escribe con `guardar_servicio` |
| `guardar_permiso(servicio, requisito, ruta, nombre, tamaño)`, `quitar_permiso(servicio, requisito)` | Dueño del servicio | Registra o quita un permiso (no se quita uno aprobado); devuelve la ruta anterior para borrarla |
| `guardar_servicio(servicio, datos)` con `publicar` | Dueño del negocio | Sin los obligatorios subidos no deja publicar; con todos aprobados publica; si falta aprobar alguno queda "en revisión" y se publica solo cuando administración lo aprueba |
| Disparador `providers_aviso_aprobado` | Solo la base (nadie lo llama) | Cuando administración aprueba un negocio, le escribe al dueño un aviso en `notifications` (categoría `sistema`, tipo `negocio_aprobado`) que abre "¡Tu negocio fue aprobado!" (`/proveedor/bienvenida`). Cuando exista `notify` (Track B), pasa por ahí |
| Disparador `provider_permits_publicar` | Solo la base (nadie lo llama) | Al aprobarse el último permiso obligatorio publica los servicios que lo esperaban y le escribe al dueño un aviso por cada uno (`servicio_aprobado`), que abre "¡Tu servicio fue aprobado!" en `/proveedor/servicios`. Migración `20261215000004` |

## Equipo interno (pieza 1.11; RF-122 a RF-124)

Se prueba en `supabase/tests/database/20_equipo_interno.test.sql`. Los permisos de cada rol están en `role_permissions` (solo se cambian con una migración).

| Función o regla | Quién | Para qué |
|---|---|---|
| `private.tiene_permiso(permiso)` | Solo las funciones de la base | Si la cuenta que llama tiene ese permiso por alguno de sus roles, está activa en el equipo y entró con verificación en dos pasos (`aal2`). Una cuenta "solo lectura" no tiene los permisos que cambian algo |
| `private.exigir(permiso, reciente)` | Solo las funciones de la base | Igual, pero con error: `42501` si no es del equipo o su rol no puede; `ER2FA` si le falta escribir su código de dos pasos o, con `reciente`, si no lo escribió en los últimos 10 minutos (cambios del equipo y comisiones). La app pide el código y repite la acción |
| `mis_permisos()` | Cualquier cuenta | Sus permisos internos (vacío si no es del equipo), para armar el panel. Reemplaza a `soy_admin()` |
| `invitar_al_equipo(correo, nombre, roles, solo_lectura)` | Dueño de ORGANICE, con código reciente | Registra la invitación (vence en 24 horas, como el enlace). No acepta el rol de dueño ni un correo con cuenta personal. El correo lo manda la función de servidor `equipo` |
| `equipo_lista()`, `equipo_invitaciones()`, `revocar_invitacion(invitación)` | Dueño de ORGANICE | Sección Equipo |
| `aceptar_invitacion()` | Quien recibió la invitación, con su sesión y los dos pasos activos | Su cuenta pasa a ser del equipo con los roles invitados y pierde el modo cliente |
| `cambiar_roles(cuenta, roles, solo_lectura)`, `suspender_del_equipo(cuenta, motivo)`, `reactivar_en_equipo(cuenta)` | Dueño de ORGANICE, con código reciente | Cambios al equipo; nunca sobre una cuenta de dueño. Suspendida, la cuenta pierde sus permisos al instante |
| `privacidad_lista()`, `privacidad_datos(solicitud, completo)`, `privacidad_en_proceso`, `privacidad_corregir`, `privacidad_sin_promociones`, `privacidad_borrar`, `privacidad_cerrar` (RF-109) | Soporte y dueño (permiso `atender_privacidad`); lo que cambia datos pide código reciente | Solicitudes de privacidad (derechos ARCO) con plazo de 20 días hábiles. Borrar no se puede si es cuenta del equipo, dueña de un negocio o tiene reservas por venir; borra sus datos personales, conserva reservas y pagos sin nombre y cierra la cuenta. Migración `20261207000004` |
| `avisos_lista()`, `avisos_destinatarios(audiencia, categoría)`, `mandar_aviso(título, texto, audiencia, categoría, enlace)` | Soporte y dueño (permiso `mandar_avisos`); mandar pide código reciente | Avisos masivos a todos, a proveedores, a una categoría o a clientes. Crea una notificación `aviso` por persona; no les llega al equipo ni a cuentas suspendidas. Queda en la bitácora. Migración `20261208000001` |
| `interruptores()` | Cualquiera, también sin sesión | Qué funciones están encendidas (solo verdadero o falso). Migración `20261208000002` |
| `interruptores_detalle()`, `cambiar_interruptor(clave, encendido, motivo)` | Dueño (permiso `configurar`); cambiar pide código reciente y motivo | Apaga pagos con OXXO o SPEI, registro de proveedores, reservas, invitaciones o chat. La base rechaza lo nuevo mientras esté apagado. Queda en la bitácora |
| `reportar(tipo, id, motivo, detalle)` | Cualquier cuenta con sesión | Reporta un perfil, negocio, mensaje o foto. No se reporta algo propio, uno abierto a la vez por cosa y máximo 10 al día. Migración `20261208000003` |
| `reportes_lista()`, `resolver_reporte(reporte, estado, acción, motivo)` | Soporte y dueño (permiso `moderar`) | Cola de reportes. Solo se ve el mensaje o la foto reportada, nunca el resto del chat. Decidir pide motivo, avisa a quien reportó y, si se advierte, a la persona reportada |
| `casos_lista()`, `caso_historial(caso)`, `crear_caso`, `comentar_caso`, `asignar_caso`, `cambiar_estado_caso`, `casos_responsables()`, `respuestas_guardadas()`, `guardar_respuesta` | Soporte y dueño (permiso `atender_casos`) | Casos de soporte con folio, plazo de 24 h (4 h si es urgente), notas internas y respuestas guardadas. La respuesta le llega a la persona en Notificaciones |
| `admin_fotos()`, `admin_revisar_fotos(fotos, decisión, motivo)` | Soporte y dueño (permiso `moderar`) | Fotos por revisar (RF-094). `primera` marca las de un servicio que todavía no se publica: se revisan en Permisos, junto con sus documentos (migración `20261221000002`). Rechazar pide motivo; avisa al proveedor y queda en la bitácora. El proveedor no puede cambiar el archivo de una foto ya aprobada. Migración `20261220000002` |
| `intentos_contacto()`, `revisar_intentos(persona, acción, motivo)` | Soporte y dueño (permiso `moderar`) | Quién intentó pasar teléfono, correo, enlace o redes en el chat. Solo el tipo de dato, nunca el texto. Advertir le manda un aviso. Migración `20261208000004` |
| Filtro de contacto en `messages` | Automático al guardar un mensaje | Siempre, también con el anticipo pagado, oculta esos datos con "[dato oculto]" y registra el intento. Las notas y el motivo de cancelar de `bookings` se guardan igual (disparador `bookings_sin_contacto`). Migración `20261230000001` |
| `check_availability(proveedor, fecha, turno)` | Cualquiera, también sin sesión | Turnos libres por servicio ese día, con la misma regla que `service_calendar`. Migración `20261209000001` |
| `create_booking(servicio, fechas, turno, invitados, notas, evento, zona, forma de pago, nombre del evento, días)` | Cliente con sesión (no en su propio negocio) | Una reserva por fecha, todo o nada; con `días` > 1 (RF-126), una sola reserva por todos los días seguidos. Si exige anticipo nace "esperando pago" (15 min con tarjeta, 24 h con OXXO o SPEI); si no, "confirmada" con 24 h para pagar. Crea el evento si no se elige uno. La doble reserva la impide la restricción de exclusión de `resource_slots` |
| `opciones_renta(servicio, primer día, turno, invitados)` | Cualquiera, también sin sesión | RF-126: días seguidos libres desde ese día, con subtotal, descuento, total y lo que se paga al apartar. Migración `20261222000001` |
| `fijar_varios_dias(servicio, máximo, descuento, desde)` | Dueño del servicio | RF-126: hasta cuántos días seguidos (1 a 30) y descuento opcional (1 a 50 %, desde 2 días hasta el máximo). La tabla `services` no se cambia directo |
| `confirm_booking(reservas, referencia del pago)` | Solo el servidor (`service_role`) | La llama la pasarela (A3) al recibir el anticipo: "anticipo pagado" y empiezan las 24 h del proveedor |
| `create_booking` con `p_package`, `opciones_paquete(servicio, fecha, turno, invitados, días)` | Apartar: cliente con sesión. Ver opciones: todos | Paquetes (RF-063): suma otros servicios del mismo negocio que el proveedor puso en `service_combos`, ya publicados, con su descuento. Una sola reserva que ocupa el calendario de todos (todo o nada). `booking_package_items` la leen el cliente, el proveedor y quien ve dinero; nadie la escribe directo |
| `fijar_extras(servicio, extras)`, `create_booking` con `p_addons` | Guardar: dueño del servicio. Agregar: cliente con sesión | Cargos extra con precio fijo (RF-063), hasta 20 por servicio y sin datos de contacto. `service_addons` la lee cualquiera si el servicio está publicado y nadie la escribe directo. `booking_addons` la leen el cliente, el proveedor y quien ve dinero. Migración `20261227000001` |
| `cancel_booking(reserva, motivo)` | El cliente o el proveedor de esa reserva | Libera la fecha. Reembolso completo dentro de los 7 días siguientes al pago y antes de que empiece el evento (una vez empezado, la función rechaza la cancelación); después según la política (por definir). El proveedor debe dar motivo y, fuera de sus 24 h, genera una penalización |
| `reschedule_booking(reserva, fecha, turno, motivo)`, `answer_reschedule(solicitud, aceptar)` | El cliente pide; el proveedor contesta | Una solicitud a la vez; la reserva no cambia de estado hasta que se acepta |
| `block_dates(negocio, fechas, horario, servicio, tipo, motivo)` | Dueño del negocio | Bloquea el día completo o un horario, en todos los servicios o en uno. No toca fechas con reserva: las devuelve en `conflicts`. Migración `20261217000001` |
| `block_weekly(negocio, días, horario, servicio, desde, hasta, motivo)` | Dueño del negocio | Cierra ciertos días cada semana. Las reservas que ya existan se conservan y se devuelven en `conflicts` |
| `unblock_dates(bloqueo, todas)` | Dueño del negocio | Quita un bloqueo o todo lo que se bloqueó junto. Nunca quita una reserva |
| `calendario_proveedor(negocio, desde, hasta, servicio)` | Dueño del negocio | Su agenda: reservas (cliente como "Ana G.", sin contacto) y bloqueos con su motivo. `calendar_blocks` no se lee directo: el motivo es privado |
| `booking_window(negocio)` · `set_booking_window(negocio, meses)` | Dueño del negocio | Con cuántos meses de anticipación recibe reservas: 3, 6, 12 (de inicio), 18 o 24. Migración `20261217000002` |
| `open_dates(negocio, fechas, abrir)` | Dueño del negocio | Abre fechas sueltas más allá del límite o las vuelve a cerrar. `provider_open_dates` no se lee directo |
| `wait_date(servicio, fecha, esperar)` | Cliente con sesión | "Avísame cuando abra": pide o quita el aviso de una fecha sin abrir (hasta 30). Cada quien lee solo las suyas en `date_waits`; el proveedor ve cuántas personas con `booking_window`, sin nombres. Migración `20261217000003` |
| `list_yearly_closures(negocio)` · `save_yearly_closures(negocio, fechas)` | Dueño del negocio | Festivos de México y días propios que cierra cada año (por uno, varios o siempre). Guardar manda la lista completa: lo que no venga se quita. Las reservas que ya existan se conservan y se devuelven en `conflicts`. `yearly_closures` no se lee directo. Migración `20261217000004` |
| `list_own_events(negocio, desde, hasta, servicio)` · `save_own_event(negocio, evento, datos)` · `delete_own_event(evento)` | Dueño del negocio | Eventos que vendió fuera de ORGANICE, con los datos de su cliente (nombre, teléfono, lugar, precio, notas). Solo él los ve: `own_events` no se lee directo ni lo ve el equipo interno. Ocupan un espacio del servicio; si no hay, `ORTKN`. Migración `20261218000001` |
| `list_agenda_items(negocio, desde, hasta)` · `save_agenda_item(negocio, cita, datos)` · `set_agenda_item_done(pendiente, hecho)` · `delete_agenda_item(cita)` | Dueño del negocio | Sus citas y pendientes, que pueden llevar nombre y teléfono de su cliente. Solo él los ve: `agenda_items` no se lee directo ni la ve el equipo interno. No ocupan la fecha. Migración `20261218000002` |
| `enlace_calendario(negocio, nuevo)` | Dueño del negocio | La clave del enlace iCal con su agenda (RF-066). Con `nuevo`, la anterior deja de servir. Migración `20270101000001` |
| `agenda_por_horas(negocio, desde, hasta, servicio)` | Dueño del negocio | RF-064, RF-067. Reglas por hora, horas de inicio libres por día y tiempo entre eventos |
| `mis_calendarios_externos(negocio)` · `ocupado_externo(negocio, desde, hasta, servicio)` · `crear_calendario_externo(…)` · `cambiar_calendario_externo(…)` · `quitar_calendario_externo(calendario)` | Dueño del negocio | Los calendarios de fuera que cierran horas aquí (hasta 5). Devuelven el sitio, nunca la dirección completa |
| `agenda_del_enlace` · `tomar_calendario_externo` · `guardar_ocupado_externo` · `fallo_calendario_externo` | Solo el servidor (`service_role`) | Las usa `calendario-externo` |
| `mis_reservas()`, `mis_eventos()` | El cliente, solo lo suyo | Nunca traen el teléfono ni el correo del proveedor (anti-fuga) |
| `fijar_plazo_saldo(servicio, días)` | El dueño del negocio de ese servicio | Regla P05: hasta cuántos días antes del evento se paga el saldo (1 a 30). Un trigger lo copia a cada reserva al apartar (`bookings.balance_due_at`) y lo recalcula al cambiar la fecha. Si al apartar el plazo ya pasó, se paga el total al apartar (migración `20261209000005`). Migración `20261209000004` |
| `notas_internas(entidad, id)`, `agregar_nota(entidad, id, texto)` | Negocios: Soporte, Finanzas y dueño (`aprobar_negocios` o `ver_dinero`); personas: `atender_clientes` o `ver_dinero` | Notas del equipo sobre un negocio o una persona (tabla `internal_notes`, sin acceso directo). No se editan ni se borran y quedan en la bitácora. Migración `20261207000002` |
| `negocio_salud(negocio)` | Soporte, Finanzas y dueño | Tasa de cancelación, tiempo de respuesta, calificación, quejas y multas de un negocio, con los límites de `app_settings.limites`. Nunca se publica |
| `cambiar_limite(clave, valor, motivo)` (RF-095) | Solo dueño, con código reciente (Finanzas los ve en `configuracion_general`) | Límites de `app_settings.limites`: reembolso y multa que necesitan a un dueño, multa por cancelar fuera de las 24 horas (`multa_proveedor`, 10 %), tasa de cancelación y horas de respuesta del proveedor. `private.necesita_dueno(clave, monto)` queda para Reembolsos y Multas (B6 y B3). Migración `20261207000003` |
| Sanciones a usuarios (`user_sanctions`, RF-084) | Soporte y dueño | Soporte suspende con fecha de fin, como mucho 30 días, y nunca bloquea ni quita un bloqueo; un dueño sí. Lo revisa un disparador en la base (`private.limite_sancion`, migración `20261205000001`) y la sanción siempre queda a nombre de quien la puso |
| `reiniciar_verificacion(cuenta)` | Dueño de ORGANICE, con código reciente | Lo revisa y lo anota; la función de servidor `equipo` borra los factores de dos pasos de quien perdió su dispositivo |
| `mis_permisos()` | Cualquier cuenta | Roles, permisos, estado y solo lectura; vacío si no es del equipo. No pide los dos pasos: la app lo usa para saber si pedir el código |
| `bitacora(filtros)` | Dueño de ORGANICE; Finanzas solo lo de dinero | Lee `audit_logs` |
| `configuracion_general()` | Finanzas y Dueño de ORGANICE | Comisión general y tarifa de servicio (RF-095) |
| `cambiar_comision_general(tasa, motivo)`, `cambiar_tarifa_servicio(activa, motivo)` | Dueño de ORGANICE, con código reciente | Cambian `app_settings`; quedan en la bitácora con el antes, el después y el motivo |
| Rol de Dueño de ORGANICE | Nadie desde la app | Solo con SQL en la base, de acuerdo los dos |

- Las cuentas del equipo no tienen los roles `usuario` ni `proveedor`: no organizan fiestas ni tienen negocio (los disparadores `providers_sin_equipo` y `events_sin_equipo` lo impiden). Las funciones de reserva de Track A deben rechazarlas también con `private.es_del_equipo`.
- Soporte no lee `bookings`, `booking_addons` ni `payments` directo (llevan montos): lo que necesite ver de una reserva llegará en B6 con una función que no devuelva cantidades.
- Función de servidor `supabase/functions/equipo`: invita (Supabase Auth manda el correo con la plantilla `invitacion-equipo.html`) y reinicia los dos pasos. Los permisos los revisa la base con la sesión de quien llama.
- Toda función de esta tabla y todas las del equipo anotan en `audit_logs` quién, con qué rol y qué cambió.

## Reservas del proveedor (bloque B3; RF-069 a RF-072, RF-044, RF-120, RF-121)

- El proveedor solo ve las reservas de sus negocios (`reservas_proveedor`, `reserva_proveedor`). Del cliente ve el nombre y la inicial del apellido, desde cuándo tiene cuenta y cuántos eventos ha completado; el nombre completo, su promedio, el de cada tema y los comentarios de otros proveedores (con el mes, nunca con el negocio que los escribió), solo cuando ya pagó el anticipo. Su teléfono y su correo, nunca.
- Cambiar los invitados es una propuesta: el cliente la acepta o la rechaza (`responder_cambio`). Las notas se guardan al momento y quedan en `booking_changes`.
- Cancelar como proveedor pide motivo. Dentro de sus 24 horas no hay multa; después, `cancel_booking` registra la multa en `provider_penalties`: el 10 % del precio de la reserva (`app_settings.limites.multa_proveedor`, que un dueño cambia con `cambiar_limite`), pendiente para que Finanzas la descuente del siguiente pago (RF-121).
- La calificación al cliente (`calificar_cliente`) solo va en los 14 días después de un evento completado, una vez y con el filtro de contacto. Nadie escribe directo en `client_reviews` ni edita `reviews.reply`: todo pasa por las funciones.
- A ciegas: la reseña del cliente y la calificación del proveedor se publican juntas cuando las dos existen o a los 14 días del evento (tarea `publicar-calificaciones`, cada hora). El cliente nunca lee lo que le escribieron; solo su promedio.
- La respuesta a una reseña es una sola y se edita durante 24 horas (`responder_resena`).

## Reseñas y reputación (bloque A6; RF-043, RF-045; migración `20261229000001`)

- Escribir: solo el cliente de una reserva completada, hasta 14 días después del evento y mientras no se publique (`publicar_resena`). Nadie inserta directo en `reviews` ni en `review_reports`.
- Las fotos van en `publico/usuarios/<cuenta>/resenas/`, solo las propias; una que ya usa una reseña publicada no se puede cambiar ni borrar.
- `resenas_negocio` es pública: solo reseñas publicadas de negocios aprobados, con nombre e inicial. `resenas_recibidas` da al proveedor las suyas y `mis_resenas` al cliente lo que ha escrito o le falta por escribir.
- `mi_reputacion` da al cliente su promedio, por tema, su antigüedad y sus eventos; nunca comentarios ni quién lo calificó. Solo le dice si ya lo calificaron, para poder reportarlo (`reportar_calificacion`).
- Reportar (`reportar_resena`): con sesión, una vez por persona y nunca la propia. No oculta la reseña. La cola del equipo es RF-093 (B6).
- `private.pedir_calificaciones()` corre cada hora (`pedir-calificaciones`): al proveedor le recuerda calificar 1 día después del evento y al cliente a los 3 días, una sola vez y solo si no lo ha hecho.
- Equipo del evento (RF-125, etapa 1; `equipo_evento`, migración `20261215000001`): con su reserva apartada, el proveedor ve a los demás proveedores apartados de esa fiesta (negocio, categoría, servicio, turno y horario), el salón con su colonia y los invitados. Nunca precios, pagos, notas, teléfonos, correos ni la calle. Las reservas en `esperando_pago`, `expirada` o `cancelada` no cuentan. El cliente lo apaga con `events.providers_coordinate` (encendido por defecto); la función responde `null` sin decir el motivo. Si hay varios salones (fiesta de varios días), se da el que coincide con el horario de quien pregunta; los invitados son los acordados con ese salón y, sin salón, los del evento. Al nombre del servicio y del turno se les quitan teléfonos, correos y redes (`private.ocultar_contacto`).
- Dinero del proveedor (bloque B5, migración `20261225000001`): `finanzas_proveedor` devuelve solo los cobros reales de sus reservas (`payments` pagados, ya sin reembolsos), con la comisión, la cuota de la pasarela y lo que recibe. Del cliente solo va el nombre y la inicial. `crear_reclamacion` es la única forma de abrir una reclamación de pago: pide que sea su reserva, que hayan pasado 48 horas del evento y que falte dinero; lo que le toca lo calcula la base, y hay una sola abierta por reserva. `reclamaciones_pagos` (equipo) pide `ver_dinero` y `responder_reclamacion` pide `atender_reclamaciones` (dueño y Finanzas, con escritura): Soporte no las ve porque llevan montos. Cada respuesta le llega al proveedor y queda en la bitácora de dinero.

## Archivos (Supabase Storage)

Acordado con Nicolás el 02/12/2026. Migración `20261202000002_almacenamiento.sql`; para subir se usa `subirArchivo` (`src/shared/lib/archivos.ts`) o el componente `CargaArchivos` (`src/features/media`), que revisan tipo y tamaño, achican las fotos (lado máximo 2000 px, WebP) y muestran el avance.

| Cubeta | Quién lee | Carpeta | Quién sube y borra |
|---|---|---|---|
| `publico` (fotos JPG, PNG, WebP; máximo 1 MB ya achicadas) | Cualquiera, con el enlace | `proveedores/<negocio>/…` | El dueño del negocio |
| | | `usuarios/<cuenta>/…` (foto de perfil) | Esa misma cuenta |
| `privado` (fotos y PDF; máximo 10 MB) | El dueño y Soporte (Finanzas solo la constancia fiscal) | `proveedores/<negocio>/documentos/…` | El dueño del negocio |
| `identidad` (video MP4 o WebM; máximo 10 MB) | Solo Soporte (`aprobar_negocios`); ni el proveedor | `<negocio>/…` | Solo el servidor (`video-rostro`) |

- Una foto en `publico` todavía no aparece en la app: se muestra cuando su fila de `media` está aprobada. El nombre del archivo es un uuid, así que su enlace no se adivina.
- Para agregar carpetas (adjuntos del chat, invitaciones) se suma una política con el mismo patrón: una función `private.carpeta_de_…` que revise que la carpeta es de quien sube.

## Pendiente

- Al pasar la 1.11 a la nube: `organiceadmin@gmail.com` queda como dueño. Primero se crean las dos cuentas de dueño (Ricardo y Nicolás, con sus correos) y hasta después se le quita a esa cuenta.
- Reportes de chat: no existe tabla; por ahora solo las disputas abren un chat al admin.
- Que una cuenta suspendida pierda acceso (RF-084, bloque B6).
