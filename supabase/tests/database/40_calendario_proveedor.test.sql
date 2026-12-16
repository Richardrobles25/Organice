-- RF-064: bloquear fechas y horarios, cierres que se repiten, quitar bloqueos y ver la agenda.
begin;
create extension if not exists pgtap with schema extensions;
select plan(31);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fa00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'agenda' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fa00000-0000-4000-8000-0000000000a1', '9fa00000-0000-4000-8000-000000000001', 'Salón Agenda', 'salon-agenda', 'aprobado', 'America/Mazatlan'),
  ('9fa00000-0000-4000-8000-0000000000a2', '9fa00000-0000-4000-8000-000000000002', 'Otro Salón', 'otro-salon-agenda', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select ('9fa00000-0000-4000-8000-0000000000b' || n)::uuid, '9fa00000-0000-4000-8000-0000000000a1', id, 'Salón ' || n, true, false
from public.categories, generate_series(1, 2) n where slug = 'salones';
insert into public.prices (service_id, amount, unit)
select id, 10000, 'fijo' from public.services where provider_id = '9fa00000-0000-4000-8000-0000000000a1';
insert into public.resources (id, provider_id, name)
select ('9fa00000-0000-4000-8000-0000000000c' || n)::uuid, '9fa00000-0000-4000-8000-0000000000a1', 'Salón ' || n from generate_series(1, 2) n;
insert into public.service_resources (service_id, resource_id)
select ('9fa00000-0000-4000-8000-0000000000b' || n)::uuid, ('9fa00000-0000-4000-8000-0000000000c' || n)::uuid from generate_series(1, 2) n;
delete from public.shifts where provider_id = '9fa00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fa00000-0000-4000-8000-0000000000d1', '9fa00000-0000-4000-8000-0000000000a1', 'Mañana', '10:00', '15:00'),
  ('9fa00000-0000-4000-8000-0000000000d2', '9fa00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '01:00'),
  ('9fa00000-0000-4000-8000-0000000000d3', '9fa00000-0000-4000-8000-0000000000a1', 'Día completo', '10:00', '01:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fa00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.estados(p_servicio int, p_dia date) returns text language sql as $$
  select string_agg(shift_name || ' ' || state, ', ' order by shift_name)
  from public.service_calendar(('9fa00000-0000-4000-8000-0000000000b' || p_servicio)::uuid, p_dia, p_dia)
$$;
create function pg_temp.bloquear(p_dias date[], p_turno int default null, p_servicio int default null, p_motivo text default null, p_tipo text default 'cerrado')
returns jsonb language sql as $$
  select public.block_dates('9fa00000-0000-4000-8000-0000000000a1', p_dias,
    ('9fa00000-0000-4000-8000-0000000000d' || p_turno)::uuid, ('9fa00000-0000-4000-8000-0000000000b' || p_servicio)::uuid, p_tipo, p_motivo)
$$;
create function pg_temp.agenda(p_dia date) returns jsonb language sql as $$
  select public.calendario_proveedor('9fa00000-0000-4000-8000-0000000000a1', p_dia, p_dia)
$$;

set local role authenticated;
select pg_temp.soy(1);

-- Un horario
select is(jsonb_array_length(pg_temp.bloquear(array[current_date + 10], 2, null, 'Boda de un primo', 'vendido_fuera') -> 'blocked'), 1, 'bloquea un horario');
select is(pg_temp.estados(1, current_date + 10), 'Día completo ocupado, Mañana libre, Noche ocupado', 'el horario y el que se encima quedan ocupados; la mañana no');
select is(pg_temp.bloquear(array[current_date + 10], 2) -> 'already', to_jsonb(array[current_date + 10]), 'repetirlo no crea otro');
select is(pg_temp.agenda(current_date + 10) #>> '{bloqueos,0,motivo}', 'Boda de un primo', 'el dueño ve su motivo');
select is(pg_temp.agenda(current_date + 10) #>> '{bloqueos,0,tipo}', 'vendido_fuera', 'y que lo vendió por fuera');
select is((pg_temp.agenda(current_date + 10) #>> '{dias,0,turnos,0,libres}')::int, 2, 'la mañana sigue libre en los dos servicios');

-- Día completo encima y quitarlo: el otro bloqueo sigue
select is(jsonb_array_length(pg_temp.bloquear(array[current_date + 10]) -> 'blocked'), 1, 'cierra el resto del día');
select is(pg_temp.estados(1, current_date + 10), 'Día completo ocupado, Mañana ocupado, Noche ocupado', 'día completo cerrado');
select lives_ok($$ select public.unblock_dates((x ->> 'id')::uuid)
  from jsonb_array_elements(pg_temp.agenda(current_date + 10) -> 'bloqueos') x where x ->> 'turno' is null $$, 'quita el cierre del día');
select is(pg_temp.estados(1, current_date + 10), 'Día completo ocupado, Mañana libre, Noche ocupado', 'lo vendido por fuera sigue bloqueado');

-- Un solo servicio
select pg_temp.bloquear(array[current_date + 11], null, 1);
select is(pg_temp.estados(1, current_date + 11) || ' / ' || pg_temp.estados(2, current_date + 11),
  'Día completo ocupado, Mañana ocupado, Noche ocupado / Día completo libre, Mañana libre, Noche libre', 'bloquear un servicio no toca al otro');

-- Reservas contra bloqueos
select pg_temp.soy(3);
select lives_ok($$ select public.create_booking('9fa00000-0000-4000-8000-0000000000b1', array[current_date + 21], '9fa00000-0000-4000-8000-0000000000d2', 80) $$, 'un cliente aparta');
select throws_ok($$ select public.create_booking('9fa00000-0000-4000-8000-0000000000b1', array[current_date + 11], '9fa00000-0000-4000-8000-0000000000d1', 80) $$, 'ORTKN', null, 'nadie aparta una fecha bloqueada');
select pg_temp.soy(1);
create temp table vacaciones as select pg_temp.bloquear(array[current_date + 20, current_date + 21, current_date + 22], null, null, 'Vacaciones') as r;
select is((select r -> 'conflicts' from vacaciones), to_jsonb(array[current_date + 21]), 'la fecha con reserva se avisa y no se toca');
select is((select jsonb_array_length(r -> 'blocked') from vacaciones), 2, 'las demás sí se bloquean');
select is(pg_temp.estados(1, current_date + 21), 'Día completo ocupado, Mañana libre, Noche ocupado', 'la fecha con reserva queda como estaba');
select is(pg_temp.agenda(current_date + 21) #>> '{reservas,0,cliente}', 'Ana G.', 'la agenda muestra al cliente sin apellido completo');
select is((select (x ->> 'fechas')::int from jsonb_array_elements(pg_temp.agenda(current_date) -> 'cierres') x where x ->> 'motivo' = 'Vacaciones'), 2, 'las vacaciones salen juntas');

-- Un horario nuevo no abre un día cerrado
reset role;
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fa00000-0000-4000-8000-0000000000d4', '9fa00000-0000-4000-8000-0000000000a1', 'Tarde', '03:00', '08:00');
set local role authenticated;
select is((select state from public.service_calendar('9fa00000-0000-4000-8000-0000000000b1', current_date + 20, current_date + 20) where shift_name = 'Tarde'), 'cerrado', 'un horario nuevo respeta el día cerrado');
select is((select public.unblock_dates((r #>> '{blocked,0,blockId}')::uuid, true) from vacaciones), 2, 'se quitan todas juntas');
select is(pg_temp.estados(2, current_date + 22), 'Día completo libre, Mañana libre, Noche libre, Tarde libre', 'y quedan libres');

-- Cada semana
create temp table semanal as select public.block_weekly('9fa00000-0000-4000-8000-0000000000a1',
  array[extract(dow from current_date + 21)::int], '9fa00000-0000-4000-8000-0000000000d1', null, null, null, 'Descanso') as r;
select is(pg_temp.estados(1, current_date + 28), 'Día completo cerrado, Mañana cerrado, Noche libre, Tarde libre', 'cierra ese horario y el que se encima, cada semana');
select is((select r -> 'conflicts' from semanal), '[]'::jsonb, 'la reserva de la noche no choca con cerrar la mañana');
select is(public.block_weekly('9fa00000-0000-4000-8000-0000000000a1', array[extract(dow from current_date + 21)::int]) -> 'conflicts',
  to_jsonb(array[current_date + 21]), 'cerrar el día completo avisa de la reserva que ya existe');

-- Errores y permisos
select throws_ok($$ select pg_temp.bloquear(array[current_date - 3]) $$, 'ORINV', null, 'no se bloquea el pasado');
select throws_ok($$ select pg_temp.bloquear(array[]::date[]) $$, 'ORINV', null, 'hace falta una fecha');
select pg_temp.soy(2);
select throws_ok($$ select pg_temp.bloquear(array[current_date + 40]) $$, 'ORFBD', null, 'otro proveedor no puede bloquear');
select throws_ok($$ select pg_temp.agenda(current_date) $$, 'ORFBD', null, 'ni ver la agenda');
select throws_ok($$ select public.unblock_dates((select (r #>> '{groupId}')::uuid from semanal)) $$, 'ORNFD', null, 'ni quitar bloqueos');
select throws_ok($$ select * from public.calendar_blocks $$, '42501', null, 'los motivos no se leen directo');
set local role anon;
select throws_ok($$ select public.block_dates('9fa00000-0000-4000-8000-0000000000a1', array[current_date + 40]) $$, '42501', null, 'sin sesión no se bloquea');

select * from finish();
rollback;
