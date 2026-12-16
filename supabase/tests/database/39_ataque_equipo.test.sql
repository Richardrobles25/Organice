-- Bloque B3 · Se intenta romper el equipo del evento (RF-125): fiestas de varios días, dos salones,
-- zonas horarias distintas, invitados que cambian, estados, permisos y datos raros.
begin;
create extension if not exists pgtap with schema extensions;
select plan(48);
-- Aquí se usan fechas lejanas: se quita el límite de anticipación (se prueba en 41_anticipacion).
create or replace function private.fecha_abierta(p_provider uuid, p_day date) returns boolean language sql as 'select true';

create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
create function pg_temp.u(sufijo text) returns uuid language sql immutable as $$
  select ('b3260000-0000-4000-8000-' || lpad(sufijo, 12, '0'))::uuid
$$;

insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
select '00000000-0000-0000-0000-000000000000', pg_temp.u('c' || n), 'authenticated', 'authenticated',
       'ataqueequipo' || n || '@ejemplo.test', now(), now(), now()
from generate_series(1, 7) n;
-- c1 y c2: clientes. c3 a c7: dueños de negocios.
insert into public.profiles (id, full_name, last_name, phone)
select pg_temp.u('c' || n), 'Persona', 'Prueba', '311555000' || n from generate_series(1, 7) n
on conflict (id) do update set phone = excluded.phone;

create function pg_temp.negocio(n int, p_nombre text, p_categoria text, p_zona text default 'America/Mazatlan', p_dueno int default null)
returns void language plpgsql as $$
begin
  insert into public.providers (id, owner_id, name, slug, colonia, status, time_zone)
  values (pg_temp.u('a' || n), pg_temp.u('c' || coalesce(p_dueno, n)), p_nombre, 'ataque-equipo-' || n, 'Colonia ' || n, 'aprobado', p_zona);
  insert into public.resources (id, provider_id, name) values (pg_temp.u('b' || n), pg_temp.u('a' || n), 'Agenda');
  insert into public.services (id, provider_id, category_id, name, active)
  values (pg_temp.u('d' || n), pg_temp.u('a' || n), (select id from public.categories where slug = p_categoria), 'Servicio ' || n, false);
end;
$$;
select pg_temp.negocio(3, 'Salón del viernes', 'salones');
select pg_temp.negocio(4, 'Salón del sábado', 'salones');
select pg_temp.negocio(5, 'Banquete', 'catering');
select pg_temp.negocio(6, 'DJ de la capital', 'espectaculos', 'America/Mexico_City');
select pg_temp.negocio(7, 'Segundo negocio', 'decoracion', 'America/Mazatlan', 5);

create function pg_temp.evento(p_id text, p_invitados int default 150) returns void language sql as $$
  insert into public.events (id, user_id, type, name, date, guest_count, status)
  values (pg_temp.u(p_id), pg_temp.u('c1'), 'boda', 'Boda', '2031-03-07', p_invitados, 'activo')
$$;
create function pg_temp.aparta(p_id text, n int, p_evento text, p_inicio text, p_fin text,
  p_estado public.booking_status default 'anticipo_pagado', p_invitados int default 150) returns void language sql as $$
  insert into public.bookings (id, event_id, user_id, provider_id, service_id, resource_id, during, guest_count,
                               notes, status, total, deposit_amount, commission_rate, commission_amount)
  values (pg_temp.u(p_id), pg_temp.u(p_evento), pg_temp.u('c1'), pg_temp.u('a' || n), pg_temp.u('d' || n), pg_temp.u('b' || n),
          tstzrange(p_inicio::timestamp at time zone 'America/Mazatlan', p_fin::timestamp at time zone 'America/Mazatlan'),
          p_invitados, 'Nota secreta', p_estado, 88888, 22222, 0.07, 6222)
$$;
create function pg_temp.eq(p_id text) returns jsonb language sql as $$ select public.equipo_evento(pg_temp.u(p_id)) $$;
create function pg_temp.soy(n int) returns void language sql as $$ select pg_temp.como(pg_temp.u('c' || n)) $$;

