-- RF-040: visitas al lugar antes de apartar.
begin;
create extension if not exists pgtap with schema extensions;
select plan(52);

-- 1 = dueño del salón, 2 y 3 = clientes.
insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9f400000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'visita' || n || '@ejemplo.test',
  '{"full_name": "Rosa María", "last_name": "López"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9f400000-0000-4000-8000-0000000000a1', '9f400000-0000-4000-8000-000000000001', 'Salón Visitas', 'salon-visitas', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active)
select '9f400000-0000-4000-8000-0000000000b1', '9f400000-0000-4000-8000-0000000000a1', c.id, 'Jardín', true
from public.categories c where c.slug = 'salones';
insert into public.resources (id, provider_id, name, active) values
  ('9f400000-0000-4000-8000-0000000000c1', '9f400000-0000-4000-8000-0000000000a1', 'Jardín', true);
insert into public.service_resources (service_id, resource_id) values
  ('9f400000-0000-4000-8000-0000000000b1', '9f400000-0000-4000-8000-0000000000c1');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9f400000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Mazatlan')::date $$;
-- Un día que cae en sábado, entre 3 y 9 días adelante.
create function pg_temp.sabado() returns date language sql as $$
  select pg_temp.hoy() + 3 + ((6 - extract(dow from pg_temp.hoy() + 3)::int + 7) % 7)
$$;
create function pg_temp.a(p_dia date, p_hora text) returns text language sql as $$
  select to_char(p_dia, 'YYYY-MM-DD') || 'T' || p_hora
$$;
create function pg_temp.horas(p_dia date) returns jsonb language sql as $$
  select d -> 'horas' from jsonb_array_elements(
    public.visit_slots('9f400000-0000-4000-8000-0000000000b1', p_dia, p_dia) -> 'dias') d
$$;

set local role authenticated;

-- Sin horarios no recibe visitas
select pg_temp.soy(2);
select is(public.visit_slots('9f400000-0000-4000-8000-0000000000b1', pg_temp.hoy(), pg_temp.hoy() + 30), null, 'sin horarios no hay visitas');

-- El dueño da de alta los horarios
select pg_temp.soy(2);
select throws_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 60, '[]') $$, 'ORFBD', null, 'otro no cambia los horarios');
select pg_temp.soy(1);
select throws_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 50, '[]') $$, 'ORINV', 'Elige cuánto dura cada visita', 'solo duraciones de la lista');
select throws_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 60,
  '[{"dia": 6, "inicio": "10:00", "fin": "10:30"}]') $$, 'ORINV', 'Cada horario debe durar al menos una visita', 'cada horario cabe una visita');
select throws_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 60,
  '[{"dia": 6, "inicio": "10:00", "fin": "13:00"}, {"dia": 6, "inicio": "12:00", "fin": "14:00"}]') $$, 'ORINV', 'Dos horarios del mismo día se enciman', 'no se enciman');
select throws_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 60,
  '[{"dia": 6, "inicio": "diez", "fin": "13:00"}]') $$, 'ORINV', 'Revisa las horas', 'horas mal escritas');
select is(public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 60,
  '[{"dia": 6, "inicio": "10:00", "fin": "12:00"}, {"dia": 6, "inicio": "16:00", "fin": "17:30"}, {"dia": 1, "inicio": "17:00", "fin": "19:00"}]') -> 'horarios',
  '[{"dia": 1, "fin": "19:00", "inicio": "17:00"}, {"dia": 6, "fin": "12:00", "inicio": "10:00"}, {"dia": 6, "fin": "17:30", "inicio": "16:00"}]'::jsonb,
  'guarda los horarios en orden');

-- El cliente ve las horas libres
select pg_temp.soy(2);
select is(pg_temp.horas(pg_temp.sabado()), '["10:00", "11:00", "16:00"]'::jsonb, 'una tras otra según lo que dura la visita, y que quepa completa');
select is(pg_temp.horas(pg_temp.hoy()), null, 'hoy ya no se puede');
select is(jsonb_array_length(public.visit_slots('9f400000-0000-4000-8000-0000000000b1', pg_temp.hoy() + 31, pg_temp.hoy() + 60) -> 'dias'), 0, 'más de 30 días tampoco');

-- Agendar
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '12:00')) $$, 'ORTKN', null, 'fuera del horario no se puede');
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '10:00'), 20) $$, 'ORINV', 'Pueden ir de 1 a 10 personas', 'máximo 10 personas');
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', 'mañana') $$, 'ORINV', 'Elige el día y la hora', 'hora mal escrita');
select is(public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '10:00'), 3, ' Vamos con mi mamá ') ->> 'inicio',
  pg_temp.a(pg_temp.sabado(), '10:00'), 'agenda la visita');
