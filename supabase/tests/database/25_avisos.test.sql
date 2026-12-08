-- Pieza 1.11 · Avisos masivos: quién los manda, a quién le llegan y qué se revisa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a6000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'aviso' || n || '@ejemplo.test', now(), now(), now())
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
  select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as finanzas, pg_temp.cuenta(3) as cliente,
         pg_temp.cuenta(4) as suspendido;
select pg_temp.al_equipo((select dueno from c), 'dueno');
select pg_temp.al_equipo((select finanzas from c), 'finanzas');
update public.profiles set status = 'suspendida' where id = (select suspendido from c);
grant select on c to authenticated;
set local role authenticated;

select pg_temp.como((select finanzas from c));
select throws_ok($$ select public.mandar_aviso('Hola a todos', 'Un aviso de prueba para todos.', 'todos') $$,
  '42501', 'Tu rol no permite esto', 'Finanzas no manda avisos');

select pg_temp.como((select dueno from c));
select throws_ok($$ select public.mandar_aviso('Hi', 'Un aviso de prueba para todos.', 'clientes') $$,
  '22023', 'Escribe el título del aviso', 'Pide un título');
select throws_ok($$ select public.mandar_aviso('Hola', 'Texto de prueba largo.', 'clientes', null, 'https://otro.sitio') $$,
  '22023', 'El enlace debe ser una página de ORGANICE, como /proveedor/servicios',
  'El enlace solo puede ser una página de ORGANICE');
select throws_ok($$ select public.mandar_aviso('Hola', 'Texto de prueba largo.', 'categoria') $$,
  '22023', 'Elige la categoría', 'Para una categoría pide cuál');
select ok(public.avisos_destinatarios('clientes') > 0, 'Cuenta a cuántas personas les llega');
select lives_ok($$ select public.mandar_aviso('Bienvenida a la beta', 'Gracias por probar ORGANICE con nosotros.', 'clientes', null, '/categorias') $$,
  'Un dueño manda un aviso a los clientes');
reset role;
select is((select data ->> 'titulo' from public.notifications
           where user_id = (select cliente from c) and type = 'aviso'),
  'Bienvenida a la beta', 'Al cliente le llega en Notificaciones');
select ok(not exists (select 1 from public.notifications
                      where user_id in ((select dueno from c), (select suspendido from c)) and type = 'aviso'),
  'No le llega al equipo ni a una cuenta suspendida');
select is((select count(*)::int from public.audit_logs where action = 'mandar_aviso'
           and actor_id = (select dueno from c)), 1, 'Queda en la bitácora');

select * from finish();
rollback;
