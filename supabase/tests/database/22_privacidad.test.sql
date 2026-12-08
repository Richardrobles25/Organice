-- Pieza 1.11 · RF-109: solicitudes de privacidad (derechos ARCO) atendidas por Soporte y los dueños.
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data,
    created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a3000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'arco' || n || '@ejemplo.test', now(),
          jsonb_build_object('full_name', 'Persona ' || n), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid, minutos int default 0) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated',
    'aal', 'aal2', 'amr', json_build_array(json_build_object('method', 'totp',
    'timestamp', extract(epoch from now() - make_interval(mins => minutos))::bigint)))::text, true)
$$;
create function pg_temp.al_equipo(quien uuid, rol text) returns void language sql as $$
  delete from public.user_roles where profile_id = quien;
  insert into public.user_roles (profile_id, role) values (quien, rol);
  insert into public.staff_members (profile_id) values (quien);
$$;

create temp table c as
  select pg_temp.cuenta(1) as soporte, pg_temp.cuenta(2) as finanzas, pg_temp.cuenta(3) as ana,
         pg_temp.cuenta(4) as beto;
select pg_temp.al_equipo((select soporte from c), 'soporte');
select pg_temp.al_equipo((select finanzas from c), 'finanzas');
update public.profiles set phone = '3111234567', full_name = 'Ana', last_name = 'López'
where id = (select ana from c);
insert into public.favorites (user_id, provider_id)
select (select ana from c), id from public.providers limit 1;

create temp table s (nombre text, id uuid);
with x as (
  insert into public.privacy_requests (profile_id, type, details, created_at)
  values ((select ana from c), 'cancelacion', 'Borren mis datos', '2026-12-07 12:00-06')
  returning id)
insert into s select 'borrar', id from x;
with x as (
  insert into public.privacy_requests (profile_id, type) values ((select beto from c), 'rectificacion')
  returning id)
insert into s select 'corregir', id from x;
with x as (
  insert into public.privacy_requests (profile_id, type) values ((select finanzas from c), 'cancelacion')
  returning id)
insert into s select 'equipo', id from x;
grant select on c, s to authenticated;

select is((select due_on from public.privacy_requests where id = (select id from s where nombre = 'borrar')),
  '2027-01-04'::date, 'El plazo es de 20 días hábiles, sin fines de semana');

set local role authenticated;

-- Quién la ve
select pg_temp.como((select finanzas from c));
select throws_ok($$ select * from public.privacidad_lista() $$, '42501', 'Tu rol no permite esto',
  'Finanzas no ve las solicitudes de privacidad');
select pg_temp.como((select ana from c));
select throws_ok($$ select * from public.privacidad_lista() $$, '42501', 'Solo el equipo de ORGANICE',
  'Un cliente no ve las solicitudes de otros');
select pg_temp.como((select soporte from c));
select is((select count(*)::int from public.privacidad_lista() where id in (select id from s)), 3,
  'Soporte ve las solicitudes');
select is((select nombre from public.privacidad_lista() where id = (select id from s where nombre = 'borrar')),
  'Ana López', 'Con el nombre de la persona');

-- Datos de la persona
select is((public.privacidad_datos((select id from s where nombre = 'borrar')) -> 'perfil' ->> 'telefono'),
  '3111234567', 'Soporte ve sus datos para atenderla');
select is(jsonb_array_length(public.privacidad_datos((select id from s where nombre = 'borrar'), true) -> 'favoritos'),
  1, 'El archivo completo (Acceso) trae sus favoritos');

-- Corregir
select lives_ok($$ select public.privacidad_corregir((select id from s where nombre = 'corregir'),
  'Alberto', 'Ruiz', '3110000000') $$, 'Soporte corrige nombre y teléfono');
select is((select full_name from public.profiles where id = (select beto from c)), 'Alberto',
  'El nombre quedó corregido');
select pg_temp.como((select soporte from c), 30);
select throws_ok($$ select public.privacidad_corregir((select id from s where nombre = 'corregir'),
  'Otro', null, null) $$, 'ER2FA', null, 'Corregir pide el código reciente');
select pg_temp.como((select soporte from c));

-- Oposición
select lives_ok($$ select public.privacidad_sin_promociones((select id from s where nombre = 'corregir')) $$,
  'Soporte apaga las promociones');
reset role;
select is((select count(*)::int from public.notification_preferences
           where user_id = (select beto from c) and category = 'promociones' and not enabled), 4,
  'Por los cuatro canales');
set local role authenticated;
select pg_temp.como((select soporte from c));

-- Borrar
select throws_ok($$ select public.privacidad_borrar((select id from s where nombre = 'equipo')) $$,
  '22023', 'Es una cuenta del equipo de ORGANICE.', 'No borra una cuenta del equipo');
select lives_ok($$ select public.privacidad_borrar((select id from s where nombre = 'borrar')) $$,
  'Borra los datos de la persona');
reset role;
select is((select full_name || '|' || coalesce(phone, '-') || '|' || status from public.profiles
           where id = (select ana from c)), 'Cliente eliminado|-|eliminada', 'Su perfil queda sin datos');
select is((select count(*)::int from public.favorites where user_id = (select ana from c)), 0,
  'Sus favoritos se borran');
select ok((select email like 'eliminada+%@organice.invalid' and banned_until = 'infinity'
           from auth.users where id = (select ana from c)), 'Ya no puede entrar y su correo queda libre');
set local role authenticated;
select pg_temp.como((select soporte from c));

-- Cerrar
select throws_ok($$ select public.privacidad_cerrar((select id from s where nombre = 'borrar'), 'resuelta', 'ok') $$,
  '22023', 'Escribe la respuesta para la persona', 'Cerrar pide una respuesta');
select public.privacidad_cerrar((select id from s where nombre = 'borrar'), 'resuelta',
  'Borramos tus datos personales. Conservamos tus pagos sin tu nombre.');
select throws_ok($$ select public.privacidad_en_proceso((select id from s where nombre = 'borrar')) $$,
  '22023', 'Esa solicitud ya está cerrada', 'Una solicitud cerrada no se vuelve a abrir');

select * from finish();
rollback;
