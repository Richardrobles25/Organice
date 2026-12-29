-- RF-063 · Paquetes: dos servicios del mismo negocio en una sola reserva, con descuento, los dos
-- calendarios ocupados, y cancelación y cambio de fecha completos.
-- Servicios 9 y 10 de los datos de prueba (Banquetes Doña Chuy).
begin;
create extension if not exists pgtap with schema extensions;
select plan(42);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', ('bb000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'paq' || n || '@ejemplo.test', now(), now(), now()) returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select a.id as uno, b.id as dos, p.id as negocio, p.owner_id as dueno,
  a.name as nombre_uno, b.name as nombre_dos, pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis,
  (select id from public.shifts where provider_id = p.id order by start_time limit 1) as turno,
  '40000000-0000-4000-8000-000000000001'::uuid as ajeno, current_date + 1000 as dia
from public.services a join public.providers p on p.id = a.provider_id, public.services b
where a.id = '40000000-0000-4000-8000-000000000009' and b.id = '40000000-0000-4000-8000-000000000010';
create temp table r (nombre text primary key, datos jsonb);
grant select on d to authenticated, anon;
grant select, insert, update on r to authenticated;
-- En los datos de prueba los dos usan el mismo equipo; cada uno recibe el suyo más abajo.
update public.services set requires_deposit = false, deposit_pct = 30, capacity_max = null, multi_day_max = 1
from d where id in (d.uno, d.dos);
create function pg_temp.res(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
create function pg_temp.apartar(desde date, paquete uuid[] default null, dias int default 1, invitados int default 50)
returns jsonb language sql as $$
  select public.create_booking(d.uno, array[desde], d.turno, invitados, p_days => dias, p_package => paquete) from d
$$;
create function pg_temp.precio(s uuid, inv int default 50) returns numeric language sql security definer as $$
  select round(private.precio_reserva(s, d.dia, d.turno, inv), 2) from d
$$;
create function pg_temp.ocupados(b uuid) returns int language sql security definer as $$
  select count(*)::int from public.resource_slots where booking_id = b
$$;

-- =========================================================== Sin paquete armado
select isnt((select uno from d), null, 'Hay datos de prueba');
select hasnt_column('public', 'prices', 'early_discount_pct', 'Ya no existe el descuento por anticipación');
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select pg_temp.apartar((select dia from d), array[(select dos from d)]) $$, 'ORNAL', null,
  'Solo se juntan servicios que el proveedor puso en paquete');
reset role;
insert into public.service_combos (provider_id, service_a, service_b, discount_pct) select negocio, least(uno, dos), greatest(uno, dos), 10 from d;

-- =========================================================== Ver las opciones
select is((select count(*)::int from public.opciones_paquete((select uno from d), (select dia from d), (select turno from d), 50)), 0,
  'Si los dos usan el mismo equipo, no se ofrecen juntos');
delete from public.service_resources sr using d where sr.service_id in (d.uno, d.dos);
with n as (insert into public.resources (provider_id, name) select negocio, x from d, (values ('Equipo uno'), ('Equipo dos')) v(x) returning id, name)
insert into public.service_resources (service_id, resource_id) select case n.name when 'Equipo uno' then d.uno else d.dos end, n.id from n, d;
set local role anon;
select pg_temp.como(null);
select is((select servicio from public.opciones_paquete((select uno from d), (select dia from d), (select turno from d), 50)), (select dos from d),
  'Sin sesión se ve con qué se puede juntar');
select is((select descuento from public.opciones_paquete((select dos from d), (select dia from d), (select turno from d), 50)), 10,
  'El par se ve desde los dos servicios');
select is((select precio from public.opciones_paquete((select uno from d), (select dia from d), (select turno from d), 50)),
  (select pg_temp.precio(dos) from d), 'Con su precio de ese día, sin descuento');
select is((select libre from public.opciones_paquete((select uno from d), (select dia from d), (select turno from d), 50)), true, 'Y si está libre');

-- =========================================================== Apartar
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select pg_temp.apartar((select dia from d), array[(select ajeno from d)]) $$, 'ORNAL', null, 'Nunca un servicio de otro negocio');
select throws_ok($$ select pg_temp.apartar((select dia from d), array[(select uno from d)]) $$, 'ORNAL', null, 'Ni el mismo servicio dos veces');
select throws_ok($$ select public.create_booking((select uno from d), array[(select dia from d), (select dia + 1 from d)], (select turno from d), 50,
  p_package => array[(select dos from d)]) $$, 'ORINV', null, 'Un paquete es para una sola fecha');
insert into r values ('ana', pg_temp.apartar((select dia from d), array[(select dos from d), (select dos from d)]));
select is(jsonb_array_length((select datos -> 'bookings' from r where nombre = 'ana')), 1, 'Queda una sola reserva');
select is((select (datos ->> 'total')::numeric from r where nombre = 'ana'),
  (select round(pg_temp.precio(uno) * 0.9, 2) + round(pg_temp.precio(dos) * 0.9, 2) from d), 'El total es la suma con 10 % menos');
select is((select (datos ->> 'depositTotal')::numeric from r where nombre = 'ana'),
  (select greatest(500, round((datos ->> 'total')::numeric * 0.3, 2)) from r where nombre = 'ana'), 'Con un solo anticipo');
select is(pg_temp.ocupados(pg_temp.res('ana')), 2, 'Ocupa los dos calendarios');
select is((select servicio from public.mis_reservas() where id = pg_temp.res('ana')), (select nombre_uno || ' con ' || nombre_dos from d),
  'Mis reservas dice todo lo apartado');
