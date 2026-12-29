-- RF-064, RF-067: el calendario de quien vende por hora.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9f600000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'agendahoras' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 2) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9f600000-0000-4000-8000-0000000000a1', '9f600000-0000-4000-8000-000000000001', 'Mariachi Horas', 'mariachi-horas', 'aprobado', 'America/Mazatlan');
delete from public.shifts where provider_id = '9f600000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9f600000-0000-4000-8000-0000000000e1', '9f600000-0000-4000-8000-0000000000a1', 'Mañana', '09:00', '13:00'),
  ('9f600000-0000-4000-8000-0000000000e2', '9f600000-0000-4000-8000-0000000000a1', 'Noche', '19:00', '23:00');
insert into public.services (id, provider_id, category_id, name, active, duration_min, requires_deposit)
select ('9f600000-0000-4000-8000-0000000000b' || n)::uuid, '9f600000-0000-4000-8000-0000000000a1', c.id, 'Servicio ' || n, true, 120, false
from public.categories c, generate_series(1, 2) n where c.slug = 'salones';
insert into public.prices (service_id, unit, amount) values
  ('9f600000-0000-4000-8000-0000000000b1', 'hora', 500), ('9f600000-0000-4000-8000-0000000000b2', 'fijo', 9000);
insert into public.resources (id, provider_id, name)
select ('9f600000-0000-4000-8000-0000000000c' || n)::uuid, '9f600000-0000-4000-8000-0000000000a1', 'Espacio ' || n from generate_series(1, 2) n;
insert into public.service_resources (service_id, resource_id)
select ('9f600000-0000-4000-8000-0000000000b' || n)::uuid, ('9f600000-0000-4000-8000-0000000000c' || n)::uuid from generate_series(1, 2) n;

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9f600000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.dia(n int default 0) returns date language sql as $$
  select (now() at time zone 'America/Mazatlan')::date + 10 + n
$$;
create function pg_temp.agenda(n int, p_servicio uuid default '9f600000-0000-4000-8000-0000000000b1') returns jsonb language sql as $$
  select public.agenda_por_horas('9f600000-0000-4000-8000-0000000000a1', pg_temp.dia(n), pg_temp.dia(n), p_servicio)
