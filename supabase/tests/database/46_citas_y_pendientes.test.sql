-- RF-064: citas y pendientes del proveedor (no ocupan la fecha).
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9ff00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'cita' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 2) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9ff00000-0000-4000-8000-0000000000a1', '9ff00000-0000-4000-8000-000000000001', 'Salón Citas', 'salon-citas', 'aprobado', 'America/Mazatlan');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9ff00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.hoy() returns date language sql as $$ select (now() at time zone 'America/Mazatlan')::date $$;
create function pg_temp.guardar(p_dia int, p_mas jsonb default '{}', p_id uuid default null) returns jsonb language sql as $$
  select public.save_agenda_item('9ff00000-0000-4000-8000-0000000000a1', p_id,
    jsonb_build_object('tipo', 'cita', 'titulo', 'Visita', 'dia', pg_temp.hoy() + p_dia, 'inicio', '11:00') || p_mas)
$$;
create function pg_temp.lista(p_dia int) returns jsonb language sql as $$
  select public.list_agenda_items('9ff00000-0000-4000-8000-0000000000a1', pg_temp.hoy() + p_dia, pg_temp.hoy() + p_dia)
$$;
-- Un pendiente de hace tres días, que ya no se puede crear con la función.
insert into public.agenda_items (id, provider_id, kind, title, day) values
  ('9ff00000-0000-4000-8000-0000000000e1', '9ff00000-0000-4000-8000-0000000000a1', 'pendiente', 'Cobrar saldo', pg_temp.hoy() - 3);

set local role authenticated;
select pg_temp.soy(1);
-- Guardar y leer
select is(pg_temp.guardar(20, '{"cliente": " Rosa ", "telefono": "311 123 4567", "fin": "12:30"}') ->> 'cliente', 'Rosa', 'guarda una cita');
select is(pg_temp.lista(20) #>> '{1,inicio}', '11:00', 'con su hora');
select is(pg_temp.lista(20) #>> '{1,fin}', '12:30', 'y cuándo termina');
select is(pg_temp.guardar(21, '{"tipo": "pendiente", "titulo": "Comprar flores", "inicio": null}') ->> 'inicio', null, 'un pendiente no necesita hora');
select is(pg_temp.lista(400) #>> '{0,titulo}', 'Cobrar saldo', 'los atrasados salen siempre, primero');
select is(jsonb_array_length(pg_temp.lista(400)), 3, 'y lo próximo también');
select lives_ok($$ select pg_temp.guardar(20) $$, 'dos citas a la misma hora se permiten');
-- Cambiar
select set_config('prueba.id', pg_temp.guardar(22) ->> 'id', true);
select is(pg_temp.guardar(23, '{"titulo": "Degustación"}', current_setting('prueba.id')::uuid) ->> 'titulo', 'Degustación', 'cambia los datos');
select is(pg_temp.guardar(23, '{"tipo": "pendiente"}', current_setting('prueba.id')::uuid) ->> 'tipo', 'cita', 'pero no de qué tipo es');
select is(pg_temp.guardar(-3, '{"titulo": "Cobrar el saldo", "inicio": null}', '9ff00000-0000-4000-8000-0000000000e1') ->> 'titulo', 'Cobrar el saldo', 'uno atrasado se puede corregir');
-- Marcar hecho
select lives_ok($$ select public.set_agenda_item_done('9ff00000-0000-4000-8000-0000000000e1', true) $$, 'marca hecho un pendiente');
select is(pg_temp.lista(400) @> '[{"titulo": "Cobrar el saldo"}]', false, 'deja de salir como atrasado');
select is(pg_temp.lista(-3) #>> '{0,hecho}', 'true', 'pero se conserva en su fecha');
select lives_ok($$ select public.set_agenda_item_done('9ff00000-0000-4000-8000-0000000000e1', false) $$, 'se puede desmarcar');
select throws_ok($$ select public.set_agenda_item_done(current_setting('prueba.id')::uuid, true) $$, 'ORNFD', null, 'una cita no se marca');
-- Errores
select throws_ok($$ select pg_temp.guardar(30, '{"titulo": "  "}') $$, 'ORINV', null, 'pide de qué se trata');
select throws_ok($$ select pg_temp.guardar(30, '{"inicio": null}') $$, 'ORINV', 'Pon la hora de la cita', 'la cita pide hora');
select throws_ok($$ select pg_temp.guardar(30, '{"fin": "10:00"}') $$, 'ORINV', null, 'no termina antes de empezar');
select throws_ok($$ select pg_temp.guardar(30, '{"inicio": "tarde"}') $$, 'ORINV', null, 'la hora es una hora');
select throws_ok($$ select pg_temp.guardar(30, '{"telefono": "no tengo"}') $$, 'ORINV', null, 'revisa el teléfono');
select throws_ok($$ select pg_temp.guardar(30, '{"tipo": "otro"}') $$, 'ORINV', null, 'solo cita o pendiente');
select throws_ok($$ select pg_temp.guardar(-1) $$, 'ORINV', 'Esa fecha ya pasó', 'no en el pasado');
-- Privacidad
select pg_temp.soy(2);
select throws_ok($$ select pg_temp.lista(20) $$, 'ORFBD', null, 'otra persona no las ve');
select throws_ok($$ select pg_temp.guardar(31) $$, 'ORFBD', null, 'ni las crea');
select throws_ok($$ select * from public.agenda_items $$, '42501', null, 'la tabla no se lee directo');
select throws_ok($$ select public.delete_agenda_item(current_setting('prueba.id')::uuid) $$, 'ORNFD', null, 'ni las borra');
-- Eliminar
select pg_temp.soy(1);
select lives_ok($$ select public.delete_agenda_item(current_setting('prueba.id')::uuid) $$, 'el dueño la elimina');
select is(pg_temp.lista(23) @> '[{"titulo": "Degustación"}]', false, 'ya no sale');

select * from finish();
rollback;