select is((select status || ' ' || people || ' ' || note || ' ' || (ends_at - scheduled_at)::text from public.visits where user_id = '9f400000-0000-4000-8000-000000000002'),
  'confirmada 3 Vamos con mi mamá 01:00:00', 'queda confirmada, de una hora');
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '16:00')) $$, 'ORDUP', null, 'una visita a la vez con el mismo negocio');
select is(pg_temp.horas(pg_temp.sabado()), '["11:00", "16:00"]'::jsonb, 'esa hora ya no sale');

select pg_temp.soy(3);
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '10:30')) $$, 'ORTKN', null, 'otro cliente no se encima');
select lives_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '11:00')) $$, 'otro cliente toma la siguiente');
select is((select count(*)::int from public.visits where user_id <> '9f400000-0000-4000-8000-000000000003'), 0, 'un cliente no ve las visitas de otros');
select throws_ok($$ insert into public.visits (user_id, provider_id, scheduled_at) values ('9f400000-0000-4000-8000-000000000003', '9f400000-0000-4000-8000-0000000000a1', now() + interval '3 days') $$, '42501', null, 'la tabla no se escribe directo');

select pg_temp.soy(1);
select throws_ok($$ select public.book_visit('9f400000-0000-4000-8000-0000000000b1', pg_temp.a(pg_temp.sabado(), '16:00')) $$, 'ORINV', 'Este lugar es tuyo', 'el dueño no se agenda a sí mismo');

-- Le llega al proveedor
select is((select count(*)::int from public.notifications where user_id = '9f400000-0000-4000-8000-000000000001' and type = 'visita_nueva'), 2, 'el proveedor recibe un aviso por cada visita');
select is((select data ->> 'cliente' from public.notifications where user_id = '9f400000-0000-4000-8000-000000000001' and type = 'visita_nueva' limit 1), 'Rosa', 'con el nombre del cliente');
select is(public.list_visits('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado(), pg_temp.sabado()) #>> '{0,cliente}', 'Rosa', 'y la ve en su calendario');
select is(public.list_visits('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado(), pg_temp.sabado()) #> '{0,direccion}', 'null'::jsonb, 'sin datos de contacto');
select pg_temp.soy(2);
select throws_ok($$ select public.list_visits('9f400000-0000-4000-8000-0000000000a1', pg_temp.hoy(), pg_temp.hoy() + 30) $$, 'ORFBD', null, 'un cliente no lee el calendario del negocio');

-- Cambiar de hora y cancelar
select set_config('prueba.visita', (select id::text from public.visits where user_id = '9f400000-0000-4000-8000-000000000002'), true);
select throws_ok($$ select public.reschedule_visit(current_setting('prueba.visita')::uuid, pg_temp.a(pg_temp.sabado(), '16:30')) $$, 'ORTKN', null, 'solo a las horas en que empiezan las visitas');
select is(public.reschedule_visit(current_setting('prueba.visita')::uuid, pg_temp.a(pg_temp.sabado(), '16:00')) ->> 'inicio',
  pg_temp.a(pg_temp.sabado(), '16:00'), 'el cliente la cambia de hora');
select is(pg_temp.horas(pg_temp.sabado()), '["10:00"]'::jsonb, 'libera la hora anterior y ocupa la nueva');
select ok((select d -> 'horas' from jsonb_array_elements(public.visit_slots('9f400000-0000-4000-8000-0000000000b1',
  pg_temp.sabado(), pg_temp.sabado(), current_setting('prueba.visita')::uuid) -> 'dias') d) ? '16:00',
  'al moverla, su propia hora no le estorba');
select pg_temp.soy(3);
select is((select d -> 'horas' from jsonb_array_elements(public.visit_slots('9f400000-0000-4000-8000-0000000000b1',
  pg_temp.sabado(), pg_temp.sabado(), current_setting('prueba.visita')::uuid) -> 'dias') d), '["10:00"]'::jsonb,
  'la visita de otro sí estorba');
select throws_ok($$ select public.cancel_visit(current_setting('prueba.visita')::uuid) $$, 'ORNFD', null, 'otro cliente no la toca');
select pg_temp.soy(1);
select is(public.cancel_visit(current_setting('prueba.visita')::uuid, 'Se nos cruzó un evento') ->> 'canceladaPor', 'proveedor', 'el proveedor la cancela');
select pg_temp.soy(2);
select is((select data ->> 'motivo' from public.notifications where type = 'visita_cancelada'), 'Se nos cruzó un evento', 'el cliente recibe el aviso con el motivo');
select is(public.my_visits() #>> '{0,estado}', 'cancelada', 'el cliente la ve cancelada');
select throws_ok($$ select public.reschedule_visit(current_setting('prueba.visita')::uuid, pg_temp.a(pg_temp.sabado(), '16:00')) $$, 'ORINV', null, 'una cancelada ya no se cambia');

-- Una fiesta en el lugar ocupa esas horas
reset role;
insert into public.resource_slots (resource_id, during, kind)
values ('9f400000-0000-4000-8000-0000000000c1',
  tstzrange((pg_temp.sabado() + time '15:00') at time zone 'America/Mazatlan', (pg_temp.sabado() + time '23:00') at time zone 'America/Mazatlan'), 'bloqueo');
set local role authenticated;
select is(pg_temp.horas(pg_temp.sabado()), '["10:00"]'::jsonb, 'con una fiesta en el lugar no hay visitas a esa hora');

-- Recordatorio un día antes
reset role;
update public.visits set scheduled_at = now() + interval '20 hours', ends_at = now() + interval '21 hours'
where user_id = '9f400000-0000-4000-8000-000000000003';
select is(private.recordar_visitas(), 1, 'manda el recordatorio');
select is((select count(*)::int from public.notifications where type = 'visita_recordatorio'), 2, 'al cliente y al proveedor');

-- Días especiales: abrir un día suelto, cerrarlo solo para visitas o volver al horario de siempre
set local role authenticated;
select pg_temp.soy(2);
select throws_ok($$ select public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 3, '[]') $$, 'ORFBD', null, 'otro no cambia los días');
select pg_temp.soy(1);
select throws_ok($$ select public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.hoy() - 1, '[]') $$, 'ORINV', 'Ese día ya pasó', 'un día pasado no se cambia');
select throws_ok($$ select public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 3,
  '[{"inicio": "10:00", "fin": "12:00"}, {"inicio": "11:00", "fin": "13:00"}]') $$, 'ORINV', 'Dos horarios del mismo día se enciman', 'en un día suelto tampoco se enciman');
select is(public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 3, '[{"inicio": "10:00", "fin": "12:00"}]') - 'dia',
  '{"especial": true, "horarios": [{"fin": "12:00", "inicio": "10:00"}]}'::jsonb, 'abre un martes que normalmente no recibe');
select is(public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 2, '[]') - 'dia',
  '{"especial": true, "horarios": []}'::jsonb, 'cierra un lunes solo para visitas');