-- ============================================================ Fiesta de dos días con dos salones
select pg_temp.evento('e1');
select pg_temp.aparta('1', 3, 'e1', '2031-03-07 18:00', '2031-03-08 02:00');
select pg_temp.aparta('2', 4, 'e1', '2031-03-08 18:00', '2031-03-09 02:00');
select pg_temp.aparta('3', 5, 'e1', '2031-03-08 18:00', '2031-03-09 02:00');
set local role authenticated;
select pg_temp.soy(5);
select is(pg_temp.eq('3') -> 'lugar' ->> 'nombre', 'Salón del sábado', 'El banquete del sábado va al salón del sábado, no al del viernes');
select pg_temp.soy(4);
select is((pg_temp.eq('2') -> 'lugar' ->> 'esMio')::boolean, true, 'El salón del sábado sabe que su día es en su lugar');
select pg_temp.soy(3);
select is((pg_temp.eq('1') -> 'lugar' ->> 'esMio')::boolean, true, 'Y el del viernes, que el suyo es en el suyo');
select is(jsonb_array_length(pg_temp.eq('1') -> 'proveedores'), 2, 'Aun así ve a toda la fiesta');
reset role;

-- Dos salones el mismo día (jardín para la misa y salón para la cena): cada salón dice el suyo.
select pg_temp.evento('e2');
select pg_temp.aparta('4', 3, 'e2', '2031-04-04 12:00', '2031-04-04 16:00');
select pg_temp.aparta('5', 4, 'e2', '2031-04-04 18:00', '2031-04-05 02:00');
select pg_temp.aparta('6', 5, 'e2', '2031-04-04 18:00', '2031-04-05 02:00');
set local role authenticated;
select pg_temp.soy(4);
select is((pg_temp.eq('5') -> 'lugar' ->> 'esMio')::boolean, true, 'Con dos salones el mismo día, el segundo ve el suyo');
select pg_temp.soy(5);
select is(pg_temp.eq('6') -> 'lugar' ->> 'nombre', 'Salón del sábado', 'Y el banquete ve el salón de su horario');
reset role;

-- ============================================================ Proveedor de otra zona horaria
select pg_temp.evento('e3');
select pg_temp.aparta('7', 3, 'e3', '2031-05-02 23:30', '2031-05-03 03:00');
select pg_temp.aparta('8', 6, 'e3', '2031-05-02 23:30', '2031-05-03 03:00');
set local role authenticated;
select pg_temp.soy(6);
select is(pg_temp.eq('8') -> 'proveedores' -> 0 ->> 'dia', '2031-05-02', 'El día es el del lugar del evento');
select is(pg_temp.eq('8') ->> 'miDia', '2031-05-02', 'Y el mío se compara en esa misma hora, no en la de mi ciudad');
select is(pg_temp.eq('8') ->> 'zona', 'America/Mazatlan', 'Las horas se muestran en la zona del evento');
reset role;

-- ============================================================ Invitados que cambian
select pg_temp.evento('e4', 150);
select pg_temp.aparta('9', 3, 'e4', '2031-06-06 18:00', '2031-06-07 02:00', 'anticipo_pagado', 200);
select pg_temp.aparta('10', 5, 'e4', '2031-06-06 18:00', '2031-06-07 02:00');
set local role authenticated;
select pg_temp.soy(5);
select is((pg_temp.eq('10') ->> 'invitados')::int, 200, 'Si el salón ya acordó 200 invitados, son 200 y no los 150 del inicio');
reset role;
select pg_temp.evento('e5', null);
select pg_temp.aparta('11', 5, 'e5', '2031-06-13 18:00', '2031-06-14 02:00');
select pg_temp.aparta('12', 6, 'e5', '2031-06-13 18:00', '2031-06-14 02:00');
set local role authenticated;
select pg_temp.soy(5);
select is(pg_temp.eq('11') -> 'invitados', 'null'::jsonb, 'Sin salón y sin invitados en el evento no inventa un número');
select is(pg_temp.eq('11') -> 'lugar', 'null'::jsonb, 'Sin salón apartado no inventa un lugar');
select is(jsonb_array_length(pg_temp.eq('11') -> 'proveedores'), 1, 'Y la lista sigue funcionando');
reset role;

