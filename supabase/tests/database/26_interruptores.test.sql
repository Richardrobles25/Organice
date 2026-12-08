-- Pieza 1.11 · Interruptores de funciones: solo un dueño los cambia y la base frena lo nuevo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a7000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'interruptor' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated',
    'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp',
    'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
create function pg_temp.al_equipo(quien uuid, rol text) returns void language sql as $$
  delete from public.user_roles where profile_id = quien;
  insert into public.user_roles (profile_id, role) values (quien, rol);
  insert into public.staff_members (profile_id) values (quien);
$$;
create temp table c as
  select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as soporte, pg_temp.cuenta(3) as cliente;
select pg_temp.al_equipo((select dueno from c), 'dueno');
select pg_temp.al_equipo((select soporte from c), 'soporte');
grant select on c to authenticated;

set local role anon;
select is((public.interruptores() ->> 'chat')::boolean, true, 'Sin sesión se lee qué está encendido');

set local role authenticated;
select pg_temp.como((select soporte from c));
select throws_ok($$ select public.cambiar_interruptor('chat', false, 'Falla del chat') $$, '42501',
  'Tu rol no permite esto', 'Soporte no apaga funciones');

select pg_temp.como((select dueno from c));
select throws_ok($$ select public.cambiar_interruptor('chat', false, '') $$, '22023',
  'Escribe el motivo del cambio', 'Pide un motivo');
select throws_ok($$ select public.cambiar_interruptor('otra', false, 'Prueba de clave') $$, '22023',
  'Ese interruptor no existe', 'No acepta interruptores que no existen');
select lives_ok($$ select public.cambiar_interruptor('registro_proveedores', false, 'Revisión de documentos atrasada') $$,
  'Un dueño pausa el registro de proveedores');
select is((select por from public.interruptores_detalle() where clave = 'registro_proveedores'),
  null::text, 'El detalle dice quién lo cambió (sin nombre en la prueba)');

reset role;
select throws_ok($$ insert into public.providers (owner_id, name, slug, state, municipality)
  values ((select cliente from c), 'Negocio nuevo', 'negocio-nuevo-interruptor', 'Nayarit', 'Tepic') $$,
  'P0001', 'El registro de proveedores está en pausa. Vuelve a intentarlo más tarde.',
  'Con el registro en pausa no se crea un negocio');

select * from finish();
rollback;
