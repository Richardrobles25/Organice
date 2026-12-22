-- Bloque B5 · Finanzas del proveedor (RF-073) y reclamaciones de pago (RF-076).
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

create function pg_temp.u(s text) returns uuid language sql immutable as $$
  select ('b5000000-0000-4000-8000-' || lpad(s, 12, '0'))::uuid
$$;
-- Entra con dos pasos: las cuentas del equipo lo necesitan y a las demás no les cambia nada.
create function pg_temp.soy(s text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(s), 'role', 'authenticated', 'aal', 'aal2',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', pg_temp.u('c' || n), 'authenticated', 'authenticated',
       'finanzasprueba' || n || '@ejemplo.test', now(), now(), now() from generate_series(1, 6) n;
insert into public.profiles (id, full_name, last_name, phone)
select pg_temp.u('c' || n), 'Ana', 'García', '311555100' || n from generate_series(1, 6) n
on conflict (id) do update set full_name = 'Ana', last_name = 'García', phone = excluded.phone;
-- c1 cliente · c2 y c3 proveedores · c4 finanzas · c5 soporte · c6 finanzas de solo lectura
delete from public.user_roles where profile_id in (pg_temp.u('c4'), pg_temp.u('c5'), pg_temp.u('c6'));
insert into public.user_roles (profile_id, role) values
  (pg_temp.u('c4'), 'finanzas'), (pg_temp.u('c5'), 'soporte'), (pg_temp.u('c6'), 'finanzas');
insert into public.staff_members (profile_id, read_only) values
  (pg_temp.u('c4'), false), (pg_temp.u('c5'), false), (pg_temp.u('c6'), true);

insert into public.providers (id, owner_id, name, slug, status)
select pg_temp.u('a' || n), pg_temp.u('c' || n), 'Negocio ' || n, 'finanzas-prueba-' || n, 'aprobado' from generate_series(2, 3) n;
insert into public.resources (id, provider_id, name) select pg_temp.u('b' || n), pg_temp.u('a' || n), 'Agenda' from generate_series(2, 3) n;
insert into public.services (id, provider_id, category_id, name, active)
select pg_temp.u('d' || n), pg_temp.u('a' || n), (select id from public.categories where slug = 'catering'), 'Banquete', false
from generate_series(2, 3) n;
insert into public.events (id, user_id, type, name, status) values (pg_temp.u('e1'), pg_temp.u('c1'), 'boda', 'Boda', 'activo');

create function pg_temp.reserva(p text, n int, horas int, estado public.booking_status) returns void language sql as $$
  insert into public.bookings (id, event_id, user_id, provider_id, service_id, resource_id, during, guest_count, status,
    total, deposit_amount, commission_rate, commission_amount, cancelled_at, cancelled_by)
  values (pg_temp.u(p), pg_temp.u('e1'), pg_temp.u('c1'), pg_temp.u('a' || n), pg_temp.u('d' || n), pg_temp.u('b' || n),
    tstzrange(now() + make_interval(hours => horas), now() + make_interval(hours => horas + 6)), 100, estado,
    10000, 3000, 0.07, 700, case when estado = 'cancelada' then now() end, case when estado = 'cancelada' then 'usuario' end)
$$;
create function pg_temp.cobro(p text, monto numeric, estado text, ref text, libera timestamptz default null, cuota numeric default 0)
returns void language sql as $$
  insert into public.payments (booking_id, kind, method, amount, platform_fee, gateway_fee, provider_amount, gateway, gateway_ref, status, paid_at, release_at)
  values (pg_temp.u(p), 'anticipo', 'tarjeta', monto, round(monto * 0.07, 2), cuota, monto - round(monto * 0.07, 2) - cuota,
    'stripe', 'b5_' || ref, estado, now(), libera)
$$;
select pg_temp.reserva('1', 2, -100, 'completada');   -- pasó hace más de 48 h, no liberada
select pg_temp.cobro('1', 3000, 'pagado', '1a');
select pg_temp.cobro('1', 7000, 'pagado', '1b', null, 100);
select pg_temp.reserva('2', 2, 500, 'anticipo_pagado');  -- futura
select pg_temp.cobro('2', 3000, 'pagado', '2a');
select pg_temp.cobro('2', 7000, 'pendiente', '2b');
select pg_temp.reserva('3', 2, -200, 'completada');   -- liberada
select pg_temp.cobro('3', 10000, 'pagado', '3a', now() - interval '5 days');
select pg_temp.reserva('4', 2, -300, 'cancelada');
select pg_temp.cobro('4', 3000, 'reembolsado', '4a');
select pg_temp.reserva('5', 2, -300, 'completada');   -- reembolso parcial del 25 %
select pg_temp.cobro('5', 4000, 'reembolso_parcial', '5a');
insert into public.refunds (payment_id, amount, reason, status)
select id, x.m, 'prueba', x.e from public.payments, (values (1000, 'procesado'), (500, 'pendiente'), (500, 'fallido')) x(m, e)
where gateway_ref = 'b5_5a';
select pg_temp.reserva('6', 2, -300, 'completada');
select pg_temp.cobro('6', 5000, 'contracargo', '6a');
select pg_temp.reserva('7', 2, -300, 'completada');   -- marcada completada, sin cobros
select pg_temp.reserva('8', 2, -30, 'completada');    -- terminó hace 24 h
select pg_temp.cobro('8', 3000, 'pagado', '8a');
select pg_temp.reserva('9', 3, -100, 'completada');   -- de otro negocio
select pg_temp.cobro('9', 8888, 'pagado', '9a');
insert into public.provider_penalties (provider_id, booking_id, amount) values (pg_temp.u('a2'), pg_temp.u('4'), 1000);

create function pg_temp.r(p text) returns jsonb language sql as $$
  select x from jsonb_array_elements(public.finanzas_proveedor() -> 'reservas') x where x ->> 'id' = pg_temp.u(p)::text
$$;

-- ============================================================ Montos
set local role authenticated;
select pg_temp.soy('c2');
select is((pg_temp.r('1') ->> 'bruto')::numeric, 10000.00, 'Suma el anticipo y el saldo');
select is((pg_temp.r('1') ->> 'comision')::numeric, 700.00, 'La comisión es la de los cobros');
select is((pg_temp.r('1') ->> 'neto')::numeric, 9200.00, 'El neto ya trae descontadas la comisión y la cuota de la pasarela');
select is((select bool_and((x ->> 'bruto')::numeric - (x ->> 'comision')::numeric - (x ->> 'pasarela')::numeric = (x ->> 'neto')::numeric)
           from jsonb_array_elements(public.finanzas_proveedor() -> 'reservas') x), true, 'En cada reserva las cuentas cuadran');
select is((pg_temp.r('2') ->> 'bruto')::numeric, 3000.00, 'Un cobro pendiente no cuenta');
select is(pg_temp.r('4'), null, 'Lo reembolsado completo no aparece');
select is((pg_temp.r('5') ->> 'bruto')::numeric, 3000.00, 'Un reembolso parcial resta solo lo ya procesado');
select is((pg_temp.r('5') ->> 'neto')::numeric, 2790.00, 'Y baja lo que recibe en la misma parte');
select is(pg_temp.r('6'), null, 'Un contracargo no es dinero cobrado');
select is(pg_temp.r('7'), null, 'Una reserva sin cobros no inventa dinero, aunque diga completada');
select is((select sum((x ->> 'neto')::numeric) from jsonb_array_elements(public.finanzas_proveedor() -> 'cobros') x),
          (select sum((x ->> 'neto')::numeric) from jsonb_array_elements(public.finanzas_proveedor() -> 'reservas') x),
          'La suma de los cobros es igual a la de las reservas');

-- ============================================================ Estados
select is(pg_temp.r('1') ->> 'estado', 'por_liberar', 'Ya pasó el evento: por liberar');
select is(pg_temp.r('2') ->> 'estado', 'programado', 'Evento futuro: programado');
select is(pg_temp.r('3') ->> 'estado', 'liberado', 'Con todos los cobros liberados: liberado');
select is((pg_temp.r('1') ->> 'reclamable')::boolean, true, 'A las 48 horas se puede reclamar');
select is((pg_temp.r('8') ->> 'reclamable')::boolean, false, 'A las 24 todavía no');
select is((public.finanzas_proveedor() -> 'multas' -> 0 ->> 'monto')::numeric, 1000.00, 'Ve su multa pendiente');

-- ============================================================ Privacidad
select is(pg_temp.r('9'), null, 'No ve las reservas de otro negocio');
select ok(public.finanzas_proveedor()::text !~ '8888|311555|finanzasprueba|García', 'Ni teléfonos, correos, apellidos o montos ajenos');
select pg_temp.soy('c1');
select throws_ok($$ select public.finanzas_proveedor() $$, 'ORFBD', null, 'Un cliente no tiene finanzas');
select is(public.reclamaciones_proveedor(), '[]'::jsonb, 'Ni reclamaciones');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 0, 'No me llegó el pago') $$, 'ORNFD', null, 'Un cliente no reclama por el proveedor');
select pg_temp.soy('c3');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 0, 'No me llegó el pago') $$, 'ORNFD', null, 'Ni otro proveedor');