select pg_temp.soy(2);
select is(pg_temp.horas(pg_temp.sabado() + 3), '["10:00", "11:00"]'::jsonb, 'el cliente ve las horas del día abierto');
select is(pg_temp.horas(pg_temp.sabado() + 2), null, 'y no ve el lunes cerrado');
select throws_ok($$ select * from public.visit_days $$, '42501', null, 'los días especiales no se leen directo');
select pg_temp.soy(1);
select is(public.save_visit_day('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 2, null) -> 'horarios',
  '[{"fin": "19:00", "inicio": "17:00"}]'::jsonb, 'vuelve al horario de siempre');
select is(public.visit_calendar('9f400000-0000-4000-8000-0000000000a1', pg_temp.sabado() + 2, pg_temp.sabado() + 3) #> '{dias}',
  jsonb_build_array(
    jsonb_build_object('dia', pg_temp.sabado() + 2, 'especial', false, 'horarios', '[{"fin": "19:00", "inicio": "17:00"}]'::jsonb),
    jsonb_build_object('dia', pg_temp.sabado() + 3, 'especial', true, 'horarios', '[{"fin": "12:00", "inicio": "10:00"}]'::jsonb)),
  'el calendario dice el horario de cada día');

-- Con visitas de 30 minutos, empiezan cada media hora
select pg_temp.soy(1);
select lives_ok($$ select public.save_visit_settings('9f400000-0000-4000-8000-0000000000a1', 30, '[{"dia": 6, "inicio": "10:00", "fin": "11:00"}]') $$, 'cambia a visitas de 30 minutos');
select pg_temp.soy(2);
select is(pg_temp.horas(pg_temp.sabado() + 7), '["10:00", "10:30"]'::jsonb, 'y las horas salen cada media hora');

select * from finish();
rollback;
