-- RF-066: el calendario que el proveedor ya usa, por iCal.
begin;
create extension if not exists pgtap with schema extensions;
select plan(56);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fd00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'externo' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fd00000-0000-4000-8000-0000000000a1', '9fd00000-0000-4000-8000-000000000001', 'Salón Externo', 'salon-externo', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select ('9fd00000-0000-4000-8000-0000000000b' || n)::uuid, '9fd00000-0000-4000-8000-0000000000a1', id, 'Servicio ' || n, true, false
from public.categories, generate_series(1, 2) n where slug = 'salones';
insert into public.prices (service_id, amount, unit)
select ('9fd00000-0000-4000-8000-0000000000b' || n)::uuid, 10000, 'fijo' from generate_series(1, 2) n;
insert into public.resources (id, provider_id, name)
select ('9fd00000-0000-4000-8000-0000000000c' || n)::uuid, '9fd00000-0000-4000-8000-0000000000a1', 'Espacio ' || n from generate_series(1, 2) n;
insert into public.service_resources (service_id, resource_id)
select ('9fd00000-0000-4000-8000-0000000000b' || n)::uuid, ('9fd00000-0000-4000-8000-0000000000c' || n)::uuid from generate_series(1, 2) n;
delete from public.shifts where provider_id = '9fd00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fd00000-0000-4000-8000-0000000000d1', '9fd00000-0000-4000-8000-0000000000a1', 'Mañana', '09:00', '14:00'),
  ('9fd00000-0000-4000-8000-0000000000d2', '9fd00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '02:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fd00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
-- "AAAA-MM-DD HH:MM" de aquí a p_dia días, en Tepic.
create function pg_temp.hora(p_dia int, p_hora time) returns text language sql as $$
  select ((current_date + p_dia + p_hora) at time zone 'America/Mazatlan')::text
$$;
create function pg_temp.horas(p_dia int, a time, b time) returns jsonb language sql as $$
  select jsonb_build_array(pg_temp.hora(p_dia, a), pg_temp.hora(p_dia + (b <= a)::int, b))
$$;
create function pg_temp.libres(p_dia int, p_turno int, p_servicio int default 1) returns int language sql as $$
  select (t ->> 'libres')::int
  from jsonb_array_elements(public.calendario_proveedor('9fd00000-0000-4000-8000-0000000000a1', current_date + p_dia,
    current_date + p_dia, ('9fd00000-0000-4000-8000-0000000000b' || p_servicio)::uuid) #> '{dias,0,turnos}') t
  where t ->> 'turno' = '9fd00000-0000-4000-8000-0000000000d' || p_turno
$$;
create function pg_temp.apartar(p_dia int, p_turno int, p_servicio int default 1) returns jsonb language sql as $$
  select public.create_booking(('9fd00000-0000-4000-8000-0000000000b' || p_servicio)::uuid, array[current_date + p_dia],
    ('9fd00000-0000-4000-8000-0000000000d' || p_turno)::uuid, 80)
$$;
create function pg_temp.guardar(p_id uuid, p_horas jsonb, p_dias jsonb default '[]') returns void language sql as $$
  select public.guardar_ocupado_externo(p_id, p_horas, p_dias, 'http://servidor.test')
$$;
create temp table t (k text primary key, v uuid);
grant all on t to authenticated, service_role;

-- Conectar
set local role authenticated;
select pg_temp.soy(2);
select throws_ok($$ select public.crear_calendario_externo('9fd00000-0000-4000-8000-0000000000a1', 'https://calendar.google.com/a.ics', 'Google') $$, 'ORFBD', null, 'otro no conecta un calendario a mi negocio');
select throws_ok($$ select public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') $$, 'ORFBD', null, 'ni ve los que tengo');
select throws_ok($$ select public.ocupado_externo('9fd00000-0000-4000-8000-0000000000a1', current_date, current_date + 5) $$, 'ORFBD', null, 'ni mis horas ocupadas');
select throws_ok($$ select public.enlace_calendario('9fd00000-0000-4000-8000-0000000000a1') $$, 'ORFBD', null, 'ni el enlace de mi agenda');
select pg_temp.soy(1);
select throws_ok($$ select public.crear_calendario_externo('9fd00000-0000-4000-8000-0000000000a1', 'file:///etc/passwd', 'x') $$, 'ORINV', null, 'solo enlaces de internet');
select throws_ok($$ select public.crear_calendario_externo('9fd00000-0000-4000-8000-0000000000a1', 'https://a.com/a.ics', '  ') $$, 'ORINV', null, 'con nombre');
insert into t select 'google', public.crear_calendario_externo('9fd00000-0000-4000-8000-0000000000a1', 'https://calendar.google.com/calendar/ical/yo/private-123/basic.ics', ' Mi Google ');
select throws_ok($$ select public.crear_calendario_externo('9fd00000-0000-4000-8000-0000000000a1', 'https://calendar.google.com/calendar/ical/yo/private-123/basic.ics', 'Otra vez') $$, 'ORINV', null, 'no el mismo dos veces');
select is(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') #>> '{calendarios,0,nombre}', 'Mi Google', 'sale en mi lista');
select is(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') #>> '{calendarios,0,sitio}', 'calendar.google.com', 'con el sitio');
select ok(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1')::text not like '%private-123%', 'pero sin la dirección, que es privada');
-- Solo el servidor guarda y lee el enlace
select throws_ok($$ select pg_temp.guardar((select v from t where k = 'google'), '[]') $$, '42501', null, 'la app no puede escribir horas ocupadas');
select throws_ok($$ select public.tomar_calendario_externo((select v from t where k = 'google')) $$, '42501', null, 'ni pedir la dirección');
select throws_ok($$ select public.agenda_del_enlace('x') $$, '42501', null, 'ni leer la agenda por el enlace');
select throws_ok($$ select * from public.external_calendars $$, '42501', null, 'las tablas no se leen directo');
select throws_ok($$ select * from public.calendar_feeds $$, '42501', null, 'tampoco los enlaces');

-- Una reserva de antes, el día 20 en la noche
select pg_temp.soy(3);
select pg_temp.apartar(20, 2);
insert into t select 'antes', id from public.bookings where provider_id = '9fd00000-0000-4000-8000-0000000000a1';
-- Llega lo ocupado: el 10 de 19 a 21, el 20 de 19 a 21 (hay reserva) y el 12 todo el día
set local role service_role;
select isnt(public.tomar_calendario_externo((select v from t where k = 'google')), null, 'el servidor toma el turno');
select is(public.tomar_calendario_externo((select v from t where k = 'google')), null, 'una vez por minuto');
select lives_ok($$ select pg_temp.guardar((select v from t where k = 'google'),
  jsonb_build_array(pg_temp.horas(10, '19:00', '21:00'), pg_temp.horas(20, '19:00', '21:00')),
  jsonb_build_array(jsonb_build_object('dia', current_date + 12, 'libre', false), jsonb_build_object('dia', current_date + 14, 'libre', true))) $$, 'guarda lo ocupado');
set local role authenticated;
select pg_temp.soy(1);
select is(pg_temp.libres(10, 2), 0, 'cierra el horario con el que se encima');
select is(pg_temp.libres(10, 1), 1, 'no el otro horario del día');
select is(pg_temp.libres(12, 1) + pg_temp.libres(12, 2), 0, 'un día completo cierra todos sus horarios');
select is(pg_temp.libres(11, 2), 1, 'pero no la fiesta de la noche anterior, que termina de madrugada');
select is(pg_temp.libres(14, 1), 0, 'los días "Disponible" también cierran, si así lo eligió');
select is(pg_temp.libres(10, 2, 2), 0, 'cierra todos sus servicios');
select is(jsonb_array_length(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') -> 'choques'), 1, 'avisa de la reserva que coincide');
select is(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') #>> '{calendarios,0,ocupados}', '4', 'cuántos encontró');
select is(public.ocupado_externo('9fd00000-0000-4000-8000-0000000000a1', current_date + 10, current_date + 10) #>> '{0,inicio}', '19:00', 'se ve a qué hora');
select is(public.ocupado_externo('9fd00000-0000-4000-8000-0000000000a1', current_date + 10, current_date + 10) #> '{0,turnos}', '["9fd00000-0000-4000-8000-0000000000d2"]'::jsonb, 'y en qué horario cae');
select is(public.ocupado_externo('9fd00000-0000-4000-8000-0000000000a1', current_date + 12, current_date + 13) #>> '{0,completo}', 'true', 'y los días completos');
select is(jsonb_array_length(public.ocupado_externo('9fd00000-0000-4000-8000-0000000000a1', current_date + 12, current_date + 13)), 1, 'solo en su día');
-- Los clientes
select pg_temp.soy(3);
select throws_ok($$ select pg_temp.apartar(10, 2) $$, 'ORTKN', null, 'nadie aparta esas horas');
select lives_ok($$ select pg_temp.apartar(10, 1) $$, 'las otras sí');
reset role;
select is((select count(*)::int from public.resource_slots where booking_id = (select v from t where k = 'antes')), 1, 'la reserva de antes sigue en su lugar');
select ok(not exists (select 1 from public.availability a join public.resources r on r.id = a.resource_id where r.provider_id = '9fd00000-0000-4000-8000-0000000000a1'), 'no crea cierres permanentes');

-- Se cancela la reserva: esas horas siguen ocupadas en su Google
set constraints all immediate;
delete from public.resource_slots where booking_id = (select v from t where k = 'antes');
set constraints all deferred;
set local role authenticated;
select pg_temp.soy(1);
select is(pg_temp.libres(20, 2), 0, 'al cancelarse la reserva, lo de su calendario sigue cerrado');

-- Un bloqueo encima y se quita
select public.block_dates('9fd00000-0000-4000-8000-0000000000a1', array[current_date + 10], '9fd00000-0000-4000-8000-0000000000d2');
reset role;
set constraints all immediate;
delete from public.calendar_blocks where provider_id = '9fd00000-0000-4000-8000-0000000000a1';
set constraints all deferred;
set local role authenticated;
select pg_temp.soy(1);
select is(pg_temp.libres(10, 2), 0, 'al quitar un bloqueo, también');

-- Anotar un evento propio a la hora en que ya lo tiene en Google
select lives_ok($$ select public.save_own_event('9fd00000-0000-4000-8000-0000000000a1', null, jsonb_build_object('titulo', 'Boda', 'cliente', 'Rosa',
  'dia', current_date + 12, 'servicio', '9fd00000-0000-4000-8000-0000000000b1', 'turno', '9fd00000-0000-4000-8000-0000000000d2')) $$, 'puede anotar un evento en lo que ya tenía ocupado');

-- Los días "Disponible" se pueden dejar abiertos, y elegir un solo servicio
select lives_ok($$ select public.cambiar_calendario_externo((select v from t where k = 'google'), 'Trabajo', '9fd00000-0000-4000-8000-0000000000b1', false) $$, 'cambia sus opciones');
select is(pg_temp.libres(14, 1), 1, 'los días "Disponible" quedan abiertos');
select is(pg_temp.libres(12, 1), 0, 'los que dicen "Ocupado" no');
select is(pg_temp.libres(12, 1, 2), 1, 'el otro servicio queda libre');
select pg_temp.soy(2);
select throws_ok($$ select public.cambiar_calendario_externo((select v from t where k = 'google'), 'x', null, true) $$, 'ORNFD', null, 'otro no lo cambia');
select throws_ok($$ select public.quitar_calendario_externo((select v from t where k = 'google')) $$, 'ORNFD', null, 'ni lo quita');

-- Falla: se conserva lo último que se supo
set local role service_role;
select public.fallo_calendario_externo((select v from t where k = 'google'), 'no_encontrado');
set local role authenticated;
select pg_temp.soy(1);
select is(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') #>> '{calendarios,0,error}', 'no_encontrado', 'le dice que ya no se puede leer');
select is(pg_temp.libres(12, 1), 0, 'y no abre las fechas');

-- La siguiente actualización ya no trae el 10
set local role service_role;
select pg_temp.guardar((select v from t where k = 'google'), '[]', jsonb_build_array(jsonb_build_object('dia', current_date + 12, 'libre', false)));
set local role authenticated;
select pg_temp.soy(1);
select is(public.mis_calendarios_externos('9fd00000-0000-4000-8000-0000000000a1') #>> '{calendarios,0,error}', null, 'al volver a leerse, se quita el error');
select is(pg_temp.libres(20, 2), 1, 'lo que borró en su calendario se abre');

-- Quitar
select lives_ok($$ select public.quitar_calendario_externo((select v from t where k = 'google')) $$, 'lo desconecta');
select is(pg_temp.libres(12, 1), 1, 'se abre lo que cerraba');
select is(pg_temp.libres(12, 2), 0, 'el evento que anotó sigue ocupando su lugar');

-- El enlace de su agenda
create temp table e as select public.enlace_calendario('9fd00000-0000-4000-8000-0000000000a1') ->> 'clave' as uno;
grant all on e to service_role;
select is(public.enlace_calendario('9fd00000-0000-4000-8000-0000000000a1') ->> 'clave', (select uno from e), 'el enlace no cambia solo');
set local role service_role;
select is(public.agenda_del_enlace((select uno from e)) ->> 'negocio', 'Salón Externo', 'con la clave se lee');
select ok(public.agenda_del_enlace((select uno from e))::text like '%Ana G.%'
  and public.agenda_del_enlace((select uno from e))::text !~ 'García|@ejemplo', 'el cliente va como "Ana G.", sin contacto');
select is(public.agenda_del_enlace('nada'), null, 'con otra clave, nada');
set local role authenticated;
select pg_temp.soy(1);
select isnt(public.enlace_calendario('9fd00000-0000-4000-8000-0000000000a1', true) ->> 'clave', (select uno from e), 'se puede cambiar');
set local role service_role;
select is(public.agenda_del_enlace((select uno from e)), null, 'y el de antes deja de servir');

reset role;
select * from finish();
rollback;
