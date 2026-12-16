-- RF-064: fechas que no se trabajan cada año (festivos de México y días propios).
begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', ('9fd00000-0000-4000-8000-00000000000' || n)::uuid,
  'authenticated', 'authenticated', 'anual' || n || '@ejemplo.test',
  '{"full_name": "Ana", "last_name": "García"}', now(), now() from generate_series(1, 3) n;
insert into public.providers (id, owner_id, name, slug, status, time_zone) values
  ('9fd00000-0000-4000-8000-0000000000a1', '9fd00000-0000-4000-8000-000000000001', 'Salón Anual', 'salon-anual', 'aprobado', 'America/Mazatlan');
insert into public.services (id, provider_id, category_id, name, active, requires_deposit)
select '9fd00000-0000-4000-8000-0000000000b1', '9fd00000-0000-4000-8000-0000000000a1', id, 'Salón', true, false
from public.categories where slug = 'salones';
insert into public.prices (service_id, amount, unit) values ('9fd00000-0000-4000-8000-0000000000b1', 10000, 'fijo');
insert into public.resources (id, provider_id, name) values
  ('9fd00000-0000-4000-8000-0000000000c1', '9fd00000-0000-4000-8000-0000000000a1', 'Salón');
insert into public.service_resources (service_id, resource_id) values
  ('9fd00000-0000-4000-8000-0000000000b1', '9fd00000-0000-4000-8000-0000000000c1');
delete from public.shifts where provider_id = '9fd00000-0000-4000-8000-0000000000a1';
insert into public.shifts (id, provider_id, name, start_time, end_time) values
  ('9fd00000-0000-4000-8000-0000000000d1', '9fd00000-0000-4000-8000-0000000000a1', 'Noche', '18:00', '23:00');

create function pg_temp.soy(n int) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', '9fd00000-0000-4000-8000-00000000000' || n, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.guardar(p_items jsonb) returns jsonb language sql as $$
  select public.save_yearly_closures('9fd00000-0000-4000-8000-0000000000a1', p_items)
$$;
create function pg_temp.lista(p_clave text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.list_yearly_closures('9fd00000-0000-4000-8000-0000000000a1')) x
  where coalesce(x ->> 'clave', x ->> 'nombre') = p_clave
$$;
create function pg_temp.prox(p_clave text) returns date language sql as $$
  select (pg_temp.lista(p_clave) ->> 'proxima')::date
$$;
create function pg_temp.cuantos(p_motivo text) returns bigint language sql security definer as $$
  select count(*) from public.calendar_blocks where provider_id = '9fd00000-0000-4000-8000-0000000000a1' and reason = p_motivo
$$;
create function pg_temp.estado(p_dia date, p_servicio text default 'b1') returns text language sql as $$
  select state from public.service_calendar(('9fd00000-0000-4000-8000-0000000000' || p_servicio)::uuid, p_dia, p_dia)
$$;

-- Cuántas Navidades caen en los próximos 5 años (6 si hoy es Navidad).
create function pg_temp.navidades() returns bigint language sql as $$
  select count(*) from (select (now() at time zone 'America/Mazatlan')::date as hoy) h,
    generate_series(2026, 2100) a
  where make_date(a, 12, 25) between h.hoy and (h.hoy + interval '5 years')::date
$$;

-- Fechas que se mueven
select is(private.fecha_anual('viernes_santo', null, null, 2027), '2027-03-26'::date, 'Viernes Santo 2027');
select is(private.fecha_anual('pascua', null, null, 2030), '2030-04-21'::date, 'Pascua 2030');
select is(private.fecha_anual('constitucion', null, null, 2027), '2027-02-01'::date, 'primer lunes de febrero');
select is(private.fecha_anual('juarez', null, null, 2027), '2027-03-15'::date, 'tercer lunes de marzo');
select is(private.fecha_anual('revolucion', null, null, 2027), '2027-11-15'::date, 'tercer lunes de noviembre');
select is(private.fecha_anual(null, 2, 29, 2027), '2027-02-28'::date, 'el 29 de febrero pasa al 28');
select is(private.fecha_anual(null, 2, 29, 2028), '2028-02-29'::date, 'y se queda en año bisiesto');
select ok(bool_and(private.fecha_anual(clave, null, null, 2027) is not null), 'todos los festivos tienen fecha') from private.festivos();

set local role authenticated;
select pg_temp.soy(1);
select is(jsonb_array_length(public.list_yearly_closures('9fd00000-0000-4000-8000-0000000000a1')), 19, 've toda la lista');
select is(pg_temp.lista('navidad') ->> 'activo', 'false', 'sin elegir nada');

-- Siempre, un año y un día propio
select is(pg_temp.guardar(jsonb_build_array(
  jsonb_build_object('clave', 'navidad'),
  jsonb_build_object('clave', 'viernes_santo', 'hasta', extract(year from pg_temp.prox('viernes_santo'))::int),
  jsonb_build_object('nombre', ' Aniversario ', 'mes', 6, 'dia', 3, 'hasta', extract(year from current_date)::int + 2))) ->> 'guardadas', '3', 'guarda tres fechas');
