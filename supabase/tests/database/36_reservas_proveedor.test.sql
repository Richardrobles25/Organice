-- Bloque B3 · Reservas del proveedor: lista, detalle con anti-fuga, modificar con aprobación del
-- cliente, cancelar con y sin multa, calificar al cliente a ciegas y responder reseñas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('b3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'b3cliente' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select
  '40000000-0000-4000-8000-000000000024'::uuid as servicio,
  (select sh.id from public.shifts sh join public.services s on s.provider_id = sh.provider_id
   where s.id = '40000000-0000-4000-8000-000000000024' order by sh.start_time limit 1) as turno,
  (select p.owner_id from public.providers p join public.services s on s.provider_id = p.id
   where s.id = '40000000-0000-4000-8000-000000000024') as dueno,
  pg_temp.cuenta(1) as cliente, pg_temp.cuenta(2) as otro;
alter table d add column ajeno uuid;
update d set ajeno = (select owner_id from public.providers where owner_id <> d.dueno and status = 'aprobado' limit 1);
insert into public.profiles (id, full_name, last_name, phone) values ((select cliente from d), 'Ana', 'García', '3110001122')
on conflict (id) do update set full_name = 'Ana', last_name = 'García', phone = '3110001122';
create temp table r (nombre text, datos jsonb);
grant select on d to authenticated, service_role;
grant select, insert on r to authenticated, service_role;
create function pg_temp.reserva(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
set local role authenticated;

-- El cliente aparta dos fechas lejanas (una para cancelar y otra para el resto de las pruebas).
select pg_temp.como((select cliente from d));
insert into r select 'a', public.create_booking((select servicio from d), array[current_date + 700], (select turno from d), 40, 'Pista al fondo', null, null, 'oxxo');
insert into r select 'b', public.create_booking((select servicio from d), array[current_date + 701], (select turno from d), 40, null, null, null, 'oxxo');

-- ---------- Lista y detalle (RF-069, RF-071)
select pg_temp.como((select dueno from d));
select ok((select count(*) from public.reservas_proveedor() where id in (pg_temp.reserva('a'), pg_temp.reserva('b'))) = 2,
  'El proveedor ve las reservas de su negocio');
select is((select cliente from public.reservas_proveedor() where id = pg_temp.reserva('a')), 'Ana G.',
  'Del cliente ve el nombre y la inicial del apellido');
select is((public.reserva_proveedor(pg_temp.reserva('a')) -> 'cliente' ->> 'telefono'), null,
  'Sin anticipo pagado no ve el teléfono del cliente');
select is((public.reserva_proveedor(pg_temp.reserva('a')) -> 'cliente' ->> 'correo'), null,
  'Ni su correo');
select pg_temp.como((select ajeno from d));
select is((select count(*)::int from public.reservas_proveedor() where id = pg_temp.reserva('a')), 0,
  'Otro proveedor no ve esas reservas');
select throws_ok($$ select public.reserva_proveedor(pg_temp.reserva('a')) $$, 'ORNFD', null,
  'Ni abre su detalle');
select pg_temp.como((select cliente from d));
select throws_ok($$ select public.reserva_proveedor(pg_temp.reserva('a')) $$, 'ORNFD', null,
  'El cliente no usa la vista del proveedor');

-- Llega el anticipo.
reset role; set local role service_role;
select public.confirm_booking(array[pg_temp.reserva('a'), pg_temp.reserva('b')], 'pago_anticipo');
reset role; set local role authenticated;
select pg_temp.como((select dueno from d));
select is((public.reserva_proveedor(pg_temp.reserva('a')) -> 'cliente' ->> 'telefono'), '3110001122',
  'Con el anticipo pagado ya ve el teléfono');
select isnt((public.reserva_proveedor(pg_temp.reserva('a')) ->> 'sinMultaHasta'), null,
  'Sabe hasta cuándo puede cancelar sin multa');
select is((public.reserva_proveedor(pg_temp.reserva('a')) ->> 'recibes')::numeric,
  (public.reserva_proveedor(pg_temp.reserva('a')) ->> 'total')::numeric - (public.reserva_proveedor(pg_temp.reserva('a')) ->> 'comision')::numeric,
  'Ve lo que recibe después de la comisión');

-- ---------- Modificar (RF-072)
select is((public.modificar_reserva(pg_temp.reserva('b'), null, 'Llegan a las 18:00') ->> 'notas'), 'Llegan a las 18:00',
  'Las notas se guardan al momento');
select lives_ok($$ select public.modificar_reserva(pg_temp.reserva('b'), 45, null) $$,
  'Propone cambiar los invitados');
select is((public.reserva_proveedor(pg_temp.reserva('b')) ->> 'invitados')::int, 40,
  'Los invitados no cambian hasta que el cliente acepte');
select throws_ok($$ select public.modificar_reserva(pg_temp.reserva('b'), 50, null) $$, 'ORNAL', null,
  'No se propone otro cambio mientras hay uno esperando');
select throws_ok($$ select public.modificar_reserva(pg_temp.reserva('b'), 0, null) $$, 'ORINV', null,
  'No acepta un número de invitados que no cabe');
select throws_ok($$ select public.responder_cambio(
  (select id from public.booking_changes where booking_id = pg_temp.reserva('b') and status = 'solicitado'), true) $$,
  'ORNFD', null, 'El proveedor no se aprueba su propio cambio');
select pg_temp.como((select cliente from d));
select is((select cambio_pendiente ->> 'pedidoPor' from public.mis_reservas() where id = pg_temp.reserva('b')), 'proveedor',
  'El cliente ve el cambio que le propone el proveedor');
select lives_ok($$ select public.responder_cambio(
  (select id from public.booking_changes where booking_id = pg_temp.reserva('b') and status = 'solicitado'), true) $$,
  'El cliente acepta el cambio');
select is((select invitados from public.mis_reservas() where id = pg_temp.reserva('b')), 45,
  'Aceptado, la reserva queda con los invitados nuevos');

-- ---------- Cancelar (RF-070, RF-121)
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.cancel_booking(pg_temp.reserva('a'), null) $$, 'ORINV', null,
  'El proveedor tiene que dar el motivo');
select is((public.cancel_booking(pg_temp.reserva('a'), 'Se descompuso el aire') ->> 'penalty')::boolean, false,
  'Dentro de sus 24 horas cancela sin multa');
select is((public.reserva_proveedor(pg_temp.reserva('a')) ->> 'multa'), null,
  'Y no se registra multa');
reset role;
create temp table r2 as select deposit_amount as anticipo from public.bookings where id = pg_temp.reserva('b');
grant select on r2 to authenticated;
update public.bookings set provider_free_cancel_until = now() - interval '1 hour' where id = pg_temp.reserva('b');
set local role authenticated;
select pg_temp.como((select dueno from d));
select is((public.cancel_booking(pg_temp.reserva('b'), 'No tengo la fecha') ->> 'refundAmount')::numeric,
  (select anticipo from r2),
  'Si cancela el proveedor, el cliente recibe todo lo que pagó');
select isnt((public.reserva_proveedor(pg_temp.reserva('b')) -> 'multa'), null,
  'Después de las 24 horas queda la multa para Finanzas');
select is((public.reserva_proveedor(pg_temp.reserva('b')) -> 'multa' ->> 'monto')::numeric,
  round((public.reserva_proveedor(pg_temp.reserva('b')) ->> 'total')::numeric * 0.10, 2),
  'La multa es el 10 % del precio de la reserva');
select is((public.reserva_proveedor(pg_temp.reserva('b')) ->> 'multaPct')::numeric, 0.10,
  'El detalle dice qué porcentaje se cobra de multa');

-- ---------- Calificar al cliente (RF-120)
reset role;
-- Una reserva cuyo evento ya pasó: se completa a mano (las de prueba se apartan a futuro).
update public.bookings set status = 'completada', cancelled_at = null, cancelled_by = null,
  during = tstzrange(now() - interval '3 days', now() - interval '2 days')
where id = pg_temp.reserva('a');
set local role authenticated;
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 6, 5, 5, 5, null) $$, 'ORINV', null,
  'Las estrellas van de 1 a 5');