-- ============================================================ Un dueño con dos negocios en la fiesta
select pg_temp.evento('e6');
select pg_temp.aparta('13', 5, 'e6', '2031-07-04 18:00', '2031-07-05 02:00');
select pg_temp.aparta('14', 7, 'e6', '2031-07-04 18:00', '2031-07-05 02:00');
set local role authenticated;
select is(pg_temp.eq('13') -> 'proveedores' -> 0 ->> 'negocio', 'Segundo negocio', 'Ve a su otro negocio como a cualquiera');
select is(pg_temp.eq('14') -> 'proveedores' -> 0 ->> 'negocio', 'Banquete', 'Y al revés');
reset role;

-- El mismo negocio con dos reservas en la fiesta no se ve a sí mismo.
select pg_temp.evento('e7');
select pg_temp.aparta('15', 5, 'e7', '2031-08-01 09:00', '2031-08-01 15:00');
select pg_temp.aparta('16', 5, 'e7', '2031-08-01 18:00', '2031-08-02 02:00');
set local role authenticated;
select is(pg_temp.eq('15'), null, 'Un negocio con dos servicios no es un equipo');
reset role;

-- ============================================================ Cada estado de la reserva del otro y de la mía
select pg_temp.evento('e8');
select pg_temp.aparta('17', 5, 'e8', '2031-09-05 18:00', '2031-09-06 02:00');
select pg_temp.aparta('18', 6, 'e8', '2031-09-05 18:00', '2031-09-06 02:00');
create function pg_temp.con_estado(p_id text, p_estado public.booking_status) returns boolean language plpgsql security definer as $$
begin
  update public.bookings set status = p_estado,
    cancelled_at = case when p_estado = 'cancelada' then now() end,
    cancelled_by = case when p_estado = 'cancelada' then 'usuario' end
  where id = pg_temp.u(p_id);
  return public.equipo_evento(pg_temp.u('17')) is not null;
end;
$$;
select pg_temp.soy(5);
select is((select array_agg(e::text order by e) from unnest(enum_range(null::public.booking_status)) e where pg_temp.con_estado('18', e)),
  array['confirmada', 'anticipo_pagado', 'pagada', 'completada'], 'Del otro: solo con su reserva apartada se ve');
select pg_temp.con_estado('18', 'pagada');
select is((select array_agg(e::text order by e) from unnest(enum_range(null::public.booking_status)) e where pg_temp.con_estado('17', e)),
  array['confirmada', 'anticipo_pagado', 'pagada', 'completada'], 'La mía: lo mismo');
select pg_temp.con_estado('17', 'pagada');

-- ============================================================ Permisos
set local role authenticated;
select pg_temp.soy(1);
select throws_ok($$ select pg_temp.eq('17') $$, 'ORNFD', null, 'El cliente no entra a la vista del proveedor');
select pg_temp.soy(2);
select throws_ok($$ select pg_temp.eq('17') $$, 'ORNFD', null, 'Otro cliente tampoco');
select pg_temp.soy(3);
select throws_ok($$ select pg_temp.eq('17') $$, 'ORNFD', null, 'Ni un proveedor de otra fiesta del mismo cliente');
select throws_ok($$ select pg_temp.eq('999') $$, 'ORNFD', null, 'Una reserva que no existe da el mismo error que una ajena');
select throws_ok($$ select public.equipo_evento(null) $$, 'ORNFD', null, 'Sin reserva, error claro');
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$ select pg_temp.eq('17') $$, 'ORNFD', null, 'Con una sesión sin cuenta no entra');

-- El proveedor no llega a los datos por otro lado.
select pg_temp.soy(5);
select is((select count(*)::int from public.events where id = pg_temp.u('e8')), 0, 'El proveedor no lee el evento del cliente');
select is((select count(*)::int from public.bookings where id = pg_temp.u('18')), 0, 'Ni la reserva del otro proveedor');
select throws_ok($$ select public.reserva_proveedor(pg_temp.u('18')) $$, 'ORNFD', null, 'Con el id de la lista no abre la reserva del otro');
select throws_ok($$ select public.cancel_booking(pg_temp.u('18'), 'sabotaje') $$, null, null, 'Ni la cancela');

