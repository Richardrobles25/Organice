-- Pieza 1.11 · RF-122 a RF-124 y RF-008: roles del equipo interno (Dueño, Soporte y Finanzas).
begin;
create extension if not exists pgtap with schema extensions;
select plan(40);

create function pg_temp.cuenta(n int, correo text default null) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, raw_user_meta_data,
    created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('a1000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', coalesce(correo, 'equipo' || n || '@ejemplo.test'), now(),
          jsonb_build_object('full_name', 'Prueba ' || n), now(), now())
  returning id
$$;
-- Sesión de prueba: con o sin los dos pasos, y con el código escrito hace `minutos`.
create function pg_temp.como(quien uuid, dos_pasos boolean default true, minutos int default 0)
returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object(
    'sub', quien, 'role', 'authenticated', 'aal', case when dos_pasos then 'aal2' else 'aal1' end,
    'amr', case when dos_pasos then json_build_array(json_build_object('method', 'totp',
      'timestamp', extract(epoch from now() - make_interval(mins => minutos))::bigint))
      else json_build_array(json_build_object('method', 'password',
      'timestamp', extract(epoch from now())::bigint)) end)::text, true)
$$;
create function pg_temp.al_equipo(quien uuid, rol text, solo_lectura boolean default false)
returns void language sql as $$
  delete from public.user_roles where profile_id = quien;
  insert into public.user_roles (profile_id, role) values (quien, rol);
  insert into public.staff_members (profile_id, read_only) values (quien, solo_lectura);
$$;

create temp table c as
  select pg_temp.cuenta(1) as dueno, pg_temp.cuenta(2) as soporte, pg_temp.cuenta(3) as finanzas,
         pg_temp.cuenta(4) as lectura, pg_temp.cuenta(5) as cliente;
select pg_temp.al_equipo((select dueno from c), 'dueno');
select pg_temp.al_equipo((select soporte from c), 'soporte');
select pg_temp.al_equipo((select finanzas from c), 'finanzas');
select pg_temp.al_equipo((select lectura from c), 'finanzas', true);
create temp table n (id uuid);
create temp table inv (id uuid);
grant select on c, n, inv to authenticated;
grant insert on n, inv to authenticated;

