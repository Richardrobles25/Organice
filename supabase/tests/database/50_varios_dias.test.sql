-- RF-126 · Rentar varios días seguidos: una sola reserva, con las noches ocupadas, descuento, anticipo
-- y saldo únicos, y cancelación y cambio de fecha completos.
-- Servicio 6 de los datos de prueba (Hacienda Los Arcos): 1 recurso, sin anticipo exigido, 40 %.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql
as 'select p_day <> current_date + 1200';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('ba000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'dias' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select s.id as salon, p.id as negocio, p.owner_id as dueno, p.time_zone as zona,
  pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis,
  (select id from public.shifts where provider_id = p.id order by start_time limit 1) as primero,
  (select id from public.shifts where provider_id = p.id order by start_time desc limit 1) as ultimo,
  current_date + 1000 as dia
from public.services s join public.providers p on p.id = s.provider_id
where s.id = '40000000-0000-4000-8000-000000000006';
create temp table r (nombre text primary key, datos jsonb);
grant select on d to authenticated, anon, service_role;
grant select, insert, update on r to authenticated, anon, service_role;
create function pg_temp.res(n text) returns uuid language sql as $$
  select coalesce(datos -> 'bookings' -> 0 ->> 'id', datos ->> 'id')::uuid from r where nombre = n
$$;
create function pg_temp.apartar(desde date, dias int, turno uuid default null) returns jsonb language sql as $$
  select public.create_booking(d.salon, array[desde], coalesce(turno, d.primero), 50, p_days => dias) from d
$$;
-- Suma de los días sin descuento.
create function pg_temp.suma(desde date, dias int) returns numeric language sql security definer as $$
  select sum(round(private.precio_reserva(d.salon, desde + n, d.primero, 50), 2)) from d, generate_series(0, dias - 1) n
$$;

-- =========================================================== El proveedor lo configura
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select pg_temp.apartar((select dia from d), 2) $$, 'ORINV', 'Este servicio se renta un solo día',
  'Sin configurarlo, se renta un solo día');
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 5) $$, '42501', null,
  'Solo el dueño del servicio lo cambia');
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 31) $$, '22023', null, 'Máximo 30 días');
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 0) $$, '22023', null, 'Mínimo 1 día');
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 5, 60, 3) $$, '22023',
  'El descuento va de 1 % a 50 %', 'El descuento tiene tope');
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 5, 10, 6) $$, '22023',
  'El descuento empieza entre 2 y 5 días', 'El descuento empieza dentro del máximo');
select throws_ok($$ select public.fijar_varios_dias((select salon from d), 5, 10, null) $$, '22023', null,
  'Con descuento hay que decir desde cuántos días');
select lives_ok($$ select public.fijar_varios_dias((select salon from d), 5, 10, 3) $$, 'Hasta 5 días, 10 % desde 3');
select throws_ok($$ update public.services set multi_day_max = 30 where id = (select salon from d) $$, '42501', null,
  'La tabla no se cambia directo');
select pg_temp.como(null);
set local role anon;
select is((select multi_day_max from public.services where id = (select salon from d)), 5, 'Cualquiera ve hasta cuántos días');

-- =========================================================== Cotizar
select is((select count(*)::int from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50)), 5,
  'Sin sesión se cotiza: una opción por cada cantidad de días');
select is((select total from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50) where dias = 2),
  (select pg_temp.suma(dia, 2) from d), 'Dos días: la suma, sin descuento');
select is((select total from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50) where dias = 3),
  (select round(pg_temp.suma(dia, 3) * 0.9, 2) from d), 'Tres días: la suma menos 10 %');
select is((select descuento_pct from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50) where dias = 3), 10,
  'Y dice qué descuento aplicó');
select is((select hasta from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50) where dias = 3),
  (select dia + 2 from d), 'Y cuál es el último día');

-- =========================================================== Apartar
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select pg_temp.apartar((select dia from d), 6) $$, 'ORINV', 'Este servicio se renta hasta 5 días seguidos',
  'No más días de los que permite');
select throws_ok($$ select pg_temp.apartar((select dia from d), 0) $$, 'ORINV', null, 'Ni cero días');
select throws_ok($$ select public.create_booking((select salon from d), array[(select dia from d), (select dia + 1 from d)],
  (select primero from d), 50, p_days => 2) $$, 'ORINV', null, 'Una sola renta de varios días a la vez');
select throws_ok($$ select pg_temp.apartar(current_date + 1199, 3) $$, 'ORINV', null, 'Todos los días deben estar abiertos');
insert into r values ('ana', pg_temp.apartar((select dia from d), 3));
select is(jsonb_array_length((select datos -> 'bookings' from r where nombre = 'ana')), 1, 'Tres días: una sola reserva');
select is((select (datos ->> 'total')::numeric from r where nombre = 'ana'), (select round(pg_temp.suma(dia, 3) * 0.9, 2) from d),
  'Con el total ya con descuento');
select is((select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric from r where nombre = 'ana'),
  (select round(round(pg_temp.suma(dia, 3) * 0.9, 2) * 0.4, 2) from d), 'Y un solo anticipo sobre ese total');
select is((select datos -> 'bookings' -> 0 ->> 'days' from r where nombre = 'ana'), '3', 'La reserva dice cuántos días son');
select is((select dias from public.mis_reservas() where id = pg_temp.res('ana')), 3, 'Mis reservas también');
select is((select (m.inicio at time zone d.zona)::date || ' ' || m.dia from public.mis_reservas() m, d where id = pg_temp.res('ana')),
  (select dia || ' ' || dia from d), 'Empieza el primer día');
