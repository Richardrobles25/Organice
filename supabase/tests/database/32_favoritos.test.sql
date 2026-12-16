-- Bloque A1 · RF-026: favoritos y lista compartida.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000321',
   'authenticated', 'authenticated', 'ana-favoritos@ejemplo.test', '{"full_name": "Ana María"}', now(), now()),
  ('00000000-0000-0000-0000-000000000000', '91000000-0000-4000-8000-000000000322',
   'authenticated', 'authenticated', 'beto-favoritos@ejemplo.test', '{"full_name": "Beto"}', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status) values
  ('93000000-0000-4000-8000-000000000321', '91000000-0000-4000-8000-000000000322', 'Salón Favorito', 'fav-uno', 'Centro', 'aprobado'),
  ('93000000-0000-4000-8000-000000000322', '91000000-0000-4000-8000-000000000322', 'Jardín Favorito', 'fav-dos', 'Centro', 'aprobado'),
  ('93000000-0000-4000-8000-000000000323', '91000000-0000-4000-8000-000000000322', 'Suspendido', 'fav-tres', 'Centro', 'suspendido');
insert into public.shifts (provider_id, name, start_time, end_time)
values ('93000000-0000-4000-8000-000000000321', 'Mañana', '09:00', '15:00');
insert into public.resources (id, provider_id, name)
values ('95000000-0000-4000-8000-000000000321', '93000000-0000-4000-8000-000000000321', 'Salón');
insert into public.services (id, provider_id, category_id, name, capacity_max)
select v.id::uuid, v.proveedor::uuid, c.id, 'Renta', 200
  from public.categories c,
       (values ('94000000-0000-4000-8000-000000000321', '93000000-0000-4000-8000-000000000321'),
               ('94000000-0000-4000-8000-000000000322', '93000000-0000-4000-8000-000000000322'),
               ('94000000-0000-4000-8000-000000000323', '93000000-0000-4000-8000-000000000323')) as v(id, proveedor)
 where c.slug = 'salones';
insert into public.service_resources (service_id, resource_id)
values ('94000000-0000-4000-8000-000000000321', '95000000-0000-4000-8000-000000000321');
insert into public.prices (service_id, unit, amount)
values ('94000000-0000-4000-8000-000000000321', 'fijo', 12000);

create function pg_temp.soy(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create temp table compartido (token text);
grant all on compartido to authenticated, anon;

-- Ana guarda tres negocios (uno está suspendido).
select pg_temp.soy('91000000-0000-4000-8000-000000000321');
set local role authenticated;
insert into public.favorites (user_id, provider_id, created_at) values
  ('91000000-0000-4000-8000-000000000321', '93000000-0000-4000-8000-000000000321', now() - interval '2 hours'),
  ('91000000-0000-4000-8000-000000000321', '93000000-0000-4000-8000-000000000322', now() - interval '1 hour'),
  ('91000000-0000-4000-8000-000000000321', '93000000-0000-4000-8000-000000000323', now());
select throws_ok(
  $$ insert into public.favorites (user_id, provider_id)
     values ('91000000-0000-4000-8000-000000000322', '93000000-0000-4000-8000-000000000321') $$,
  '42501', null, 'nadie puede guardar favoritos a nombre de otra persona');

select results_eq(
  $$ select slug, is_free from public.my_favorites() $$,
  $$ values ('fav-dos', null::boolean), ('fav-uno', null) $$,
  'mis favoritos: del más reciente al más viejo; los suspendidos no salen');
select results_eq(
  $$ select category_slug, capacity_max, price_from, price_unit from public.my_favorites() where slug = 'fav-uno' $$,
  $$ values ('salones', 200, 12000::numeric, 'fijo') $$, 'trae lo que enseña la tarjeta');
select results_eq(
  $$ select slug, is_free from public.my_favorites('2031-03-10') $$,
  $$ values ('fav-dos', false), ('fav-uno', true) $$, 'con fecha dice quién está libre');

insert into compartido select public.share_favorites();
select ok((select char_length(token) = 32 from compartido), 'compartir da un código largo');
select is(public.share_favorites(), (select token from compartido), 'si ya compartió, da el mismo enlace');

-- Beto no ve los favoritos de Ana, salvo con el enlace.
select pg_temp.soy('91000000-0000-4000-8000-000000000322');
select is_empty($$ select 1 from public.my_favorites() $$, 'otra persona no ve mis favoritos');
select is_empty($$ select 1 from public.favorite_shares $$, 'ni mis enlaces');

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select results_eq(
  $$ select slug, owner_name from public.shared_favorites((select token from compartido)) $$,
  $$ values ('fav-dos', 'Ana'), ('fav-uno', 'Ana') $$,
  'con el enlace se ve la lista sin cuenta, y solo el nombre de pila');
select is_empty($$ select 1 from public.shared_favorites('no-existe-este-codigo-00000000') $$,
  'un código que no existe no enseña nada');
select throws_ok($$ select * from public.my_favorites() $$, '42501', null,
  'sin cuenta no hay "mis favoritos"');

reset role;
update public.favorite_shares set expires_at = now() - interval '1 minute';
select is_empty($$ select 1 from public.shared_favorites((select token from compartido)) $$,
  'un enlace vencido deja de funcionar');

select * from finish();
rollback;
