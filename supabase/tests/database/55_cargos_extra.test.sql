-- RF-062 y RF-063 · Cargos extra con precio fijo: el proveedor los da de alta, el cliente los agrega
-- al apartar y la reserva guarda el nombre y el precio de ese día.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', ('ce000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'extra' || n || '@ejemplo.test', now(), now(), now()) returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table d as select a.id as uno, b.id as dos, p.id as negocio, p.owner_id as dueno,
  pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as luis,
  (select id from public.shifts where provider_id = p.id order by start_time limit 1) as turno,
  '40000000-0000-4000-8000-000000000001'::uuid as ajeno, current_date + 1000 as dia
from public.services a join public.providers p on p.id = a.provider_id, public.services b
where a.id = '40000000-0000-4000-8000-000000000009' and b.id = '40000000-0000-4000-8000-000000000010';
create temp table r (nombre text primary key, datos jsonb);
grant select on d to authenticated, anon;
grant select, insert on r to authenticated;
update public.services set requires_deposit = false, deposit_pct = 30, capacity_max = null, multi_day_max = 3,
  multi_day_discount_pct = 10, multi_day_discount_from = 2 from d where id in (d.uno, d.dos);
create function pg_temp.id(n text) returns uuid language sql security definer as $$
  select a.id from public.service_addons a, d where a.service_id = d.uno and a.name = n
$$;
create function pg_temp.res(n text) returns uuid language sql as $$
  select (datos -> 'bookings' -> 0 ->> 'id')::uuid from r where nombre = n
$$;
create function pg_temp.apartar(desde date, extras jsonb default null, dias int default 1, invitados int default 50, paquete uuid[] default null)
returns jsonb language sql as $$
  select public.create_booking(d.uno, array[desde], d.turno, invitados, p_days => dias, p_package => paquete, p_addons => extras) from d
$$;
create function pg_temp.total(b uuid) returns numeric language sql security definer as $$ select total from public.bookings where id = b $$;
create function pg_temp.precio(s uuid, inv int default 50) returns numeric language sql security definer as $$
  select round(private.precio_reserva(s, d.dia, d.turno, inv), 2) from d
$$;

-- =========================================================== El proveedor los da de alta
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero","precio":500}]') $$, '42501', null,
  'Nadie cambia los extras de otro negocio');
select throws_ok($$ insert into public.service_addons (service_id, name, price) select uno, 'Directo', 1 from d $$, '42501', null,
  'Un cliente no escribe la tabla');
select pg_temp.como((select dueno from d));
select throws_ok($$ insert into public.service_addons (service_id, name, price) select uno, 'Directo', 1 from d $$, '42501', null,
  'El proveedor tampoco escribe directo: pasa por fijar_extras');
select throws_ok($$ select public.fijar_extras((select ajeno from d), '[]') $$, '42501', null, 'Ni los de otro negocio');
select lives_ok($$ select public.fijar_extras((select uno from d),
  '[{"nombre":"  Hora   extra ","precio":800},{"nombre":"Mesero","precio":500.50,"maximo":10}]') $$, 'Guarda sus extras');
select results_eq($$ select name, price, max_quantity from public.service_addons where service_id = (select uno from d) order by created_at $$,
  $$ values ('Hora extra', 800.00, 1), ('Mesero', 500.50, 10) $$, 'Quedan en orden, con su máximo (1 si no lo dice)');
reset role;
create temp table antes as select pg_temp.id('Mesero') as mesero, pg_temp.id('Hora extra') as hora;
grant select on antes to authenticated;
set local role authenticated;
select public.fijar_extras((select uno from d), '[{"nombre":"hora extra","precio":900},{"nombre":"Mesero","precio":500,"maximo":10}]');
select results_eq($$ select a.id from public.service_addons a where service_id = (select uno from d) order by created_at $$,
  $$ select hora from antes union all select mesero from antes $$, 'Guardar otra vez conserva los mismos (por nombre)');
select public.fijar_extras((select uno from d), jsonb_build_array(
  jsonb_build_object('id', (select mesero from antes), 'nombre', 'Hora extra', 'precio', 500, 'maximo', 10),
  jsonb_build_object('id', (select hora from antes), 'nombre', 'Mesero', 'precio', 900)));
select is(pg_temp.id('Hora extra'), (select mesero from antes), 'Se pueden intercambiar los nombres');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero","precio":0}]') $$, '22023', null, 'El precio es mayor a cero');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero"}]') $$, '22023', null, 'El precio es obligatorio');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"M","precio":5}]') $$, '22023', null, 'El nombre también');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero","precio":5,"maximo":51}]') $$, '22023', null, 'Máximo hasta 50');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero","precio":5},{"nombre":"MESERO","precio":6}]') $$, '22023', null, 'Sin nombres repetidos');
select throws_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Llama al 3111234567","precio":5}]') $$, '22023', null, 'Sin datos de contacto');
select is((select count(*)::int from public.service_addons where service_id = (select uno from d)), 2, 'Si algo está mal no cambia nada');
select public.fijar_extras((select uno from d), '[{"nombre":"Hora extra","precio":800},{"nombre":"Mesero","precio":500,"maximo":10}]');
select public.fijar_extras((select dos from d), '[{"nombre":"De otro","precio":100}]');

-- =========================================================== El cliente los agrega
set local role anon;
select is((select count(*)::int from public.service_addons where service_id = (select uno from d)), 2, 'Cualquiera los ve en un servicio publicado');
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ select pg_temp.apartar((select dia from d), jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'cantidad', 1))) $$,
  'ORNAL', null, 'Un extra que no existe no se aparta');
