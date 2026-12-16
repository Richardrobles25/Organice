-- RF-064: hasta cuándo recibe reservas un negocio y fechas sueltas que abre.
begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fb00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'anticipa' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 2) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fb00000-0000-4000-8000-0000000000a1', '9fb00000-0000-4000-8000-000000000001', 'Salón Lejano', 'salon-lejano', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select '9fb00000-0000-4000-8000-0000000000b1', '9fb00000-0000-4000-8000-0000000000a1', id, 'Salón', true, false
from public.categories where slug = 'salones';
insert into public.prices (service_id, amount, unit) values ('9fb00000-0000-4000-8000-0000000000b1', 10000, 'fijo');
insert into public.resources (id, provider_id, name) values
  ('9fb00000-0000-4000-8000-0000000000c1', '9fb00000-0000-4000-8000-0000000000a1', 'Salón');
insert into public.service_resources (service_id, resource_id) values
  ('9fb00000-0000-4000-8000-0000000000b1', '9fb00000-0000-4000-8000-0000000000c1');
delete from public.shifts where provider_id = '9fb00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fb00000-0000-4000-8000-0000000000d1', '9fb00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '23:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fb00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
-- Días contados desde el último que abre con n meses.
create function pg_temp.limite(meses int, mas int default 0) returns date language sql as $$
  select ((now() at time zone 'America/Mazatlan')::date + make_interval(months => meses))::date + mas
$$;
create function pg_temp.estado(p_dia date) returns text language sql as $$
  select state from public.service_calendar('9fb00000-0000-4000-8000-0000000000b1', p_dia, p_dia)
$$;
create function pg_temp.apartar(p_dia date) returns jsonb language sql as $$
  select public.create_booking('9fb00000-0000-4000-8000-0000000000b1', array[p_dia], '9fb00000-0000-4000-8000-0000000000d1', 80)
$$;
create function pg_temp.abrir(p_dia date, p_abrir boolean default true) returns jsonb language sql as $$
  select public.open_dates('9fb00000-0000-4000-8000-0000000000a1', array[p_dia], p_abrir)
$$;
create function pg_temp.sale(p_dia date) returns boolean language sql security definer as $$
  select exists (select 1 from private.free_offers(p_dia, null, 'salones') f
                 where f.provider_id = '9fb00000-0000-4000-8000-0000000000a1')
$$;

set local role authenticated;
select pg_temp.soy(1);
select is(public.booking_window('9fb00000-0000-4000-8000-0000000000a1') ->> 'meses', '12', 'sin elegir, 12 meses');
select is((public.booking_window('9fb00000-0000-4000-8000-0000000000a1') ->> 'hasta')::date, pg_temp.limite(12), 'cuenta desde hoy');
select is(pg_temp.estado(pg_temp.limite(12)), 'libre', 'el último día está abierto');
select is(pg_temp.estado(pg_temp.limite(12, 1)), 'sin_abrir', 'el siguiente no');
select ok(pg_temp.sale(pg_temp.limite(12)), 'el último día sale en la búsqueda');
select ok(not pg_temp.sale(pg_temp.limite(12, 1)), 'el siguiente no');
select is(public.check_availability('9fb00000-0000-4000-8000-0000000000a1', pg_temp.limite(12, 1)) ->> 'status', 'unavailable', 'tampoco está disponible');

select pg_temp.soy(2);
select lives_ok($$ select pg_temp.apartar(pg_temp.limite(12)) $$, 'se aparta el último día');
select throws_ok($$ select pg_temp.apartar(pg_temp.limite(12, 1)) $$, 'ORINV', null, 'no se aparta una fecha sin abrir');
select throws_ok($$ select public.reschedule_booking((select id from public.bookings where service_id = '9fb00000-0000-4000-8000-0000000000b1'),
  pg_temp.limite(12, 5), '9fb00000-0000-4000-8000-0000000000d1') $$, 'ORINV', 'Este proveedor todavía no abre el ' || to_char(pg_temp.limite(12, 5), 'DD/MM/YYYY'), 'ni se cambia a una');
select throws_ok($$ select pg_temp.abrir(pg_temp.limite(12, 1)) $$, 'ORFBD', null, 'otro no abre fechas');
select throws_ok($$ select public.set_booking_window('9fb00000-0000-4000-8000-0000000000a1', 24) $$, 'ORFBD', null, 'ni cambia el límite');
select throws_ok($$ select public.booking_window('9fb00000-0000-4000-8000-0000000000a1') $$, 'ORFBD', null, 'ni lo consulta');
select throws_ok($$ select * from public.provider_open_dates $$, '42501', null, 'la tabla no se lee directo');

-- Una fecha suelta
select pg_temp.soy(1);
select is(pg_temp.abrir(pg_temp.limite(12, 30)) #>> '{abiertas,0}', pg_temp.limite(12, 30)::text, 'abre una fecha lejana');
select is(pg_temp.estado(pg_temp.limite(12, 30)) || ' ' || pg_temp.estado(pg_temp.limite(12, 31)), 'libre sin_abrir', 'solo esa');
select ok(pg_temp.sale(pg_temp.limite(12, 30)), 'y sale en la búsqueda');
select is(pg_temp.abrir(pg_temp.limite(12, 30), false) -> 'abiertas', '[]'::jsonb, 'la vuelve a cerrar');
select is(pg_temp.abrir(current_date + 20) -> 'abiertas', '[]'::jsonb, 'abrir una que ya estaba abierta no guarda nada');
select throws_ok($$ select pg_temp.abrir(current_date - 5) $$, 'ORINV', null, 'no abre fechas pasadas');

-- Cambiar el límite
select throws_ok($$ select public.set_booking_window('9fb00000-0000-4000-8000-0000000000a1', 5) $$, 'ORINV', null, 'solo las opciones');
select is((public.set_booking_window('9fb00000-0000-4000-8000-0000000000a1', 3) ->> 'hasta')::date, pg_temp.limite(3), 'baja a 3 meses');
select is(pg_temp.estado(pg_temp.limite(3, 1)), 'sin_abrir', 'lo demás se cierra');
reset role;
select is((select status::text from public.bookings where service_id = '9fb00000-0000-4000-8000-0000000000b1'), 'confirmada', 'la reserva que ya tenía sigue igual');

select * from finish();
rollback;