-- ============================================================ Crear una reclamación
select pg_temp.soy('c2');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('2'), 0, 'No me llegó el pago') $$, 'ORNAL', null, 'No antes del evento');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('8'), 0, 'No me llegó el pago') $$, 'ORNAL', null, 'Ni antes de 48 horas');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('7'), 0, 'No me llegó el pago') $$, 'ORNAL', null, 'Ni sin dinero cobrado');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 9200, 'No me llegó el pago') $$, 'ORINV', null, 'Ni si ya recibió todo');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), -1, 'No me llegó el pago') $$, 'ORINV', null, 'Ni con un monto negativo');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 'NaN', 'No me llegó el pago') $$, 'ORINV', null, 'Ni con algo que no es un número');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), null, 'No me llegó el pago') $$, 'ORINV', null, 'Ni sin decir cuánto recibió');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 0, '   corto   ') $$, 'ORINV', null, 'Ni sin explicar qué pasó');
select matches(public.crear_reclamacion(pg_temp.u('1'), 200.50, 'Solo me llegaron 200 pesos'), '^C-[0-9]+$', 'La crea y le da folio');
select throws_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 0, 'No me llegó el pago') $$, 'ORNAL', null, 'Una sola abierta por reserva');
select is((public.reclamaciones_proveedor() -> 0 ->> 'esperado')::numeric, 9200.00, 'Lo esperado lo calcula la base');
select is((pg_temp.r('1') ->> 'reclamable')::boolean, false, 'Esa reserva ya no se ofrece para reclamar');
select throws_ok($$ insert into public.claims (provider_id, description) values (pg_temp.u('a2'), 'directo') $$, '42501', null, 'No se crea por fuera de la función');
select throws_ok($$ update public.claims set status = 'resuelta' $$, '42501', null, 'Ni la resuelve él mismo');

