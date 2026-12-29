-- RF-067 · Por horas: el proveedor fija cuántas horas renta, desde y hasta qué hora se empieza, el
-- tiempo libre entre eventos y cuántos eventos acepta al día; el cliente elige la hora de inicio.
begin;
create extension if not exists pgtap with schema extensions;
select plan(63);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

-- 1 = dueño, 2 y 3 = clientes.
insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9f670000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'porhoras' || n || '@ejemplo.test', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9f670000-0000-4000-8000-0000000000a1', '9f670000-0000-4000-8000-000000000001', 'Terraza Por Horas', 'terraza-por-horas', 'aprobado', 'America/Mazatlan');
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9f670000-0000-4000-8000-0000000000e1', '9f670000-0000-4000-8000-0000000000a1', 'Mañana', '09:00', '13:00');
insert into public.services (id, provider_id, category_id, name, active, duration_min, requires_deposit, deposit_pct)
select '9f670000-0000-4000-8000-0000000000b1', '9f670000-0000-4000-8000-0000000000a1', c.id, 'Terraza', true, 240, false, 30
from public.categories c where c.slug = 'salones';
insert into public.prices (service_id, unit, amount) values ('9f670000-0000-4000-8000-0000000000b1', 'hora', 500);
insert into public.resources (id, provider_id, name, active) values
  ('9f670000-0000-4000-8000-0000000000c1', '9f670000-0000-4000-8000-0000000000a1', 'Terraza', true);
insert into public.service_resources (service_id, resource_id) values
  ('9f670000-0000-4000-8000-0000000000b1', '9f670000-0000-4000-8000-0000000000c1');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9f670000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.dia(n int default 0) returns date language sql as $$
  select (now() at time zone 'America/Mazatlan')::date + 10 + n
$$;
-- ¿Está libre esa hora de inicio ese día?
create function pg_temp.libre(p_dia date, p_hora text) returns boolean language sql as $$
  select (i ->> 'libre')::boolean from jsonb_array_elements(
    public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', p_dia) -> 'inicios') i where i ->> 'hora' = p_hora
$$;
create function pg_temp.estado(p_dia date) returns text language sql as $$
  select state from public.service_calendar('9f670000-0000-4000-8000-0000000000b1', p_dia, p_dia)
$$;
create function pg_temp.apartar(p_dia date, p_hora text) returns jsonb language sql as $$
  select public.create_booking('9f670000-0000-4000-8000-0000000000b1', array[p_dia], null, 50, p_start => p_hora::time)
$$;
create temp table r (nombre text primary key, datos jsonb);
grant select, insert on r to authenticated;
create function pg_temp.reserva(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
create function pg_temp.inicio(b uuid) returns text language sql security definer as $$
  select to_char(lower(during) at time zone 'America/Mazatlan', 'HH24:MI') from public.bookings where id = b
$$;

set local role authenticated;

-- =========================================================== Antes de fijarlo: horarios fijos
select pg_temp.soy(2);
select is(public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia()), null, 'sin ajustes no es por horas');
select is((select shift_name from public.service_calendar('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia(), pg_temp.dia())),
  'Mañana', 'el calendario sigue con sus horarios fijos');

-- =========================================================== El proveedor lo fija
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00') $$,
  '42501', null, 'otro no lo cambia');
select pg_temp.soy(1);
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '20:00', '08:00') $$,
  '22023', 'La última hora de inicio va después de la primera', 'el rango va en orden');
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00:30', '20:00') $$,
  '22023', 'Las horas van en horas y minutos', 'sin segundos');
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00', 721) $$,
  '22023', null, 'el tiempo entre eventos es de hasta 12 horas');
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00', p_cada => 4) $$,
  '22023', null, 'las horas van cada 5 minutos o más');
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:15', '20:10', 25, p_cada => 45) $$, 'las horas y los minutos que quiera');
select ok(pg_temp.libre(pg_temp.dia(), '08:15') and pg_temp.libre(pg_temp.dia(), '09:00'), 'cada 45: 08:15 y 09:00');
select is(pg_temp.libre(pg_temp.dia(), '08:45'), null, 'y no 08:45');
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '19:30', p_cada => 60) $$, 'ofrece solo cada hora');
select is(jsonb_array_length(public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia()) -> 'inicios'), 12, 'de 08:00 a 19:00: no se pasa de la última');
select is(pg_temp.libre(pg_temp.dia(), '08:30'), null, 'la media hora no se ofrece');
select pg_temp.soy(2);
select throws_ok($$ select pg_temp.apartar(pg_temp.dia(), '08:30') $$, null,
  'Elige una hora de inicio entre las 08:00 y las 19:30, cada hora', 'ni se puede apartar');