select ok((select fin > (d.dia + 2)::timestamp at time zone d.zona from public.mis_reservas(), d where id = pg_temp.res('ana')),
  'Y termina el último');
select is((select count(*)::int from public.event_items where booking_id = pg_temp.res('ana')), 1, 'Un solo renglón en el evento');

-- =========================================================== Queda ocupado todo el tiempo
select pg_temp.como((select luis from d));
select throws_ok($$ select pg_temp.apartar((select dia + 1 from d), 1, (select ultimo from d)) $$, 'ORTKN', null,
  'Nadie aparta la noche de en medio');
select throws_ok($$ select pg_temp.apartar((select dia - 1 from d), 2) $$, 'ORTKN', null, 'Ni una renta que se encima');
select is((select count(*)::int from public.mis_reservas()), 0, 'Todo o nada: no queda ningún día apartado');
select is((select count(*)::int from public.service_calendar((select salon from d), (select dia + 1 from d), (select dia + 1 from d)) where state = 'libre'), 0,
  'El calendario marca ocupado el día de en medio');
select is((select max(dias) from public.opciones_renta((select salon from d), (select dia - 2 from d), (select primero from d), 50)), 2,
  'Antes de una renta solo se ofrecen los días que caben');
select is((select libre from public.opciones_renta((select salon from d), (select dia from d), (select primero from d), 50)), false,
  'Y en un día ocupado avisa que no está libre');

-- Un cierre del proveedor en medio de la renta también la impide.
reset role;
insert into public.availability (resource_id, from_date, to_date, shift_id)
select sr.resource_id, d.dia + 21, d.dia + 21, d.ultimo from public.service_resources sr, d where sr.service_id = d.salon;
set local role authenticated;
select throws_ok($$ select pg_temp.apartar((select dia + 20 from d), 3) $$, 'ORTKN', null,
  'Una noche bloqueada en medio impide la renta');
select lives_ok($$ insert into r values ('luis', pg_temp.apartar((select dia + 30 from d), 2)) $$, 'Otros días sí se apartan');

-- =========================================================== Cambiar de fecha completa
reset role;
update public.bookings set status = 'anticipo_pagado', deposit_paid_at = now(), deposit_due_at = null
where id in (pg_temp.res('ana'), pg_temp.res('luis'));
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select public.reschedule_booking(pg_temp.res('ana'), (select dia + 28 from d), (select primero from d)) $$, 'ORTKN',
  'Alguno de esos días ya está ocupado', 'Se revisan todos los días, no solo el primero');
insert into r values ('cambio', public.reschedule_booking(pg_temp.res('ana'), (select dia + 1 from d), (select primero from d)));
select is((select datos ->> 'status' from r where nombre = 'cambio'), 'solicitado', 'Se puede recorrer un día aunque se encime consigo misma');
select pg_temp.como((select dueno from d));
select lives_ok($$ select public.answer_reschedule((select (datos ->> 'id')::uuid from r where nombre = 'cambio'), true) $$, 'El proveedor acepta');
select is((select dia || ' ' || dias from public.reservas_proveedor() where id = pg_temp.res('ana')), (select (dia + 1) || ' 3' from d),
  'Se mueven los tres días');
select is((select count(*)::int from public.service_calendar((select salon from d), (select dia + 3 from d), (select dia + 3 from d)) where state = 'libre' and shift_id = (select primero from d)), 0,
  'El nuevo último día queda ocupado');
select ok((select count(*) > 0 from public.service_calendar((select salon from d), (select dia from d), (select dia from d)) where state = 'libre' and shift_id = (select primero from d)),
  'Y el que se dejó, libre');
select is((public.reserva_proveedor(pg_temp.res('ana')) ->> 'dias')::int, 3, 'El detalle del proveedor dice los días');
select is((select total from public.mis_reservas() limit 1), null, 'El proveedor no tiene reservas de cliente');

-- Cambiar invitados conserva los días y el descuento (aquí el precio no depende de los invitados).
select lives_ok($$ select public.modificar_reserva(pg_temp.res('ana'), 60, null) $$, 'El proveedor propone otro número de invitados');

-- Cambiar la configuración no toca lo ya apartado.
select public.fijar_varios_dias((select salon from d), 1);
select is((select multi_day_discount_pct from public.services where id = (select salon from d)), null, 'De un solo día no guarda descuento');
select is((select dias from public.reservas_proveedor() where id = pg_temp.res('ana')), 3, 'Lo apartado sigue igual');

-- =========================================================== Cancelar completa
select pg_temp.como((select luis from d));
select is((public.cancel_booking(pg_temp.res('luis'), 'Se pospuso la expo') ->> 'refundAmount')::numeric,
  (select (datos -> 'bookings' -> 0 ->> 'depositAmount')::numeric from r where nombre = 'luis'), 'Se cancela completa y devuelve su anticipo');
select is((select count(*)::int from public.service_calendar((select salon from d), (select dia + 30 from d), (select dia + 31 from d)) where state = 'ocupado'), 0,
  'Y libera todos los días');

-- Evento de último momento: se paga todo al apartar (regla P05).
set local role anon;
select pg_temp.como(null);
select ok((select bool_and(anticipo = total) from public.opciones_renta((select salon from d), current_date + 1, (select primero from d), 50)),
  'Si ya pasó el plazo del saldo, la cotización pide el total');

select * from finish();
rollback;
