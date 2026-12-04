-- Bloque B1 · RF-095: comisión propia por negocio, que fija solo administración.
begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9e000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'comision' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated', 'aal', 'aal2',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;

create temp table c as select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as admin;
-- Cuenta del equipo con rol de dueño (1.11); las sesiones de prueba entran con dos pasos.
update public.user_roles set role = 'dueno' where profile_id = (select admin from c);
insert into public.staff_members (profile_id) select admin from c;
create temp table n (id uuid);
grant select on c, n to authenticated;
grant insert on n to authenticated;

set local role authenticated;
select pg_temp.como((select dueno from c));
insert into n select public.guardar_negocio('Fundador SA', array['mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550103', null);

select is((select comision from public.mis_cuotas()), 0.07::numeric, 'sin comisión propia paga la general (7 %)');
select is(public.mis_permisos(), null, 'el dueño del negocio no es del equipo');
select throws_ok(format($$ select public.fijar_comision(%L, 0, 'yo mismo') $$, (select id from n)),
  '42501', null, 'el dueño no puede ponerse comisión');
select throws_ok($$ select * from public.admin_negocios() $$, '42501', null, 'ni ver el panel de negocios');
select throws_ok($$ select commission_rate from public.providers $$, '42501', null,
  'ni leer la columna de comisión directo');

select pg_temp.como((select admin from c));
select ok(public.mis_permisos() -> 'permisos' ? 'configurar', 'la cuenta de dueño puede configurar');
select lives_ok(format($$ select public.fijar_comision(%L, 0.02, 'Proveedor fundador') $$, (select id from n)),
  'administración pone 2 % a un fundador');
select is((select comision from public.admin_negocios() where id = (select id from n)), 0.02::numeric,
  'el panel muestra su comisión');
select throws_ok(format($$ select public.fijar_comision(%L, 0.10, 'más alta') $$, (select id from n)),
  '22023', null, 'no puede ser mayor que la general');
select throws_ok(format($$ select public.fijar_comision(%L, 0.01, '') $$, (select id from n)),
  '22023', null, 'pide el motivo');

select pg_temp.como((select dueno from c));
select is((select comision from public.mis_cuotas()), 0.02::numeric, 'el dueño ve su comisión de 2 %');

reset role;
select is((select after ->> 'motivo' from public.audit_logs
           where action = 'fijar_comision' and entity_id = (select id from n)), 'Proveedor fundador',
  'el cambio queda en la bitácora con su motivo');

select * from finish();
rollback;
