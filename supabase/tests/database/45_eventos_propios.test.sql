-- RF-064: eventos que el proveedor vende fuera de ORGANICE.
begin;
create extension if not exists pgtap with schema extensions;
select plan(37);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fe00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'propio' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fe00000-0000-4000-8000-0000000000a1', '9fe00000-0000-4000-8000-000000000001', 'DJ Propio', 'salon-propio', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select '9fe00000-0000-4000-8000-0000000000b1', '9fe00000-0000-4000-8000-0000000000a1', id, 'Salón', true, false
from public.categories where slug = 'salones';
insert into public.prices (service_id, amount, unit) values ('9fe00000-0000-4000-8000-0000000000b1', 10000, 'fijo');
insert into public.resources (id, provider_id, name) values
  ('9fe00000-0000-4000-8000-0000000000c1', '9fe00000-0000-4000-8000-0000000000a1', 'Equipo 1'),
  ('9fe00000-0000-4000-8000-0000000000c2', '9fe00000-0000-4000-8000-0000000000a1', 'Equipo 2');
insert into public.service_resources (service_id, resource_id) values
  ('9fe00000-0000-4000-8000-0000000000b1', '9fe00000-0000-4000-8000-0000000000c1'),
  ('9fe00000-0000-4000-8000-0000000000b1', '9fe00000-0000-4000-8000-0000000000c2');