-- Un negocio con su solicitud enviada, para revisarlo.
-- Sin el video del rostro, que tiene sus propias pruebas (41).
update public.app_settings set value = jsonb_set(value, '{video_rostro}', 'false') where key = 'interruptores';
set local role authenticated;
select pg_temp.como((select cliente from c));
insert into n select public.guardar_negocio('Salón Equipo', array['mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550120', null);
select public.guardar_documento(t, 'proveedores/' || (select id from n) || '/documentos/' || t || '.pdf', t || '.pdf', 100)
from unnest(array['identificacion', 'comprobante_domicilio', 'constancia_fiscal']) t;
select public.enviar_solicitud();

-- ============================================================ Dos pasos
select pg_temp.como((select dueno from c), false);
select is(public.mis_permisos() -> 'roles', '["dueno"]'::jsonb,
  'sin los dos pasos, la app ya sabe que es del equipo');
select throws_ok($$ select * from public.admin_solicitudes() $$, 'ER2FA', null,
  'sin los dos pasos no ve las solicitudes');
select ok(not private.tiene_permiso('ver_dinero'), 'sin los dos pasos no tiene ningún permiso');

-- ============================================================ Soporte
select pg_temp.como((select soporte from c));
select ok(public.mis_permisos() -> 'permisos' ? 'aprobar_negocios', 'soporte: aprueba negocios');
select ok(not (public.mis_permisos() -> 'permisos' ? 'ver_dinero'), 'soporte: no ve dinero');
select is((select count(*)::int from public.admin_solicitudes() where id = (select id from n)), 1,
  'soporte: ve la solicitud');
select is((select comision from public.admin_negocios() where id = (select id from n)), null,
  'soporte: ve los negocios sin su comisión');
select is((select count(*)::int from public.bookings), 0, 'soporte: no lee reservas con montos');
select is((select count(*)::int from public.payments), 0, 'soporte: no lee pagos');
select throws_ok($$ select * from public.bitacora() $$, '42501', null, 'soporte: no lee la bitácora');
select throws_ok($$ select * from public.equipo_lista() $$, '42501', null, 'soporte: no ve el equipo');
select throws_ok(format($$ select public.fijar_comision(%L, 0, 'fundador') $$, (select id from n)),
  '42501', null, 'soporte: no cambia comisiones');
select lives_ok(format($$ select public.admin_revisar_negocio(%L, 'aprobado', null) $$, (select id from n)),
  'soporte: aprueba el negocio');

-- ============================================================ Finanzas
select pg_temp.como((select finanzas from c));
select throws_ok($$ select * from public.admin_solicitudes() $$, '42501', null,
  'finanzas: no revisa solicitudes');
select is((select comision from public.admin_negocios() where id = (select id from n)), 0.07::numeric,
  'finanzas: ve la comisión de cada negocio');
select ok((select count(*) from public.app_settings) > 0, 'finanzas: lee la configuración');
select is((select count(*)::int from public.messages), 0, 'finanzas: no lee chats');
select is((select count(*)::int from public.provider_documents where provider_id = (select id from n)), 0,
  'finanzas: no ve los documentos de identidad');
select ok(private.tiene_permiso('reembolsar'), 'finanzas: puede reembolsar');
select throws_ok(format($$ select public.fijar_comision(%L, 0, 'fundador') $$, (select id from n)),
  '42501', null, 'finanzas: no cambia comisiones');

select pg_temp.como((select lectura from c));
select ok(private.tiene_permiso('ver_dinero') and not private.tiene_permiso('reembolsar'),
  'finanzas en solo lectura: ve el dinero pero no reembolsa');

-- ============================================================ Dueño: comisiones con código reciente
select pg_temp.como((select dueno from c), true, 30);
select throws_ok(format($$ select public.fijar_comision(%L, 0.02, 'fundador') $$, (select id from n)),
  'ER2FA', null, 'dueño: con el código de hace 30 minutos, vuelve a pedirlo');
select pg_temp.como((select dueno from c));
select lives_ok(format($$ select public.fijar_comision(%L, 0.02, 'fundador') $$, (select id from n)),
  'dueño: con el código reciente, cambia la comisión');
select is((select actor_roles from public.audit_logs where action = 'fijar_comision'
           and entity_id = (select id from n)), array['dueno'],
  'la bitácora anota el rol de quien lo hizo');

-- ============================================================ Equipo: invitar y aceptar
select throws_ok($$ select public.invitar_al_equipo('nueva@ejemplo.test', 'Nueva', array['dueno']) $$,
  '22023', null, 'nadie invita a otro dueño');
select throws_ok($$ select public.invitar_al_equipo('equipo5@ejemplo.test', 'Cliente', array['soporte']) $$,
  '23505', null, 'no se invita un correo que ya tiene cuenta personal');
select throws_ok($$ select public.invitar_al_equipo('nueva@ejemplo.test', 'Nueva', array['soporte'], true) $$,
  '22023', null, 'solo lectura es solo para Finanzas');
insert into inv select public.invitar_al_equipo('Nueva@Ejemplo.test ', 'Nueva Soporte', array['soporte']);
select is((select count(*)::int from public.equipo_invitaciones() where correo = 'nueva@ejemplo.test'), 1,
  'dueño: ve la invitación pendiente');

reset role;
create temp table nueva as select pg_temp.cuenta(6, 'nueva@ejemplo.test') as id;
grant select on nueva to authenticated;
set local role authenticated;
select pg_temp.como((select id from nueva), false);
select throws_ok($$ select public.aceptar_invitacion() $$, 'ER2FA', null,
  'sin activar los dos pasos no entra al equipo');
select pg_temp.como((select id from nueva));
select is(public.aceptar_invitacion() -> 'roles', '["soporte"]'::jsonb, 'acepta la invitación como Soporte');
select is((select array_agg(role order by role) from public.user_roles where profile_id = (select id from nueva)),
  array['soporte'], 'su cuenta ya no tiene modo cliente');
select throws_ok($$ select public.guardar_negocio('Mío', array['mobiliario'], 'Nayarit', 'Tepic', null,
  'America/Mazatlan', '3115550121', null) $$, '42501', null, 'una cuenta del equipo no abre negocio');

-- ============================================================ Equipo: cambiar, suspender
select pg_temp.como((select dueno from c));
select throws_ok(format($$ select public.cambiar_roles(%L, array['soporte']) $$, (select dueno from c)),
  '42501', null, 'a un dueño no se le cambia nada desde la app');
select lives_ok(format($$ select public.cambiar_roles(%L, array['soporte', 'finanzas']) $$,
  (select id from nueva)), 'dueño: le da Soporte y Finanzas');
select lives_ok(format($$ select public.suspender_del_equipo(%L, 'Ya no trabaja aquí') $$,
  (select soporte from c)), 'dueño: suspende a Soporte');

select pg_temp.como((select soporte from c));
select throws_ok($$ select * from public.admin_solicitudes() $$, '42501', null,
  'suspendida, la cuenta pierde sus permisos al instante');

select pg_temp.como((select dueno from c));
select lives_ok(format($$ select public.reactivar_en_equipo(%L) $$, (select soporte from c)),
  'dueño: la reactiva');
select ok((select count(*) from public.equipo_lista()) >= 5, 'dueño: ve a todo el equipo');

-- ============================================================ Bitácora
select ok((select count(*) from public.bitacora(p_accion => 'suspender_del_equipo')
           where entidad_id = (select soporte from c)) = 1,
  'dueño: ve en la bitácora la suspensión');
select pg_temp.como((select finanzas from c));
select is((select count(*)::int from public.bitacora()
            where accion in ('invitar_al_equipo', 'suspender_del_equipo', 'cambiar_roles', 'revisar_negocio')), 0,
  'finanzas: en la bitácora solo ve lo de dinero');

select * from finish();
rollback;
