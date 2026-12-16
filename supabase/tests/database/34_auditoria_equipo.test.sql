-- Auditoría de la pieza 1.11 contra RF-122 a RF-124, RF-109 y la regla anti-fuga de CLAUDE.md §2:
-- intentos de burlar el filtro de contacto, de tocar la bitácora, de abrir solicitudes de privacidad
-- ajenas y de abusar de los reportes y los avisos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('b0000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'equipo-auditoria' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated',
    'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp',
    'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
create temp table c as
  select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as cliente, pg_temp.cuenta(3) as otro;
delete from public.user_roles where profile_id = (select dueno from c);
insert into public.user_roles (profile_id, role) values ((select dueno from c), 'dueno');
insert into public.staff_members (profile_id) values ((select dueno from c));
grant select on c to authenticated;

-- =========================================================== Filtro de contacto: formas de burlarlo
create temp table burla (texto text);
insert into burla values ('mi cel 311 555 1234'), ('3115551234'), ('311-555-12-34'), ('311.555.1234'),
  ('(311) 555 1234'), ('+52 311 555 1234'), ('3 1 1 5 5 5 1 2 3 4'), ('311_555_1234'),
  ('tres once cinco cinco cinco doce treinta y cuatro'), ('311 cinco cinco cinco 1234'),
  ('３１１５５５１２３４'), ('3l1 555 l234'), ('ana@gmail.com'), ('ana arroba gmail punto com'),
  ('ana [at] gmail [dot] com'), ('ana(arroba)gmail.com'), ('ana @ gmail . com'), ('wa.me/523115551234'),
  ('búscame en insta salon_luz'), ('IG: salonluz'), ('mi face es Salon Luz'), ('mándame un whats'),
  ('wasa'), ('guasap'), ('www.misalon.com'), ('misalon.com.mx'), ('bit.ly/abc'), ('https://misalon.mx'),
  ('t.me/salonluz');
select is((select count(*)::int from burla where cardinality(private.tipos_de_contacto(texto)) = 0), 0,
  'Ninguna de las 29 formas de pasar el contacto se cuela');
select is((select count(*)::int from burla where private.ocultar_contacto(texto) ~ '[0-9]{3}.?[0-9]{3}.?[0-9]{4}'), 0,
  'Después de ocultar no queda ningún teléfono legible');
select is((select count(*)::int from burla where private.ocultar_contacto(texto) ~* 'gmail'), 0,
  'Ni ningún correo');
select is(private.ocultar_contacto('tres once cinco cinco cinco doce treinta y cuatro'),
  '[Mensaje oculto: tenía datos de contacto. Se comparten al apartar con el anticipo.]',
  'Un teléfono dictado con palabras oculta el mensaje completo');
select is(private.ocultar_contacto('IG: salonluz'), '[dato oculto]', 'Con la red también se oculta el usuario');

create temp table normal (texto text);
insert into normal values ('son 25 mil pesos'), ('somos 150 personas y treinta niños'), ('el 14/02/2027 a las 18:00'),
  ('cuesta $12,500.00'), ('código postal 63000'), ('folio R-1084'), ('uno de los salones tiene dos pisos'),
  ('a las cinco o seis de la tarde'), ('El paquete incluye 10 mesas, 100 sillas y 2 meseros'),
  ('Big band de 12 músicos'), ('Les marco a las 3 o 4'), ('ok gracias, lo vemos mañana a las 10 o 11'),
  ('¿Tienen libre el 20 de diciembre para 120 invitados?'), ('El anticipo es de $5,400 y el saldo de $12,600');
select is((select count(*)::int from normal where cardinality(private.tipos_de_contacto(texto)) > 0), 0,
  'Precios, fechas, horas, folios e invitados no se confunden con contacto');
select is((select count(*)::int from normal where private.ocultar_contacto(texto) <> texto), 0,
  'Y esos mensajes se mandan tal cual');

-- Con el anticipo pagado ya no se filtra (el contacto ya se ve en la reserva).
create temp table conv (id uuid, proveedor uuid);
with n as (insert into public.conversations (user_id, provider_id)
           select (select cliente from c), p.id from public.providers p
           join public.services s on s.provider_id = p.id where s.id = '40000000-0000-4000-8000-000000000039'
           returning id, provider_id)
insert into conv select id, provider_id from n;
insert into public.messages (conversation_id, sender_id, body)
values ((select id from conv), (select cliente from c), 'Mi cel es 311 555 1234');
select is((select body from public.messages where conversation_id = (select id from conv) order by created_at limit 1),
  'Mi cel es [dato oculto]', 'Antes de pagar, el teléfono se oculta');
select pg_temp.como((select cliente from c));
create temp table rr (datos jsonb);
insert into rr select public.create_booking('40000000-0000-4000-8000-000000000039', array[current_date + 1200],
  (select sh.id from public.shifts sh where sh.provider_id = (select proveedor from conv) order by sh.start_time limit 1), 30);
select set_config('request.jwt.claims', '', true);
select public.confirm_booking(array[(select (datos -> 'bookings' -> 0 ->> 'id')::uuid from rr)], 'pago');
insert into public.messages (conversation_id, sender_id, body)
values ((select id from conv), (select cliente from c), 'Ahora sí: 311 555 1234');
select ok(exists (select 1 from public.messages where conversation_id = (select id from conv) and body = 'Ahora sí: 311 555 1234'),
  'Con el anticipo pagado, el mensaje pasa completo');
select is((select count(*)::int from public.contact_attempts where sender_id = (select cliente from c)), 1,
  'Y no cuenta como intento');

-- =========================================================== Bitácora: nadie la edita ni la borra
insert into public.audit_logs (actor_id, action, entity) values ((select dueno from c), 'prueba_auditoria', 'audit_logs');
set local role authenticated;
select pg_temp.como((select dueno from c));
select throws_ok($$ update public.audit_logs set action = 'otra cosa' where action = 'prueba_auditoria' $$, '42501', null,
  'Ni un dueño edita la bitácora');
select throws_ok($$ delete from public.audit_logs where action = 'prueba_auditoria' $$, '42501', null,
  'Ni un dueño borra la bitácora');
select throws_ok($$ insert into public.audit_logs (actor_id, action, entity) values ((select dueno from c), 'inventada', 'x') $$, '42501', null,
  'Nadie escribe a mano en la bitácora');
reset role;
select is((select count(*)::int from public.audit_logs where action = 'prueba_auditoria'), 1, 'El registro sigue intacto');

-- =========================================================== Privacidad: solo lo propio
set local role authenticated;
select pg_temp.como((select cliente from c));
select throws_ok($$ insert into public.privacy_requests (profile_id, type, details) values ((select otro from c), 'cancelacion', 'Borren a esta persona') $$,
  '42501', null, 'Nadie pide borrar los datos de otra persona');
select throws_ok($$ insert into public.privacy_requests (profile_id, type, details, status) values ((select cliente from c), 'acceso', 'Quiero mis datos', 'resuelta') $$,
  '42501', null, 'Nadie marca su propia solicitud como resuelta');
select lives_ok($$ insert into public.privacy_requests (profile_id, type, details) values ((select cliente from c), 'acceso', 'Quiero saber qué datos tienen') $$,
  'La persona sí pide lo suyo');
select ok((select due_on from public.privacy_requests where profile_id = (select cliente from c)) is not null,
  'Y la solicitud nace con su plazo de 20 días hábiles');
select throws_ok($$ update public.privacy_requests set status = 'resuelta' where profile_id = (select cliente from c) $$,
  '42501', null, 'Ni la cierra ella misma después');
select pg_temp.como((select otro from c));
select is((select count(*)::int from public.privacy_requests where profile_id = (select cliente from c)), 0,
  'Otra persona no ve esa solicitud');

-- =========================================================== Avisos, notificaciones y reportes
select pg_temp.como((select cliente from c));
select throws_ok($$ select public.mandar_aviso('Hola', 'Un aviso falso para todos.', 'todos') $$, '42501', null,
  'Un cliente no manda avisos masivos');
select throws_ok($$ insert into public.notifications (user_id, category, type, data) values ((select otro from c), 'sistema', 'aviso', '{"titulo": "Falso"}') $$,
  '42501', null, 'Nadie crea notificaciones a otra persona');
select throws_ok($$ select public.cambiar_interruptor('reservas', false, 'Quiero apagarlo') $$, '42501', null,
  'Un cliente no apaga funciones');
select throws_ok($$ select public.cambiar_limite('reembolso_dueno', 1, 'Quiero cambiarlo') $$, '42501', null,
  'Un cliente no cambia límites');
select throws_ok($$ select * from public.bitacora() $$, '42501', null, 'Un cliente no lee la bitácora');
select throws_ok($$ select * from public.intentos_contacto() $$, '42501', null, 'Un cliente no ve los intentos de contacto');
select throws_ok($$ select * from public.casos_lista() $$, '42501', null, 'Un cliente no ve los casos de soporte');
select throws_ok($$ select public.agregar_nota('provider', gen_random_uuid(), 'Nota inventada') $$, '42501', null,
  'Un cliente no escribe notas internas');
select throws_ok($$ select * from public.notas_internas('provider', gen_random_uuid()) $$, '42501', null,
  'Ni las lee');

-- Límite de 10 reportes al día por persona.
reset role;
create temp table objetivos as
  select p.id from public.profiles p where p.id <> (select cliente from c) order by p.id limit 11;
grant select on objetivos to authenticated;
set local role authenticated;
select pg_temp.como((select cliente from c));
select lives_ok($$ select public.reportar('perfil', id, 'spam') from (select id from objetivos limit 10) x $$,
  'Una persona puede mandar hasta 10 reportes en un día');
select throws_ok($$ select public.reportar('perfil', (select id from objetivos offset 10 limit 1), 'spam') $$,
  'P0001', 'Ya mandaste muchos reportes hoy. Inténtalo mañana.', 'El reporte 11 del día se rechaza');
select throws_ok($$ select public.reportar('perfil', gen_random_uuid(), 'spam') $$,
  '22023', 'No encontramos lo que quieres reportar', 'No se reporta algo que no existe');
select throws_ok($$ select public.reportar('perfil', (select otro from c), 'insulto') $$,
  '22023', 'Elige el motivo del reporte', 'Solo los motivos de la lista');

-- =========================================================== El equipo no se da roles a sí mismo
select pg_temp.como((select dueno from c));
select throws_ok($$ select public.cambiar_roles((select dueno from c), array['soporte']) $$, null, null,
  'Un dueño no se cambia el rol a sí mismo desde la app');
select throws_ok($$ select public.invitar_al_equipo('nuevo-dueno@ejemplo.test', 'Nuevo', array['dueno'], false) $$, null, null,
  'Ni invita a otro dueño');

-- Sin los dos pasos (aal1) el dueño no tiene ningún permiso.
select set_config('request.jwt.claims', json_build_object('sub', (select dueno from c), 'role', 'authenticated', 'aal', 'aal1')::text, true);
select throws_ok($$ select * from public.bitacora() $$, 'ER2FA', null, 'Sin el código de dos pasos, ni un dueño lee la bitácora');
select throws_ok($$ select public.mandar_aviso('Hola', 'Un aviso sin dos pasos.', 'todos') $$, 'ER2FA', null,
  'Ni manda avisos');
-- Con dos pasos pero sin código reciente, lo delicado se vuelve a pedir.
select set_config('request.jwt.claims', json_build_object('sub', (select dueno from c), 'role', 'authenticated', 'aal', 'aal2',
  'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now() - interval '2 hours')::bigint)))::text, true);
select throws_ok($$ select public.cambiar_interruptor('chat', false, 'Prueba de código viejo') $$, 'ER2FA', null,
  'Apagar una función pide el código reciente');
select throws_ok($$ select public.mandar_aviso('Hola', 'Un aviso con código viejo.', 'todos') $$, 'ER2FA', null,
  'Mandar un aviso también');
select throws_ok($$ select public.cambiar_limite('reembolso_dueno', 6000, 'Prueba de código viejo') $$, 'ER2FA', null,
  'Y cambiar un límite');
select lives_ok($$ select * from public.bitacora() $$, 'Leer la bitácora no pide el código reciente');

select * from finish();
rollback;