-- ============================================================ Finanzas responde
create function pg_temp.q() returns uuid language sql security definer as $$ select id from public.claims where booking_id = pg_temp.u('1') order by created_at desc limit 1 $$;
select throws_ok($$ select public.responder_reclamacion(pg_temp.q(), 'resuelta', 'Listo, ya quedó') $$, '42501', null, 'El proveedor no se responde');
select pg_temp.soy('c5');
select throws_ok($$ select public.reclamaciones_pagos() $$, '42501', null, 'Soporte no las ve: llevan montos');
select pg_temp.soy('c6');
select lives_ok($$ select public.reclamaciones_pagos() $$, 'Finanzas de solo lectura sí las ve');
select throws_ok($$ select public.responder_reclamacion(pg_temp.q(), 'resuelta', 'Listo, ya quedó') $$, '42501', null, 'Pero no las responde');
select pg_temp.soy('c4');
select throws_ok($$ select public.responder_reclamacion(pg_temp.q(), 'abierta', 'Listo, ya quedó') $$, '22023', null, 'No se regresa a abierta');
select lives_ok($$ select public.responder_reclamacion(pg_temp.q(), 'en_proceso', 'Lo revisamos con la pasarela');
                   select public.responder_reclamacion(pg_temp.q(), 'resuelta', 'La pasarela ya mandó el resto') $$, 'Finanzas la revisa y la resuelve');
select throws_ok($$ select public.responder_reclamacion(pg_temp.q(), 'resuelta', 'Otra vez') $$, '22023', null, 'Resuelta ya no cambia');
select ok(exists (select 1 from public.bitacora() where accion = 'responder_reclamacion'), 'Queda en la bitácora de dinero');
reset role;
select is((select count(*)::int from public.notifications where user_id = pg_temp.u('c2') and data ->> 'enlace' = '/proveedor/reclamaciones'), 2, 'Y al proveedor le llega cada respuesta');
set local role authenticated;
select pg_temp.soy('c2');
select lives_ok($$ select public.crear_reclamacion(pg_temp.u('1'), 500, 'Sigue faltando una parte') $$, 'Resuelta la primera, puede abrir otra');

select * from finish();
rollback;
