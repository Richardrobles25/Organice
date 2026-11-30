-- Cimiento 1.6 · Correcciones: bloqueo tras 5 intentos (RF-006) y teléfono verificado (RF-005).
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

-- Bloqueo tras 5 intentos fallidos seguidos
select is(public.login_bloqueado_hasta('ana@ejemplo.test'), null, 'sin intentos no hay bloqueo');
select is(public.registrar_intento_login('ana@ejemplo.test', false), null, '1er fallo: sin bloqueo');
select is(public.registrar_intento_login('ana@ejemplo.test', false), null, '2o fallo: sin bloqueo');
select is(public.registrar_intento_login('ana@ejemplo.test', false), null, '3er fallo: sin bloqueo');
select is(public.registrar_intento_login('ANA@ejemplo.test ', false), null,
  '4o fallo (el correo se compara sin mayúsculas ni espacios)');
select ok(public.registrar_intento_login('ana@ejemplo.test', false) between now() + interval '14 minutes'
                                                                   and now() + interval '16 minutes',
  '5o fallo: bloqueado 15 minutos');
select isnt(public.login_bloqueado_hasta('ana@ejemplo.test'), null, 'sigue bloqueado');

-- Un inicio correcto reinicia la cuenta de otro correo
select public.registrar_intento_login('luis@ejemplo.test', false);
select public.registrar_intento_login('luis@ejemplo.test', true);
select is((select count(*)::int from private.login_attempts where email = 'luis@ejemplo.test'), 0,
  'entrar bien borra los fallos');

-- Solo el servidor (función de borde) puede usarlas
select ok(not has_function_privilege('anon', 'public.registrar_intento_login(text, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'public.login_bloqueado_hasta(text)', 'execute'),
  'la app no puede ver ni cambiar los intentos');

-- Cambiar el teléfono quita la verificación
update public.profiles set phone_verified_at = now()
  where id = '10000000-0000-4000-8000-000000000001';
update public.profiles set full_name = 'Ana'
  where id = '10000000-0000-4000-8000-000000000001';
select isnt((select phone_verified_at from public.profiles where id = '10000000-0000-4000-8000-000000000001'),
  null, 'cambiar otro dato no quita la verificación del teléfono');
update public.profiles set phone = '3110000000'
  where id = '10000000-0000-4000-8000-000000000001';
select is((select phone_verified_at from public.profiles where id = '10000000-0000-4000-8000-000000000001'),
  null, 'cambiar el teléfono quita la verificación');

select * from finish();
rollback;
