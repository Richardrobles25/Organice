-- RF-064: "Avísame cuando abra".
begin;
create extension if not exists pgtap with schema extensions;
select plan(25);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fc00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'espera' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fc00000-0000-4000-8000-0000000000a1', '9fc00000-0000-4000-8000-000000000001', 'Salón Espera', 'salon-espera', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select '9fc00000-0000-4000-8000-0000000000b1', '9fc00000-0000-4000-8000-0000000000a1', id, 'Salón', true, false
from public.categories where slug = 'salones';
insert into public.prices (service_id, amount, unit) values ('9fc00000-0000-4000-8000-0000000000b1', 10000, 'fijo');
insert into public.resources (id, provider_id, name) values
  ('9fc00000-0000-4000-8000-0000000000c1', '9fc00000-0000-4000-8000-0000000000a1', 'Salón');
insert into public.service_resources (service_id, resource_id) values
  ('9fc00000-0000-4000-8000-0000000000b1', '9fc00000-0000-4000-8000-0000000000c1');
delete from public.shifts where provider_id = '9fc00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fc00000-0000-4000-8000-0000000000d1', '9fc00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '23:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fc00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
-- Días contados desde el último que abre con n meses.
create function pg_temp.limite(meses int, mas int default 0) returns date language sql as $$
  select ((now() at time zone 'America/Mazatlan')::date + make_interval(months => meses))::date + mas
$$;
create function pg_temp.estado(p_dia date) returns text language sql as $$
  select state from public.service_calendar('9fc00000-0000-4000-8000-0000000000b1', p_dia, p_dia)
$$;
create function pg_temp.esperar(p_dia date, p_si boolean default true) returns boolean language sql as $$
  select public.wait_date('9fc00000-0000-4000-8000-0000000000b1', p_dia, p_si)
$$;
create function pg_temp.avisos(n int) returns bigint language sql security definer as $$
  select count(*) from public.notifications where type = 'fecha_abierta'
    and user_id = ('9fc00000-0000-4000-8000-00000000000' || n)::uuid
$$;
create function pg_temp.esperas() returns bigint language sql security definer as $$
  select count(*) from public.date_waits where service_id = '9fc00000-0000-4000-8000-0000000000b1'
$$;
create function pg_temp.ventana() returns jsonb language sql as $$
  select public.booking_window('9fc00000-0000-4000-8000-0000000000a1')
$$;

set local role authenticated;
select pg_temp.soy(2);
select ok(pg_temp.esperar(pg_temp.limite(12, 10)), 'un cliente espera una fecha');
select lives_ok($$ select pg_temp.esperar(pg_temp.limite(12, 10)) $$, 'pedirlo dos veces no falla');
select pg_temp.esperar(pg_temp.limite(12, 11));
select is((select count(*) from public.date_waits), 2::bigint, 've las suyas');
select throws_ok($$ select pg_temp.esperar(current_date + 30) $$, 'ORNAL', null, 'no se espera una fecha que ya está abierta');
select throws_ok($$ select pg_temp.esperar(pg_temp.limite(72)) $$, 'ORINV', null, 'ni una de más de 5 años');
select throws_ok($$ insert into public.date_waits values (auth.uid(), '9fc00000-0000-4000-8000-0000000000b1', current_date) $$, '42501', null, 'la tabla no se escribe directo');
select throws_ok($$ select pg_temp.ventana() $$, 'ORFBD', null, 'un cliente no ve cuántos esperan');

select pg_temp.soy(3);
select pg_temp.esperar(pg_temp.limite(12, 10));
select is((select count(*) from public.date_waits), 1::bigint, 'nadie ve las de otros');
select pg_temp.esperar(pg_temp.limite(15));
select ok(not pg_temp.esperar(pg_temp.limite(15), false), 'la puede quitar');

select pg_temp.soy(1);
select throws_ok($$ select pg_temp.esperar(pg_temp.limite(12, 10)) $$, 'ORFBD', null, 'el dueño no espera su propia fecha');
select is(pg_temp.ventana() -> 'esperan', jsonb_build_array(
  jsonb_build_object('dia', pg_temp.limite(12, 10), 'personas', 2),
  jsonb_build_object('dia', pg_temp.limite(12, 11), 'personas', 1)), 'el dueño ve cuántas personas, sin nombres');
select is((select count(*) from public.date_waits), 0::bigint, 'y no puede leer quiénes');

-- Abrir a mano
select public.open_dates('9fc00000-0000-4000-8000-0000000000a1', array[pg_temp.limite(12, 10), pg_temp.limite(12, 11)]);
select is(pg_temp.avisos(2), 1::bigint, 'dos fechas abiertas juntas dan un solo aviso');
select is(pg_temp.avisos(3), 1::bigint, 'y avisa a cada quien');
select is(pg_temp.esperas(), 0::bigint, 'ya nadie espera');
select pg_temp.soy(2);
select is((select data ->> 'enlace' from public.notifications where type = 'fecha_abierta'),
  '/negocio/salon-espera?servicio=9fc00000-0000-4000-8000-0000000000b1&fecha=' || pg_temp.limite(12, 10), 'el aviso lleva a la ficha con la fecha');
select is((select (data ->> 'fechas')::int from public.notifications where type = 'fecha_abierta'), 2, 'y dice cuántas abrieron');

-- Subir el límite; una fecha bloqueada no avisa
select pg_temp.esperar(pg_temp.limite(14));
select pg_temp.esperar(pg_temp.limite(20));
select pg_temp.soy(3);
select pg_temp.esperar(pg_temp.limite(15));
select pg_temp.soy(1);
select public.block_dates('9fc00000-0000-4000-8000-0000000000a1', array[pg_temp.limite(15)]);
select public.set_booking_window('9fc00000-0000-4000-8000-0000000000a1', 18);
select is(pg_temp.avisos(2), 2::bigint, 'al subir el límite avisa de la que abrió');
select is(pg_temp.avisos(3), 1::bigint, 'si el día está bloqueado no avisa');
select is(pg_temp.esperas(), 1::bigint, 'la que sigue sin abrir se queda esperando');

-- El paso de los días (se simula moviendo la espera a una fecha que ya está abierta)
reset role;
update public.date_waits set day = current_date + 40 where user_id = '9fc00000-0000-4000-8000-000000000002';
insert into public.date_waits values ('9fc00000-0000-4000-8000-000000000003', '9fc00000-0000-4000-8000-0000000000b1', current_date - 9);
select is(private.avisar_esperas(), 1, 'la tarea diaria avisa de las que abrieron solas');
select is(pg_temp.esperas(), 0::bigint, 'y borra las que ya pasaron');
select is(private.avisar_esperas(), 0, 'no repite el aviso');

-- Cuenta borrada
insert into public.date_waits values ('9fc00000-0000-4000-8000-000000000002', '9fc00000-0000-4000-8000-0000000000b1', pg_temp.limite(20));
update public.profiles set status = 'eliminada' where id = '9fc00000-0000-4000-8000-000000000002';
select is(pg_temp.esperas(), 0::bigint, 'al borrar la cuenta se van sus esperas');
select ok(not has_function_privilege('anon', 'public.wait_date(uuid,date,boolean)', 'execute'), 'sin sesión no se puede esperar');

select * from finish();
rollback;