select pg_temp.soy(1);
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00') $$, 'lo fija');

-- =========================================================== El cliente ve las horas
select pg_temp.soy(2);
select is(public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia()) - 'inicios',
  '{"horas": 4.00, "desde": "08:00", "hasta": "20:00", "entre": 60, "maximoAlDia": null}'::jsonb, 'trae los ajustes');
select is(jsonb_array_length(public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia()) -> 'inicios'),
  25, 'de 08:00 a 20:00 cada 30 minutos');
select is((public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia()) -> 'inicios' -> 0),
  '{"hora": "08:00", "fin": "12:00", "libre": true}'::jsonb, 'cada hora dice a qué hora termina');
select is((select count(*)::int from public.service_calendar('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia(), pg_temp.dia())),
  1, 'una sola fila por día');
select is((select shift_id from public.service_calendar('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia(), pg_temp.dia())),
  null, 'sin turno');
select is(pg_temp.estado(pg_temp.dia()), 'libre', 'libre');

-- =========================================================== Aparta a una hora
select throws_ok($$ select pg_temp.apartar(pg_temp.dia(), '10:15') $$, 'ORINV',
  'Elige una hora de inicio entre las 08:00 y las 20:00, cada 30 minutos', 'solo horas de la lista');
select throws_ok($$ select pg_temp.apartar(pg_temp.dia(), '21:00') $$, 'ORINV', null, 'ni fuera del rango');
select throws_ok($$ select public.create_booking('9f670000-0000-4000-8000-0000000000b1', array[pg_temp.dia()], null, 50, p_start => '10:00', p_days => 2) $$,
  'ORINV', null, 'por horas se aparta un solo día');
insert into r select 'primera', pg_temp.apartar(pg_temp.dia(), '10:00');
select is((select datos -> 'bookings' -> 0 ->> 'start' from r where nombre = 'primera'), '10:00', 'empieza a las 10:00');
select is((select datos -> 'bookings' -> 0 ->> 'end' from r where nombre = 'primera'), '14:00', 'termina sola a las 14:00');
select is((select datos -> 'bookings' -> 0 ->> 'shiftId' from r where nombre = 'primera'), null, 'no lleva turno');
select is((select (datos ->> 'total')::numeric from r where nombre = 'primera'), 2000.00, 'cobra las 4 horas');

-- Con 1 hora libre después, nadie empieza antes de las 15:00 ni se encima antes de las 10:00.
select is(pg_temp.libre(pg_temp.dia(), '08:00'), false, 'antes no cabe (terminaría encima)');
select is(pg_temp.libre(pg_temp.dia(), '14:30'), false, 'dentro del tiempo libre no');
select is(pg_temp.libre(pg_temp.dia(), '15:00'), true, 'después del tiempo libre sí');
select is(pg_temp.estado(pg_temp.dia()), 'libre', 'el día sigue libre: quedan horas');
select pg_temp.soy(3);
select throws_ok($$ select pg_temp.apartar(pg_temp.dia(), '12:00') $$, 'ORTKN',
  'El ' || to_char(pg_temp.dia(), 'DD/MM/YYYY') || ' a las 12:00 ya está ocupado', 'no se aparta encima');
insert into r select 'tarde', pg_temp.apartar(pg_temp.dia(), '16:00');
select is(pg_temp.inicio(pg_temp.reserva('tarde')), '16:00', 'otro cliente aparta en la tarde');

-- =========================================================== Cambiar de hora
select pg_temp.soy(2);
select throws_ok(format($$ select public.reschedule_booking(%L, %L, null, p_start => '10:00') $$, pg_temp.reserva('primera'), pg_temp.dia()),
  'ORINV', 'Esa es la fecha y hora que ya tienes', 'la misma no');
select throws_ok(format($$ select public.reschedule_booking(%L, %L, null, p_start => '15:00') $$, pg_temp.reserva('primera'), pg_temp.dia()),
  'ORTKN', 'Esa hora ya está ocupada', 'no encima de otra');
select is(public.reschedule_booking(pg_temp.reserva('primera'), pg_temp.dia(), null, p_start => '08:00') ->> 'start',
  '08:00', 'pide moverla a las 08:00 (se encima con ella misma, y vale)');
select pg_temp.soy(1);
select is(public.answer_reschedule((select id from public.booking_changes where booking_id = pg_temp.reserva('primera')), true) ->> 'start',
  '08:00', 'el proveedor acepta');
select is(pg_temp.inicio(pg_temp.reserva('primera')), '08:00', 'ya empieza a las 08:00');
select pg_temp.soy(2);
select is(pg_temp.libre(pg_temp.dia(), '10:30'), false, 'ahora el tiempo libre llega a las 13:00');

-- =========================================================== Un evento al día
select pg_temp.soy(1);
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00', 0, 1) $$, 'solo uno al día');
select pg_temp.soy(2);
insert into r select 'unico', pg_temp.apartar(pg_temp.dia(7), '12:00');
select is(pg_temp.libre(pg_temp.dia(7), '18:00'), false, 'ese día ya no queda nada');
select is(pg_temp.estado(pg_temp.dia(7)), 'ocupado', 'el día se ve ocupado');
select is(pg_temp.libre(pg_temp.dia(8), '08:00'), true, 'el día siguiente sigue libre');

-- =========================================================== Hasta dos eventos al día
select pg_temp.soy(1);
select throws_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00', 0, 0) $$, '22023', null, 'el máximo va de 1 a 50');
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', '08:00', '20:00', 0, 2) $$, 'hasta dos al día');
select pg_temp.soy(2);
select is((public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia(9)) ->> 'maximoAlDia')::int, 2, 'el cliente ve el máximo');
insert into r select 'uno', pg_temp.apartar(pg_temp.dia(9), '08:00');
select is(pg_temp.libre(pg_temp.dia(9), '12:00'), true, 'con uno todavía cabe otro');
select is(pg_temp.estado(pg_temp.dia(9)), 'libre', 'y el día se ve libre');
insert into r select 'dos', pg_temp.apartar(pg_temp.dia(9), '20:00');
select is(pg_temp.libre(pg_temp.dia(9), '14:00'), false, 'con dos ya no se ofrece ni una hora vacía');
select is(pg_temp.estado(pg_temp.dia(9)), 'ocupado', 'el día se ve ocupado');
select throws_ok($$ select pg_temp.apartar(pg_temp.dia(9), '14:00') $$, 'ORTKN', null, 'ni se puede apartar');
select is(pg_temp.libre(pg_temp.dia(10), '08:00'), true, 'el que termina en la madrugada no cuenta al día siguiente');
select lives_ok($$ select public.reschedule_booking(pg_temp.reserva('dos'), pg_temp.dia(9), null, null, '14:00') $$,
  'una de las dos sí cambia de hora: no se cuenta a sí misma');
select pg_temp.soy(1);
select is(public.answer_reschedule((select id from public.booking_changes where booking_id = pg_temp.reserva('dos')), true) ->> 'start',
  '14:00', 'y el proveedor la acepta');
select pg_temp.soy(2);
select is(pg_temp.libre(pg_temp.dia(9), '20:00'), false, 'el día sigue lleno');

-- =========================================================== Precio con otros cobros
select pg_temp.soy(1);
select lives_ok($$ select public.fijar_por_horas('9f670000-0000-4000-8000-0000000000b1', null, null) $$, 'quitarlo vuelve a sus horarios');
select pg_temp.soy(2);
select is(public.horas_inicio('9f670000-0000-4000-8000-0000000000b1', pg_temp.dia(14)), null, 'ya no es por horas');
select is(pg_temp.inicio(pg_temp.reserva('tarde')), '16:00', 'las reservas hechas no cambian');

-- =========================================================== Permisos
reset role;
select ok(has_function_privilege('anon', 'public.horas_inicio(uuid, date)', 'execute'), 'cualquiera ve las horas');
select ok(has_column_privilege('authenticated', 'public.services', 'hourly_max_per_day', 'select'), 'el editor lee los ajustes');
select ok(not has_function_privilege('anon', 'public.fijar_por_horas(uuid, time, time, int, int, int)', 'execute'), 'sin sesión no se fija');
select ok(not has_function_privilege('authenticated', 'private.hora_libre(uuid, date, time, uuid)', 'execute'), 'los ayudantes son privados');

select * from finish();
rollback;
