-- Pieza 1.11 · RF-084 y RF-122: Soporte suspende como mucho 30 días y nunca bloquea; un dueño sí.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a2000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'sancion' || n || '@ejemplo.test', now(), now(), now())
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

set local role authenticated;

-- Soporte
select pg_temp.como((select soporte from c));
select lives_ok($$
  insert into public.user_sanctions (profile_id, type, reason, ends_at, admin_id)
  values ((select cliente from c), 'suspension', 'Prueba', now() + interval '30 days', (select cliente from c))
$$, 'Soporte suspende 30 días');
select is((select admin_id from public.user_sanctions where type = 'suspension'),
  (select soporte from c), 'La sanción queda a nombre de quien la puso, no de otro');
select throws_ok($$
  insert into public.user_sanctions (profile_id, type, reason, ends_at, admin_id)
  values ((select cliente from c), 'suspension', 'Prueba', now() + interval '31 days', (select soporte from c))
$$, '22023', 'Soporte puede suspender como máximo 30 días', 'Soporte no pasa de 30 días');
select throws_ok($$
  insert into public.user_sanctions (profile_id, type, reason, admin_id)
  values ((select cliente from c), 'suspension', 'Prueba', (select soporte from c))
$$, '22023', 'La suspensión necesita fecha de fin', 'Soporte no suspende sin fecha de fin');
select throws_ok($$
  insert into public.user_sanctions (profile_id, type, reason, admin_id)
  values ((select cliente from c), 'bloqueo', 'Prueba', (select soporte from c))
$$, '42501', 'Solo un dueño puede bloquear una cuenta para siempre', 'Soporte no bloquea');
select throws_ok($$
  update public.user_sanctions set ends_at = now() + interval '90 days' where type = 'suspension'
$$, '22023', 'Soporte puede suspender como máximo 30 días', 'Soporte no la alarga más de 30 días');

-- Dueño
select pg_temp.como((select dueno from c));
select lives_ok($$
  insert into public.user_sanctions (profile_id, type, reason, ends_at, admin_id)
  values ((select cliente from c), 'suspension', 'Prueba larga', now() + interval '90 days', (select dueno from c))
$$, 'Un dueño suspende más de 30 días');
select lives_ok($$
  insert into public.user_sanctions (profile_id, type, reason, admin_id)
  values ((select cliente from c), 'bloqueo', 'Prueba', (select dueno from c))
$$, 'Un dueño bloquea');

-- Soporte no quita el bloqueo del dueño
select pg_temp.como((select soporte from c));
select throws_ok($$ delete from public.user_sanctions where type = 'bloqueo' $$,
  '42501', 'Solo un dueño puede quitar un bloqueo', 'Soporte no quita un bloqueo');

select * from finish();
rollback;
