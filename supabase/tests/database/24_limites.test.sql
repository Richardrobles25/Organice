-- Pieza 1.11 · RF-095: límites de Configuración (solo un dueño los cambia).
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a5000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'limite' || n || '@ejemplo.test', now(), now(), now())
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
create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as finanzas;
select pg_temp.al_equipo((select dueno from c), 'dueno');
select pg_temp.al_equipo((select finanzas from c), 'finanzas');
grant select on c to authenticated;
set local role authenticated;

select pg_temp.como((select finanzas from c));
select is((public.configuracion_general() -> 'limites' ->> 'reembolso_dueno')::numeric, 5000::numeric,
  'Finanzas ve los límites');
select throws_ok($$ select public.cambiar_limite('reembolso_dueno', 8000, 'Más margen') $$, '42501',
  'Tu rol no permite esto', 'Finanzas no los cambia');

select pg_temp.como((select dueno from c));
select lives_ok($$ select public.cambiar_limite('reembolso_dueno', 8000, 'Más margen a Finanzas') $$,
  'Un dueño cambia un límite');
select is((public.configuracion_general() -> 'limites' ->> 'reembolso_dueno')::numeric, 8000::numeric,
  'Y queda guardado');
select throws_ok($$ select public.cambiar_limite('cancelacion_proveedor', 3, 'Prueba de rango') $$,
  '22023', 'Ese valor no es válido para este límite', 'No acepta una tasa de más de 100 %');
select throws_ok($$ select public.cambiar_limite('otra_cosa', 1, 'Prueba de clave') $$,
  '22023', 'Ese valor no es válido para este límite', 'No acepta límites que no existen');
reset role;
select ok(private.necesita_dueno('reembolso_dueno', 9000) and not private.necesita_dueno('reembolso_dueno', 7000),
  'Arriba del límite, un reembolso necesita a un dueño');

select * from finish();
rollback;