select is((select count(*)::int from public.booking_package_items), 1, 'El cliente ve lo que lleva su paquete');
select is((select count(*)::int from public.event_items where booking_id = pg_temp.res('ana')), 1, 'Un solo renglón en el evento');
select throws_ok($$ insert into public.booking_package_items (booking_id, service_id, discount_pct) values (pg_temp.res('ana'), (select ajeno from d), 30) $$,
  '42501', null, 'Nadie lo escribe directo');

-- =========================================================== Nadie más puede apartar ninguno de los dos
select pg_temp.como((select luis from d));
select is((select count(*)::int from public.booking_package_items), 0, 'Otro cliente no ve el paquete');
select throws_ok($$ select pg_temp.apartar((select dia from d)) $$, 'ORTKN', null, 'El principal quedó ocupado');
select throws_ok($$ select public.create_booking((select dos from d), array[(select dia from d)], (select turno from d), 50) $$, 'ORTKN', null, 'Y el otro también');
insert into r values ('luis', public.create_booking((select dos from d), array[(select dia + 10 from d)], (select turno from d), 50));
select is((select (datos ->> 'total')::numeric from r where nombre = 'luis'), (select round(pg_temp.precio(dos), 2) from d), 'Solo, cuesta lo normal');
select pg_temp.como((select ana from d));
select is((select motivo from public.opciones_paquete((select uno from d), (select dia + 10 from d), (select turno from d), 50)), 'Ocupado en esa fecha',
  'Si el otro está ocupado, se avisa');
select throws_ok($$ select pg_temp.apartar((select dia + 10 from d), array[(select dos from d)]) $$, 'ORNAL', null, 'Y no se aparta nada');
select is((select count(*)::int from public.mis_reservas()), 1, 'Todo o nada');

-- =========================================================== El proveedor
select pg_temp.como((select dueno from d));
select is((select servicio from public.reservas_proveedor() where id = pg_temp.res('ana')), (select nombre_uno || ' con ' || nombre_dos from d),
  'El proveedor ve que también apartaron el otro');
select is((public.reserva_proveedor(pg_temp.res('ana')) -> 'paquete' -> 'servicios' -> 0 ->> 'descuento'), '10', 'Y con qué descuento');
select ok((select public.calendario_proveedor(negocio, dia, dia, dos)::text like '%' || pg_temp.res('ana') || '%' from d), 'Sale en el calendario del otro servicio');
-- Cambia el descuento: lo ya apartado conserva el suyo.
reset role;
update public.service_combos set discount_pct = 30 from d where provider_id = d.negocio;
set local role authenticated;
select lives_ok($$ select public.modificar_reserva(pg_temp.res('ana'), 80) $$, 'Puede proponer otro número de invitados');
select is((select (cambio_pendiente ->> 'total')::numeric from (select pg_temp.como((select ana from d))) x, public.mis_reservas() where id = pg_temp.res('ana')),
  (select round(pg_temp.precio(uno, 80) * 0.9, 2) + round(pg_temp.precio(dos, 80) * 0.9, 2) from d), 'El total nuevo suma los dos, con el descuento de cuando apartó');
select pg_temp.como((select ana from d));
select lives_ok($$ select public.responder_cambio((select (cambio_pendiente ->> 'id')::uuid from public.mis_reservas() where id = pg_temp.res('ana')), false) $$, 'El cliente lo rechaza');

-- =========================================================== Cambiar de fecha: se mueve completo
select throws_ok($$ select public.reschedule_booking(pg_temp.res('ana'), (select dia + 10 from d), (select turno from d)) $$, 'ORTKN', null,
  'No se puede mover a un día en que el otro está ocupado');
insert into r select 'cambio', jsonb_build_object('bookings', jsonb_build_array(public.reschedule_booking(pg_temp.res('ana'), dia + 20, turno))) from d;
select pg_temp.como((select dueno from d));
select lives_ok($$ select public.answer_reschedule(pg_temp.res('cambio'), true) $$, 'El proveedor acepta');
select is(pg_temp.ocupados(pg_temp.res('ana')), 2, 'Los dos calendarios se mueven juntos');
select pg_temp.como((select luis from d));
select lives_ok($$ select public.create_booking((select dos from d), array[(select dia from d)], (select turno from d), 50) $$, 'El día anterior quedó libre');

-- =========================================================== Cancelar: se cancela completo
select pg_temp.como((select ana from d));
select lives_ok($$ select public.cancel_booking(pg_temp.res('ana')) $$, 'Se cancela completa');
select is(pg_temp.ocupados(pg_temp.res('ana')), 0, 'Y se liberan los dos calendarios');

-- =========================================================== Capacidad y días
reset role;
update public.services set capacity_max = 60 from d where id = d.dos;
update public.services set multi_day_max = 3, multi_day_discount_pct = 20, multi_day_discount_from = 2 from d where id = d.uno;
set local role authenticated;
select throws_ok($$ select pg_temp.apartar((select dia + 40 from d), array[(select dos from d)], 1, 61) $$, 'ORINV', null, 'Todos deben recibir a esos invitados');
select throws_ok($$ select pg_temp.apartar((select dia + 40 from d), array[(select dos from d)], 2) $$, 'ORINV', null, 'Y rentarse esos días');
reset role;
update public.services set multi_day_max = 2 from d where id = d.dos;
set local role authenticated;
insert into r values ('renta', pg_temp.apartar((select dia + 40 from d), array[(select dos from d)], 2));
reset role;
select is((select total from public.bookings where id = pg_temp.res('renta')),
  (select round(private.total_renta(uno, dia + 40, 2, turno, 50, 20) * 0.7, 2) + round(private.total_renta(dos, dia + 40, 2, turno, 50, 0) * 0.7, 2) from d),
  'Varios días: cada servicio con su descuento por días y luego el del paquete');
select is(has_function_privilege('anon', 'public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb, time)', 'execute'), false,
  'Sin sesión no se aparta');
select * from finish();
rollback;