-- El interruptor
select pg_temp.soy(1);
select throws_ok($$ update public.events set providers_coordinate = null where id = pg_temp.u('e8') $$, '23502', null, 'El interruptor no puede quedar vacío');
select throws_ok($$ insert into public.events (user_id, name, providers_coordinate) values (pg_temp.u('c1'), 'x', false) $$, '42501', null, 'Al crear el evento no se manda: nace encendido');
update public.events set providers_coordinate = false where id = pg_temp.u('e8');
select pg_temp.soy(6);
select is(pg_temp.eq('18'), null, 'Apagado: ningún proveedor lo ve');
select pg_temp.soy(5);
select is(pg_temp.eq('13') is not null, true, 'Apagarlo en una fiesta no toca las otras del mismo cliente');
select is((select count(*)::int from (select pg_temp.eq('17')::text t) x where t is not null), 0, 'Y la respuesta no dice que lo apagó');

-- ============================================================ Datos raros y fugas
reset role;
update public.providers set name = '<img src=x onerror=alert(1)> "Ñandú" \ 🎉' where id = pg_temp.u('a7');
set local role authenticated;
select pg_temp.soy(5);
select ok(pg_temp.eq('13') -> 'proveedores' -> 0 ->> 'negocio' = '<img src=x onerror=alert(1)> "Ñandú" \ 🎉'
          and pg_temp.eq('13')::text !~ '88888|22222|6222|Nota secreta|311555|ataqueequipo',
  'Un nombre raro llega íntegro y nunca viajan precios, notas, teléfonos ni correos');

-- El nombre del servicio y el del turno son texto libre: no sirven para pasar el teléfono.
reset role;
update public.services set name = 'Decoración, llama al 311 123 4567 o a yo@correo.com' where id = pg_temp.u('d7');
insert into public.shifts (id, provider_id, name, start_time, end_time)
values (pg_temp.u('f7'), pg_temp.u('a7'), 'Tarde 3111234567', '18:00', '02:00');
update public.bookings set shift_id = pg_temp.u('f7') where id = pg_temp.u('14');
set local role authenticated;
select ok(pg_temp.eq('13')::text !~ '4567|correo\.com', 'No se puede pasar el contacto en el nombre del servicio ni del turno');

-- Si el único salón es de otro día, se dice qué día es y no se pierde el dato.
reset role;
select pg_temp.evento('e9');
select pg_temp.aparta('19', 3, 'e9', '2031-10-03 18:00', '2031-10-04 02:00');
select pg_temp.aparta('20', 7, 'e9', '2031-10-02 09:00', '2031-10-02 15:00');
set local role authenticated;
select is(pg_temp.eq('20') -> 'lugar' ->> 'dia', '2031-10-03', 'Quien monta un día antes sabe de qué día es el salón');
select is(pg_temp.eq('20') ->> 'miDia', '2031-10-02', 'Y que el suyo es otro');

-- Al cancelar el salón, el lugar y sus invitados dejan de salir.
reset role;
select pg_temp.aparta('21', 6, 'e4', '2031-06-06 18:00', '2031-06-07 02:00');
update public.bookings set status = 'cancelada', cancelled_at = now(), cancelled_by = 'usuario' where id = pg_temp.u('9');
set local role authenticated;
select is((pg_temp.eq('10') -> 'lugar') || jsonb_build_object('n', pg_temp.eq('10') -> 'invitados'), 'null'::jsonb || '{"n": 150}'::jsonb,
  'Si se cancela el salón, ya no hay lugar y los invitados vuelven a los del evento');

-- ============================================================ Recorrido real, con las funciones de la app
reset role;
create temp table v as
select distinct on (c.slug) c.slug, p.owner_id, p.name, s.id as servicio,
       (select sh.id from public.shifts sh where sh.provider_id = p.id order by sh.start_time desc limit 1) as turno
from public.services s join public.providers p on p.id = s.provider_id join public.categories c on c.id = s.category_id
where c.slug in ('salones', 'catering') and s.active and p.status = 'aprobado' and s.id::text like '40000000-%'
  and coalesce(s.capacity_max, 999) >= 80 and coalesce(s.capacity_min, 1) <= 60
  and exists (select 1 from public.service_resources sr where sr.service_id = s.id)