$$;
create function pg_temp.ventanas(n int) returns text language sql as $$
  select string_agg((v ->> 'desde') || '-' || (v ->> 'hasta'), ', ' order by v ->> 'desde')
  from jsonb_array_elements(pg_temp.agenda(n) #> '{dias,0,ventanas}') v
$$;
-- Las horas que ve el cliente, contadas dentro y fuera de las ventanas del proveedor.
create function pg_temp.iguales(n int) returns boolean language sql as $$
  select bool_and((i ->> 'libre')::boolean = exists (
    select 1 from jsonb_array_elements(pg_temp.agenda(n) #> '{dias,0,ventanas}') v
    where i ->> 'hora' between v ->> 'desde' and v ->> 'hasta'))
  from jsonb_array_elements(public.horas_inicio('9f600000-0000-4000-8000-0000000000b1', pg_temp.dia(n)) -> 'inicios') i
$$;
create function pg_temp.apartar(n int, p_hora time) returns jsonb language sql as $$
  select public.create_booking('9f600000-0000-4000-8000-0000000000b1', array[pg_temp.dia(n)], null, 50, p_start => p_hora)
$$;

set local role authenticated;
select pg_temp.soy(1);
select is(pg_temp.agenda(0), null, 'si nada va por hora, no aplica');
select public.fijar_por_horas('9f600000-0000-4000-8000-0000000000b1', '09:00', '20:00', 60, 2, 30);
select is(pg_temp.agenda(0) #>> '{servicios,0,entre}', '60', 'dice cuánto deja entre eventos');
select is(pg_temp.agenda(0) #>> '{servicios,0,espacios}', '1', 'y cuántos eventos le caben a la vez');
select is(pg_temp.ventanas(0), '09:00-20:00', 'un día vacío es una sola ventana');
select is(pg_temp.agenda(0, '9f600000-0000-4000-8000-0000000000b2'), null, 'el servicio por turnos no va por horas');
select is(jsonb_array_length(pg_temp.agenda(0, null) -> 'servicios'), 1, 'con los dos, solo cuenta el que va por hora');
select is(jsonb_array_length(pg_temp.agenda(0, null) #> '{dias,0,turnos}'), 2, 'y del otro, sus turnos libres');

-- Una reserva de 15:00 a 17:00: no toca la mañana ni la noche
select pg_temp.soy(2);
select pg_temp.apartar(0, '15:00');
select pg_temp.soy(1);
select is(public.calendario_proveedor('9f600000-0000-4000-8000-0000000000a1', pg_temp.dia(), pg_temp.dia()) #>> '{reservas,0,inicio}', '15:00', 'sale en el calendario aunque no toque ningún turno');
select is(jsonb_array_length(public.calendario_proveedor('9f600000-0000-4000-8000-0000000000a1', pg_temp.dia(1), pg_temp.dia(1)) -> 'reservas'), 0, 'solo en su día');
select is(jsonb_array_length(public.calendario_proveedor('9f600000-0000-4000-8000-0000000000a1', pg_temp.dia(), pg_temp.dia(), '9f600000-0000-4000-8000-0000000000b2') -> 'reservas'), 0, 'y no en el otro servicio');
select is(pg_temp.ventanas(0), '09:00-12:00, 18:00-20:00', 'quedan las horas de antes y de después, con su tiempo entre eventos');
select is((select max(v.value) from jsonb_each_text(pg_temp.agenda(0) -> 'entre') v), '60', 'la reserva dice cuánto aparta al terminar');
select ok(pg_temp.iguales(0), 'son las mismas horas que ve el cliente');

-- Un turno cerrado cada semana y un bloqueo de una fecha
select public.block_dates('9f600000-0000-4000-8000-0000000000a1', array[pg_temp.dia(1)], '9f600000-0000-4000-8000-0000000000e1');
select ok(pg_temp.iguales(1), 'también con una mañana bloqueada');
select public.block_weekly('9f600000-0000-4000-8000-0000000000a1', array[extract(dow from pg_temp.dia(2))::int], '9f600000-0000-4000-8000-0000000000e2');
select ok(pg_temp.iguales(2), 'y con una noche cerrada cada semana');
select public.block_dates('9f600000-0000-4000-8000-0000000000a1', array[pg_temp.dia(3)]);
select is(pg_temp.agenda(3) #>> '{dias,0,quedan}', 'false', 'un día bloqueado no tiene horas');

-- Un evento que anotó a unas horas: tampoco se ofrecen, y cuenta para el máximo
select public.save_own_event('9f600000-0000-4000-8000-0000000000a1', null, jsonb_build_object('titulo', 'Boda', 'cliente', 'Rosa',
  'dia', pg_temp.dia(4), 'servicio', '9f600000-0000-4000-8000-0000000000b1', 'inicio', '14:00', 'fin', '16:00'));
select is(pg_temp.ventanas(4), '09:00-11:00, 16:00-20:00', 'no se ofrece donde anotó un evento');
select ok(pg_temp.iguales(4), 'ni al cliente');
select pg_temp.soy(2);
select pg_temp.apartar(4, '09:00');
select pg_temp.soy(1);
select is(pg_temp.agenda(4) #>> '{dias,0,quedan}', 'false', 'su evento cuenta para el máximo del día');
select ok(pg_temp.iguales(4), 'también para el cliente');

-- Al llegar a su máximo del día, ya no quedan
select pg_temp.soy(2);
select pg_temp.apartar(0, '09:00');
select pg_temp.soy(1);
select is(pg_temp.agenda(0) #>> '{dias,0,quedan}', 'false', 'con 2 de 2 eventos, el día está lleno');
select ok(pg_temp.iguales(0), 'y el cliente ve lo mismo');
select is(pg_temp.agenda(0, null) #>> '{dias,0,quedan}', 'true', 'su otro servicio todavía tiene lugar');

select pg_temp.soy(2);
select throws_ok($$ select pg_temp.agenda(0) $$, 'ORFBD', null, 'otro no la ve');

select * from finish();
rollback;
