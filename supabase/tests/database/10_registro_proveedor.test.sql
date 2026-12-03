-- Bloque B1 · RF-056: paso 1 del registro de proveedor (guardar_negocio y mi_negocio).
begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.cuenta(n int, tipo text) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9a000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'negocio' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba', 'account_type', tipo), now(), now())
  returning id
$$;

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

create temp table c as select
  pg_temp.cuenta(1, 'proveedor') as proveedor,
  pg_temp.cuenta(2, 'usuario') as usuario;
grant select on c to authenticated, anon;

create temp table n (id uuid);
grant select, insert on n to authenticated, anon;

set local role authenticated;

-- Misma cuenta, dos modos: una cuenta de cliente que registra su negocio queda también como proveedor.
select pg_temp.como((select usuario from c));
select isnt(public.guardar_negocio('Salón Uno', array['salones'], 'Nayarit', 'Tepic', null,
              'America/Mazatlan', '311 555 0198', null), null,
  'una cuenta de cliente puede registrar su negocio');
select results_eq(
  $$ select role from public.user_roles where profile_id = (select usuario from c) order by role $$,
  $$ values ('proveedor'), ('usuario') $$,
  'y conserva su rol de cliente además del de proveedor');

-- El proveedor crea su borrador.
select pg_temp.como((select proveedor from c));
insert into n select public.guardar_negocio(' Salón Las Jácarandas ', array['salones', 'catering'],
  'Nayarit', 'Tepic', 'Centro', 'America/Mazatlan', '+52 311 555 0198', 'Jardín para 150 personas.');
select isnt((select id from n), null, 'crea el negocio y devuelve su id');

select is((select name from public.mi_negocio()), 'Salón Las Jácarandas', 'guarda el nombre sin espacios de más');
select is((select slug from public.mi_negocio()), 'salon-las-jacarandas', 'arma la dirección sin acentos');
select is((select status from public.mi_negocio()), 'pendiente', 'nace pendiente');
select is((select submitted_at from public.mi_negocio()), null, 'es un borrador: aún no se envía');
select is((select categorias from public.mi_negocio()), array['catering', 'salones'], 'guarda sus categorías');
select is((select whatsapp from public.mi_negocio()), '+523115550198', 'guarda el WhatsApp con +52');

-- Guardar otra vez actualiza el mismo borrador.
select is(public.guardar_negocio('Salón Las Jacarandas', array['fotografia'], 'Nayarit',
            'Bahía de Banderas', null, 'America/Bahia_Banderas', '3115550198', null),
          (select id from n), 'guardar de nuevo actualiza el mismo negocio');
select is((select categorias from public.mi_negocio()), array['fotografia'], 'reemplaza las categorías');
select is((select time_zone from public.mi_negocio()), 'America/Bahia_Banderas', 'guarda la zona horaria');

select throws_ok(
  $$ select public.guardar_negocio('Salón', array['salones'], 'Nayarit', 'Tepic', null,
       'America/Mazatlan', '12345', null) $$,
  '22023', 'El WhatsApp no es un número válido', 'rechaza un WhatsApp incompleto');
select throws_ok(
  $$ select public.guardar_negocio('Salón', array['salones'], 'Nayarit', 'Tepic', null,
       'America/Mazatlan', '+5231155501989', null) $$,
  '22023', 'El WhatsApp no es un número válido', 'rechaza un número de México con dígitos de más');
select lives_ok(
  $$ select public.guardar_negocio('Salón', array['salones'], 'Nayarit', 'Tepic', null,
       'America/Mazatlan', '+13055550123', null) $$,
  'acepta un WhatsApp de Estados Unidos (+1)');

-- "Guardar y salir": un borrador se guarda con lo que haya; "Continuar" pide todo.
select lives_ok(
  $$ select public.guardar_negocio('Salón a medias', '{}', 'Nayarit', '', null,
       'America/Mazatlan', '+52', null, false) $$,
  'Guardar y salir guarda un borrador incompleto');
select throws_ok(
  $$ select public.guardar_negocio('Salón a medias', '{}', 'Nayarit', '', null,
       'America/Mazatlan', '+52', null, true) $$,
  '22023', 'Elige al menos una categoría', 'Continuar pide el negocio completo');

-- Nadie más ve el borrador.
set local role anon;
select is((select count(*) from public.providers where id = (select id from n)), 0::bigint,
  'sin cuenta no se ve el borrador');

-- Ya enviada la solicitud, el paso 1 no se puede cambiar.
reset role;
update public.providers set submitted_at = now() where id = (select id from n);
set local role authenticated;
select pg_temp.como((select proveedor from c));
select throws_ok(
  $$ select public.guardar_negocio('Otro nombre', array['salones'], 'Nayarit', 'Tepic', null,
       'America/Mazatlan', '3115550198', null) $$,
  '42501', null, 'con la solicitud enviada ya no se cambia desde el registro');

reset role;
select * from finish();
rollback;
