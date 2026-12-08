-- Pieza 1.11 · Reportes de usuarios y casos de soporte.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a8000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'caso' || n || '@ejemplo.test', now(), now(), now())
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
  select pg_temp.cuenta(1) as soporte, pg_temp.cuenta(2) as finanzas, pg_temp.cuenta(3) as ana,
         pg_temp.cuenta(4) as luis;
select pg_temp.al_equipo((select soporte from c), 'soporte');
select pg_temp.al_equipo((select finanzas from c), 'finanzas');
create temp table r (id uuid);
create temp table k (id uuid);
grant select, insert on c, r, k to authenticated;
set local role authenticated;

-- ----- Reportes
select pg_temp.como((select ana from c));
select throws_ok($$ select public.reportar('perfil', (select ana from c), 'spam') $$, '22023',
  'No puedes reportar algo tuyo', 'Nadie se reporta a sí mismo');
insert into r select public.reportar('perfil', (select luis from c), 'acoso', 'Me escribe a diario');
select ok((select id from r) is not null, 'Un cliente reporta un perfil');
select throws_ok($$ select public.reportar('perfil', (select luis from c), 'acoso') $$, '23505',
  'Ya reportaste esto; lo estamos revisando', 'No se repite mientras está abierto');
select throws_ok($$ select * from public.reportes_lista() $$, '42501', null,
  'Un cliente no ve la cola de reportes');

select pg_temp.como((select soporte from c));
select is((select motivo from public.reportes_lista() where id = (select id from r)), 'acoso',
  'Moderación ve el reporte');
select throws_ok($$ select public.resolver_reporte((select id from r), 'resuelto', 'advertencia', '') $$,
  '22023', 'Escribe el motivo de la decisión', 'Decidir pide un motivo');
select lives_ok($$ select public.resolver_reporte((select id from r), 'resuelto', 'advertencia', 'Mensajes insistentes, se le advierte') $$,
  'Soporte resuelve con una advertencia');

reset role;
select is((select count(*)::int from public.notifications where type = 'aviso'
           and user_id in ((select ana from c), (select luis from c))), 2,
  'Le avisa a quien reportó y a quien se le advirtió');
set local role authenticated;

-- ----- Casos
select pg_temp.como((select finanzas from c));
select throws_ok($$ select * from public.casos_lista() $$, '42501', 'Tu rol no permite esto',
  'Finanzas no ve los casos');

select pg_temp.como((select soporte from c));
insert into k select public.crear_caso('caso3@ejemplo.test', 'No me llega el correo', 'correo', 'urgente',
  'Me registré ayer y no me llega nada.');
select is((select persona from public.casos_lista() where id = (select id from k)), null::text,
  'Si el correo tiene cuenta, el caso queda ligado a ella');
select ok((select vence from public.casos_lista() where id = (select id from k)) <= now() + interval '4 hours',
  'Un caso urgente vence en 4 horas');
select lives_ok($$ select public.comentar_caso((select id from k), 'respuesta', 'Ya te lo mandamos de nuevo.') $$,
  'Soporte responde');
select is((select estado from public.casos_lista() where id = (select id from k)), 'esperando_cliente',
  'Al responder queda esperando a la persona');
reset role;
select is((select data ->> 'texto' from public.notifications where user_id = (select ana from c)
           and data ? 'caso'), 'Ya te lo mandamos de nuevo.', 'La respuesta le llega en Notificaciones');

select * from finish();
rollback;