select lives_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 5, 5, 4, 5, 'Pagó a tiempo, su cel 311 555 1234') $$,
  'Califica al cliente después del evento');
select throws_ok($$ select public.calificar_cliente(pg_temp.reserva('a'), 4, 4, 4, 4, null) $$, 'ORNAL', null,
  'Solo una vez por reserva');
reset role;
select is((select published_at from public.client_reviews where booking_id = pg_temp.reserva('a')), null,
  'A ciegas: no se publica mientras el cliente no califique');
select ok((select comment not like '%555%' from public.client_reviews where booking_id = pg_temp.reserva('a')),
  'El comentario pasa por el filtro de contacto');
set local role authenticated;
select pg_temp.como((select cliente from d));
select is((select count(*)::int from public.client_reviews where booking_id = pg_temp.reserva('a')), 0,
  'El cliente no lee lo que le escribieron');
select throws_ok($$ insert into public.client_reviews (booking_id, rating, payment_punctuality, respect, agreements)
  values (pg_temp.reserva('a'), 5, 5, 5, 5) $$, '42501', null, 'Nadie califica escribiendo directo en la tabla');
-- El cliente deja su reseña: se publican las dos.
insert into public.reviews (booking_id, rating, punctuality, quality, service, value, comment)
values (pg_temp.reserva('a'), 5, 5, 5, 5, 5, 'Todo salió muy bien, gracias por todo.');
reset role;
select ok((select published_at is not null from public.client_reviews where booking_id = pg_temp.reserva('a'))
          and (select published_at is not null from public.reviews where booking_id = pg_temp.reserva('a')),
  'Cuando los dos califican, se publican al mismo tiempo');

-- ---------- Responder reseñas (RF-044)
set local role authenticated;
select pg_temp.como((select dueno from d));
select is((public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), 'Gracias, Ana') ->> 'respuesta'),
  'Gracias, Ana', 'El proveedor responde la reseña');
reset role;
update public.reviews set replied_at = now() - interval '25 hours' where booking_id = pg_temp.reserva('a');
set local role authenticated;
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), 'Otra') $$,
  'ORNAL', null, 'Después de 24 horas ya no se edita la respuesta');
select pg_temp.como((select ajeno from d));
select throws_ok($$ select public.responder_resena((select id from public.reviews where booking_id = pg_temp.reserva('a')), 'Hola') $$,
  'ORNFD', null, 'Otro proveedor no responde reseñas ajenas');

select * from finish();
rollback;