select throws_ok($$ select pg_temp.apartar((select dia from d), (select jsonb_build_array(jsonb_build_object('id', a.id, 'cantidad', 1))
  from public.service_addons a, d where a.service_id = d.dos)) $$, 'ORNAL', null, 'Ni el de otro servicio');
select throws_ok($$ select pg_temp.apartar((select dia from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 11))) $$,
  'ORINV', null, 'No pasa del máximo');
select throws_ok($$ select pg_temp.apartar((select dia from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', -1))) $$,
  'ORINV', null, 'Una cantidad negativa no baja el precio');
select throws_ok($$ select pg_temp.apartar((select dia from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 1),
  jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 10))) $$, 'ORINV', null, 'Ni se repite para pasarse');
select throws_ok($$ select pg_temp.apartar((select dia from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 1, 'precio', 400))) $$,
  'ORNAL', null, 'Si el precio cambió mientras apartaba, se le avisa');
select throws_ok($$ select public.create_booking(d.uno, array[d.dia, d.dia + 1], d.turno, 50,
  p_addons => jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 1))) from d $$, 'ORINV', null, 'Solo con una fecha');
select is((select count(*)::int from public.bookings where user_id = (select ana from d)), 0, 'Ningún intento fallido dejó una reserva');

insert into r select 'normal', pg_temp.apartar((select dia from d), jsonb_build_array(
  jsonb_build_object('id', pg_temp.id('Hora extra'), 'cantidad', 1, 'precio', 800),
  jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 3, 'precio', 500)));
select is(pg_temp.total(pg_temp.res('normal')), pg_temp.precio((select uno from d)) + 2300, 'El total suma los extras');
select is((select (datos ->> 'depositTotal')::numeric from r where nombre = 'normal'),
  greatest(500, round(pg_temp.total(pg_temp.res('normal')) * 0.30, 2)), 'El anticipo sale del total con extras');
reset role;
select is((select commission_amount from public.bookings where id = pg_temp.res('normal')),
  (select round(total * commission_rate, 2) from public.bookings where id = pg_temp.res('normal')), 'La comisión también');
set local role authenticated;
select results_eq($$ select name, quantity, price from public.booking_addons where booking_id = pg_temp.res('normal') order by name $$,
  $$ values ('Hora extra', 1, 800.00), ('Mesero', 3, 500.00) $$, 'El cliente ve lo que agregó');
select throws_ok($$ update public.booking_addons set price = 1 $$, '42501', null, 'Nadie cambia un extra ya apartado');

insert into r select 'dias', pg_temp.apartar((select dia + 10 from d), null, 2);
insert into r select 'dias_extra', pg_temp.apartar((select dia + 17 from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 2)), 2);
select is(pg_temp.total(pg_temp.res('dias_extra')) - pg_temp.total(pg_temp.res('dias')), 1000::numeric,
  'En una renta de varios días se cobra una vez y sin el descuento por días');

-- Con paquete: el descuento es solo sobre los servicios.
reset role;
insert into public.service_combos (provider_id, service_a, service_b, discount_pct) select negocio, least(uno, dos), greatest(uno, dos), 10 from d;
delete from public.service_resources sr using d where sr.service_id = d.dos;
with n as (insert into public.resources (provider_id, name) select negocio, 'Equipo dos' from d returning id)
insert into public.service_resources (service_id, resource_id) select d.dos, n.id from n, d;
set local role authenticated;
insert into r select 'paquete', pg_temp.apartar((select dia + 1 from d), jsonb_build_array(jsonb_build_object('id', pg_temp.id('Mesero'), 'cantidad', 1)), 1, 50, array[(select dos from d)]);
select is(pg_temp.total(pg_temp.res('paquete')),
  round(pg_temp.precio((select uno from d)) * 0.9, 2) + round(pg_temp.precio((select dos from d)) * 0.9, 2) + 500, 'Con paquete, el extra no lleva descuento');

select pg_temp.como((select luis from d));
select is((select count(*)::int from public.booking_addons), 0, 'Otro cliente no ve esos extras');

-- =========================================================== Lo que ve y puede cambiar el proveedor
select pg_temp.como((select dueno from d));
select is((public.reserva_proveedor(pg_temp.res('normal')) -> 'extras' -> 1 ->> 'cantidad')::int, 3, 'El proveedor ve qué tiene que llevar');
select is((public.reserva_proveedor(pg_temp.res('dias')) -> 'extras'), '[]'::jsonb, 'Sin extras, lista vacía');
select public.modificar_reserva(pg_temp.res('normal'), 80);
select is((select (after ->> 'total')::numeric from public.booking_changes where booking_id = pg_temp.res('normal')),
  pg_temp.precio((select uno from d), 80) + 2300, 'Cambiar los invitados no pierde los extras');
select lives_ok($$ select public.fijar_extras((select uno from d), '[{"nombre":"Mesero","precio":700,"maximo":2}]') $$,
  'Puede quitar o encarecer un extra aunque ya lo hayan contratado');
select is((public.reserva_proveedor(pg_temp.res('normal')) -> 'extras' -> 0),
  '{"nombre":"Hora extra","precio":800.00,"cantidad":1}'::jsonb, 'La reserva conserva el que se quitó');
select is((public.reserva_proveedor(pg_temp.res('normal')) -> 'extras' -> 1 ->> 'precio')::numeric, 500::numeric, 'Y el precio de ese día');

-- =========================================================== Permisos
reset role;
select ok(not has_function_privilege('anon', 'public.fijar_extras(uuid, jsonb)', 'execute'), 'Sin sesión no se guardan extras');
select ok(not has_function_privilege('anon', 'public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb, time)', 'execute'), 'Ni se aparta');
select is((select count(*)::int from pg_proc where proname = 'create_booking'), 1, 'Hay una sola forma de apartar');
select * from finish();
rollback;