order by c.slug, s.id;
create temp table h (salon uuid, banquete uuid, cambio uuid);
insert into h default values;
grant select on v to authenticated, service_role;
grant select, update on h to authenticated, service_role;
create function pg_temp.dueno(p text) returns uuid language sql as $$ select owner_id from v where slug = p $$;
create function pg_temp.ve(p text) returns jsonb language sql as $$
  select public.equipo_evento(case p when 'salones' then salon else banquete end) from h
$$;
set local role authenticated;
select pg_temp.soy(2);
update h set salon = (public.create_booking((select servicio from v where slug = 'salones'), array[current_date + 800],
  (select turno from v where slug = 'salones'), 60, null, null, null, 'oxxo') -> 'bookings' -> 0 ->> 'id')::uuid;
update h set banquete = (public.create_booking((select servicio from v where slug = 'catering'), array[current_date + 800],
  (select turno from v where slug = 'catering'), 60, null,
  (select e.id from public.events e where e.user_id = auth.uid() limit 1), null, 'oxxo') -> 'bookings' -> 0 ->> 'id')::uuid;
select isnt((select banquete from h), null, 'Recorrido: el cliente aparta salón y banquete para la misma fiesta');

select pg_temp.como(pg_temp.dueno('catering'));
select is(pg_temp.ve('catering'), null, 'Antes de pagar nadie se ve');
reset role; set local role service_role;
select public.confirm_booking(array[(select salon from h)], 'pago_1');
reset role; set local role authenticated;
select pg_temp.como(pg_temp.dueno('salones'));
select is(pg_temp.ve('salones'), null, 'Con un solo pago, el que ya está apartado no ve al que espera');
reset role; set local role service_role;
select public.confirm_booking(array[(select banquete from h)], 'pago_2');
reset role; set local role authenticated;
select pg_temp.como(pg_temp.dueno('catering'));
select is(pg_temp.ve('catering') -> 'lugar' ->> 'nombre', (select name from v where slug = 'salones'), 'Con los dos pagos, el banquete ve el salón');

-- El salón propone 80 invitados.
select pg_temp.como(pg_temp.dueno('salones'));
select public.modificar_reserva((select salon from h), 80, null);
select pg_temp.como(pg_temp.dueno('catering'));
select is((pg_temp.ve('catering') ->> 'invitados')::int, 60, 'Una propuesta sin aceptar no cambia los invitados');
reset role;
update h set cambio = (select c.id from public.booking_changes c where c.booking_id = h.salon and c.status = 'solicitado');
set local role authenticated;
select pg_temp.soy(2);
select public.responder_cambio((select cambio from h), true);
select pg_temp.como(pg_temp.dueno('catering'));
select is((pg_temp.ve('catering') ->> 'invitados')::int, 80, 'Al aceptarla el cliente, el banquete ve 80');

-- El cliente mueve el salón al día siguiente.
select pg_temp.soy(2);
select public.reschedule_booking((select salon from h), current_date + 801, (select turno from v where slug = 'salones'));
reset role;
update h set cambio = (select c.id from public.booking_changes c where c.booking_id = h.salon and c.status = 'solicitado');
set local role authenticated;
select pg_temp.como(pg_temp.dueno('salones'));
select public.answer_reschedule((select cambio from h), true);
select pg_temp.como(pg_temp.dueno('catering'));
select is(pg_temp.ve('catering') -> 'lugar' ->> 'dia', (current_date + 801)::text, 'Al mover la fecha, el banquete ve el día nuevo');
select is(pg_temp.ve('catering') ->> 'miDia', (current_date + 800)::text, 'Y nota que el suyo se quedó en el anterior');

-- El salón cancela.
select pg_temp.como(pg_temp.dueno('salones'));
select public.cancel_booking((select salon from h), 'Se descompuso la instalación');
select is(pg_temp.ve('salones'), null, 'Al cancelar, el salón deja de ver la fiesta');
select pg_temp.como(pg_temp.dueno('catering'));
select is(pg_temp.ve('catering'), null, 'Y el banquete deja de ver al salón');

select * from finish();
rollback;
