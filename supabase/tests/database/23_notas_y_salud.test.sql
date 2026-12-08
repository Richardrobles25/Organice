-- Pieza 1.11 · Notas internas y salud del negocio en el panel del equipo.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data,
    created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a4000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'nota' || n || '@ejemplo.test', now(),
          jsonb_build_object('full_name', 'Persona ' || n), now(), now())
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
  select pg_temp.cuenta(1) as soporte, pg_temp.cuenta(2) as cliente,
         (select id from public.providers order by created_at limit 1) as negocio;
select pg_temp.al_equipo((select soporte from c), 'soporte');
grant select on c to authenticated;
set local role authenticated;

select pg_temp.como((select cliente from c));
select throws_ok($$ select * from public.notas_internas('provider', (select negocio from c)) $$,
  '42501', null, 'Un cliente no lee las notas del equipo');
select throws_ok($$ select public.agregar_nota('provider', (select negocio from c), 'Hola') $$,
  '42501', null, 'Ni las escribe');
select throws_ok($$ select * from public.internal_notes $$, '42501', null,
  'La tabla no se lee directo');

select pg_temp.como((select soporte from c));
select lives_ok($$ select public.agregar_nota('provider', (select negocio from c),
  'Llamó para avisar que cierra en enero.') $$, 'Soporte escribe una nota');
select is((select texto from public.notas_internas('provider', (select negocio from c)) limit 1),
  'Llamó para avisar que cierra en enero.', 'Y la lee');
select is((select roles from public.notas_internas('provider', (select negocio from c)) limit 1),
  array['soporte'], 'Con el rol de quien la escribió');
select throws_ok($$ select public.agregar_nota('provider', (select negocio from c), ' ') $$,
  '22023', 'Escribe la nota', 'Una nota vacía no se guarda');
select throws_ok($$ update public.internal_notes set body = 'otra' $$, '42501', null,
  'Las notas no se editan');

select ok((public.negocio_salud((select negocio from c)) ? 'tasa_cancelacion'),
  'Soporte ve la salud del negocio');
select is((public.negocio_salud((select negocio from c)) ->> 'limite_cancelacion')::numeric, 0.10,
  'Con el límite de cancelación de Configuración');

select * from finish();
rollback;