delete from public.shifts where provider_id = '9fe00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fe00000-0000-4000-8000-0000000000d1', '9fe00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '23:00'),
  ('9fe00000-0000-4000-8000-0000000000d2', '9fe00000-0000-4000-8000-0000000000a1', 'Mañana', '09:00', '14:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fe00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.guardar(p_dia int, p_mas jsonb default '{}', p_id uuid default null) returns jsonb language sql as $$
  select public.save_own_event('9fe00000-0000-4000-8000-0000000000a1', p_id,
    jsonb_build_object('titulo', 'Boda', 'cliente', 'Rosa Pérez', 'dia', current_date + p_dia, 'turno', '9fe00000-0000-4000-8000-0000000000d1') || p_mas)
$$;
create function pg_temp.lista(p_dia int) returns jsonb language sql as $$
  select public.list_own_events('9fe00000-0000-4000-8000-0000000000a1', current_date + p_dia, current_date + p_dia)
$$;
create function pg_temp.libres(p_dia int) returns int language sql as $$
  select (t ->> 'libres')::int
  from jsonb_array_elements(public.calendario_proveedor('9fe00000-0000-4000-8000-0000000000a1', current_date + p_dia, current_date + p_dia) #> '{dias,0,turnos}') t
  where t ->> 'turno' = '9fe00000-0000-4000-8000-0000000000d1'
$$;
create function pg_temp.apartar(p_dia int) returns jsonb language sql as $$
  select public.create_booking('9fe00000-0000-4000-8000-0000000000b1', array[current_date + p_dia], '9fe00000-0000-4000-8000-0000000000d1', 80)
$$;

set local role authenticated;
select pg_temp.soy(1);
-- Guardar y leer
select is(pg_temp.guardar(20, '{"telefono": "311 123 4567", "lugar": " Jardín ", "invitados": 120, "precio": 8500.5, "notas": "Llegar a las 4"}') ->> 'cliente', 'Rosa Pérez', 'guarda un evento');
select is(jsonb_array_length(pg_temp.lista(20)), 1, 'sale en su calendario');
select is(pg_temp.lista(20) #>> '{0,lugar}', 'Jardín', 'sin espacios de más');
select is(pg_temp.lista(20) #>> '{0,inicio}', '18:00', 'con la hora del turno');
select is(pg_temp.lista(20) #> '{0,turnos}', '["9fe00000-0000-4000-8000-0000000000d1"]'::jsonb, 'y el horario en que cae');
select is((pg_temp.lista(20) #>> '{0,precio}')::numeric, 8500.5, 'y su precio');
select is(pg_temp.libres(20), 1, 'ocupa uno de sus dos equipos');
-- Se puede seguir vendiendo el otro
select pg_temp.soy(2);
select lives_ok($$ select pg_temp.apartar(20) $$, 'un cliente aparta el otro equipo');
select throws_ok($$ select pg_temp.apartar(20) $$, 'ORTKN', null, 'ya no hay un tercero');
select pg_temp.soy(1);
select throws_ok($$ select pg_temp.guardar(20, '{"cliente": "Otro"}') $$, 'ORTKN', null, 'ni el proveedor puede encimar');
select lives_ok($$ select pg_temp.guardar(20, '{"turno": null, "inicio": "14:30", "fin": "17:00"}') $$, 'sí cabe a otras horas');
select is(pg_temp.lista(20) #> '{0,turnos}', '[]'::jsonb, 'aunque no caiga en ningún horario');
-- Dos eventos llenan el día
select pg_temp.guardar(21);
select pg_temp.guardar(21, '{"cliente": "Luis"}');
select is(pg_temp.libres(21), 0, 'dos eventos ocupan los dos equipos');
select throws_ok($$ select pg_temp.guardar(21, '{"cliente": "Tres"}') $$, 'ORTKN', null, 'el tercero no cabe');
-- Cambiar
select is(pg_temp.guardar(21, '{"cliente": "Luis Díaz"}', (pg_temp.lista(21) #>> '{1,id}')::uuid) ->> 'cliente', 'Luis Díaz', 'cambia los datos sin perder su lugar');
select is(jsonb_array_length(pg_temp.lista(21)), 2, 'no crea otro');
select pg_temp.guardar(22, '{}', (pg_temp.lista(21) #>> '{0,id}')::uuid);
select is(pg_temp.libres(21), 1, 'al cambiar de fecha libera la anterior');
select is(pg_temp.libres(22), 1, 'y ocupa la nueva');
-- Horas que pasan de medianoche y día completo
select is(pg_temp.guardar(23, '{"turno": null, "inicio": "20:00", "fin": "02:00"}') ->> 'fin', '02:00', 'puede terminar después de medianoche');
select is(pg_temp.guardar(24, '{"turno": null}') ->> 'inicio', '09:00', 'día completo: desde el primer horario');
select is(jsonb_array_length(pg_temp.lista(24) #> '{0,turnos}'), 2, 'cubre todos los horarios');
-- Junto con los bloqueos
select public.block_dates('9fe00000-0000-4000-8000-0000000000a1', array[current_date + 25]);
select lives_ok($$ select pg_temp.guardar(25) $$, 'se puede anotar en una fecha bloqueada');
select public.unblock_dates((public.calendario_proveedor('9fe00000-0000-4000-8000-0000000000a1', current_date + 25, current_date + 25) #>> '{bloqueos,0,id}')::uuid);
select is(pg_temp.libres(25), 1, 'al quitar el bloqueo el evento sigue ocupando su lugar');
-- Errores
select throws_ok($$ select pg_temp.guardar(30, '{"cliente": "  "}') $$, 'ORINV', null, 'pide el cliente');
select throws_ok($$ select pg_temp.guardar(30, '{"titulo": null}') $$, 'ORINV', null, 'pide qué evento es');
select throws_ok($$ select pg_temp.guardar(30, '{"telefono": "no tengo"}') $$, 'ORINV', null, 'revisa el teléfono');
select throws_ok($$ select pg_temp.guardar(30, '{"turno": null, "inicio": "10:00"}') $$, 'ORINV', null, 'pide las dos horas');
select throws_ok($$ select pg_temp.guardar(30, '{"precio": "mucho"}') $$, 'ORINV', null, 'el precio es un número');
select throws_ok($$ select pg_temp.guardar(-3) $$, 'ORINV', 'Esa fecha ya pasó', 'no en el pasado');
-- Privacidad
select pg_temp.soy(2);
select throws_ok($$ select pg_temp.lista(20) $$, 'ORFBD', null, 'otra persona no los ve');
select throws_ok($$ select pg_temp.guardar(31) $$, 'ORFBD', null, 'ni los crea');
select throws_ok($$ select * from public.own_events $$, '42501', null, 'la tabla no se lee directo');
select throws_ok($$ select own_event_id from public.resource_slots $$, '42501', null, 'ni se sabe qué ocupa cada horario');
select pg_temp.soy(1);
select set_config('prueba.id', pg_temp.lista(22) #>> '{0,id}', true);
select pg_temp.soy(2);
select throws_ok($$ select public.delete_own_event(current_setting('prueba.id')::uuid) $$, 'ORNFD', null, 'ni los borra');
-- Eliminar
select pg_temp.soy(1);
select lives_ok($$ select public.delete_own_event(current_setting('prueba.id')::uuid) $$, 'el dueño lo elimina');
select is(pg_temp.libres(22), 2, 'y la fecha se puede apartar otra vez');
select is(pg_temp.lista(22), '[]'::jsonb, 'ya no sale');

select * from finish();
rollback;