select is(pg_temp.cuantos('Navidad'), pg_temp.navidades(), 'siempre: los próximos 5 años');
select is(pg_temp.cuantos('Viernes Santo'), 1::bigint, 'solo la próxima vez');
select cmp_ok(pg_temp.cuantos('Aniversario'), '>=', 2::bigint, 'varios años');
select is(pg_temp.estado(pg_temp.prox('navidad')), 'cerrado', 'Navidad sale cerrada');
select set_config('prueba.navidad', pg_temp.prox('navidad')::text, true);
select pg_temp.soy(2);
select throws_ok($$ select public.create_booking('9fd00000-0000-4000-8000-0000000000b1', array[current_setting('prueba.navidad')::date], '9fd00000-0000-4000-8000-0000000000d1', 80) $$, 'ORTKN', null, 'ni aunque lo intente');
select throws_ok($$ select pg_temp.guardar('[]') $$, 'ORFBD', null, 'otro no cambia la lista');
select throws_ok($$ select * from public.yearly_closures $$, '42501', null, 'la tabla no se lee directo');

-- Guardar otra vez no repite; acortar y alargar
select pg_temp.soy(1);
select pg_temp.guardar(jsonb_build_array(pg_temp.lista('navidad'), pg_temp.lista('Aniversario')));
select is(pg_temp.cuantos('Navidad'), pg_temp.navidades(), 'guardar de nuevo no duplica');
select is(pg_temp.cuantos('Viernes Santo'), 0::bigint, 'lo que ya no viene se quita');
select is(pg_temp.estado(pg_temp.prox('viernes_santo')), 'libre', 'y se puede apartar');
select pg_temp.guardar(jsonb_build_array(jsonb_build_object('clave', 'navidad', 'hasta', extract(year from pg_temp.prox('navidad'))::int)));
select is(pg_temp.cuantos('Navidad'), 1::bigint, 'acortar quita los años de más');
select pg_temp.guardar('[{"clave": "navidad"}]');
select is(pg_temp.cuantos('Navidad'), pg_temp.navidades(), 'alargar los regresa');

-- Quitar un solo año desde el calendario no regresa
select is(public.unblock_dates((public.calendario_proveedor('9fd00000-0000-4000-8000-0000000000a1', pg_temp.prox('navidad'), pg_temp.prox('navidad')) #>> '{bloqueos,0,id}')::uuid), 1, 'quita solo este año');
select pg_temp.guardar('[{"clave": "navidad"}]');
select is(pg_temp.cuantos('Navidad'), pg_temp.navidades() - 1, 'y no vuelve al guardar');
select is(public.calendario_proveedor('9fd00000-0000-4000-8000-0000000000a1', current_date, current_date) -> 'cierres', '[]'::jsonb, 'no se mezcla con los bloqueos sueltos');

-- Reservas que ya existían
select pg_temp.soy(2);
select lives_ok($$ select public.create_booking('9fd00000-0000-4000-8000-0000000000b1', array[current_date + 20], '9fd00000-0000-4000-8000-0000000000d1', 80) $$, 'un cliente aparta');
select pg_temp.soy(1);
select is(pg_temp.guardar(jsonb_build_array(jsonb_build_object('nombre', 'Mi día', 'mes', extract(month from current_date + 20), 'dia', extract(day from current_date + 20)))) -> 'conflicts',
  jsonb_build_array(current_date + 20), 'avisa de la fecha que ya tiene reserva');

-- Errores
select throws_ok($$ select pg_temp.guardar('[{"nombre": "X", "mes": 4, "dia": 31}]') $$, 'ORINV', 'Esa fecha no existe en el calendario', '31 de abril no existe');
select throws_ok($$ select pg_temp.guardar('[{"clave": "halloween"}]') $$, 'ORINV', null, 'solo los de la lista');
select throws_ok($$ select pg_temp.guardar('[{"nombre": "  ", "mes": 4, "dia": 3}]') $$, 'ORINV', null, 'pide nombre');

-- Servicio nuevo y paso de los años
reset role;
insert into public.services (id, provider_id, category_id, name, active)
select '9fd00000-0000-4000-8000-0000000000b2', '9fd00000-0000-4000-8000-0000000000a1', id, 'Jardín', true from public.categories where slug = 'salones';
insert into public.resources (id, provider_id, name) values ('9fd00000-0000-4000-8000-0000000000c2', '9fd00000-0000-4000-8000-0000000000a1', 'Jardín');
insert into public.service_resources values ('9fd00000-0000-4000-8000-0000000000b2', '9fd00000-0000-4000-8000-0000000000c2');
select is(pg_temp.estado(current_date + 20, 'b2'), 'cerrado', 'un servicio nuevo también cierra ese día');
delete from public.calendar_blocks where reason = 'Mi día' and day > current_date + 1000;
update public.yearly_closures set filled_until = current_date + 1000 where name = 'Mi día';
select private.llenar_todos_anuales();
select is(pg_temp.cuantos('Mi día'), 5::bigint, 'la tarea diaria agrega los años que faltan');
select is((select count(*) from public.bookings where service_id = '9fd00000-0000-4000-8000-0000000000b1' and status = 'confirmada'), 1::bigint, 'la reserva que ya tenía sigue igual');

select * from finish();
rollback;
