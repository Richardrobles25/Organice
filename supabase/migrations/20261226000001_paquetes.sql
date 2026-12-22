-- RF-063 · Paquetes: el proveedor junta un servicio con otros suyos (un salón con su mobiliario) y les
-- baja el precio. El cliente los aparta juntos en UNA sola reserva: un total, un anticipo y un saldo,
-- y se cancela o cambia de fecha completa. Así nadie cancela una parte y se queda con el descuento de
-- la otra. Cada servicio ocupa su propio calendario durante todo el horario (todo o nada).
-- Qué se puede juntar y con cuánto descuento sigue en `service_combos` (lo escribe `guardar_servicio`).

-- Decisión del 21/12/2026: no habrá descuento por apartar con anticipación. La columna nunca se usó.
alter table public.prices drop column early_discount_pct;

-- ============================================================ Lo que lleva cada reserva
create table public.booking_package_items (
  booking_id uuid not null references public.bookings (id) on delete cascade,
  service_id uuid not null references public.services (id),
  discount_pct int not null check (discount_pct between 1 and 30),
  days_discount_pct int not null default 0 check (days_discount_pct between 0 and 50),
  created_at timestamptz not null default now(),
  primary key (booking_id, service_id)
);
comment on table public.booking_package_items is
  'Los otros servicios del paquete en una reserva (el principal es bookings.service_id), con el descuento que tenían al apartar.';
create index booking_package_items_service_idx on public.booking_package_items (service_id);
alter table public.booking_package_items enable row level security;
revoke all on public.booking_package_items from anon, authenticated;
grant select on public.booking_package_items to authenticated;
-- La ven el cliente, el proveedor y quien ve dinero. Se escribe solo con create_booking.
create policy booking_package_items_ver on public.booking_package_items for select to authenticated
  using (private.booking_party(booking_id) or (select private.tiene_permiso('ver_dinero')));

-- Una reserva ya puede ocupar varios calendarios, pero cada uno una sola vez.
alter table public.resource_slots drop constraint resource_slots_booking_id_key;
alter table public.resource_slots add constraint resource_slots_booking_resource_key unique (booking_id, resource_id);

-- ============================================================ Ayudantes
create function private.servicios_de(p_reserva uuid) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(select b.service_id from public.bookings b where b.id = p_reserva
               union select i.service_id from public.booking_package_items i where i.booking_id = p_reserva)
$$;

-- "Renta del lugar con Mobiliario" (o solo el nombre, si no es paquete).
create function private.nombre_con_paquete(p_reserva uuid, p_nombre text) returns text
language sql stable security definer set search_path = '' as $$
  select p_nombre || coalesce(' con ' || (
    select string_agg(s.name, ', ' order by s.name) from public.booking_package_items i
    join public.services s on s.id = i.service_id where i.booking_id = p_reserva), '')
$$;

create function private.json_paquete(p_reserva uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('principal', s.name,
           'servicios', jsonb_agg(jsonb_build_object('nombre', x.name, 'descuento', i.discount_pct) order by x.name))
  from public.booking_package_items i
  join public.services x on x.id = i.service_id
  join public.bookings b on b.id = i.booking_id
  join public.services s on s.id = b.service_id
  where i.booking_id = p_reserva
  group by s.name
$$;

-- Revisa que el paquete exista y regresa sus servicios con el descuento de hoy.
create function private.armar_paquete(p_servicio uuid, p_paquete uuid[], p_dias int, p_invitados int) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o record;
  salida jsonb := '[]'::jsonb;
begin
  for o in
    select x.id, s.id as existe, s.name, s.capacity_max, s.multi_day_max, sc.discount_pct
    from (select distinct u as id from unnest(coalesce(p_paquete, '{}')) u) x
    left join public.service_combos sc on sc.service_a = least(x.id, p_servicio)
      and sc.service_b = greatest(x.id, p_servicio)
    left join public.services s on s.id = x.id and s.active and sc.id is not null
    order by x.id
  loop
    if o.existe is null then
      perform private.error_reserva('ORNAL', 'Uno de los servicios del paquete ya no está disponible');
    end if;
    if p_invitados > o.capacity_max then
      perform private.error_reserva('ORINV', o.name || ' recibe hasta ' || o.capacity_max || ' invitados');
    end if;
    if p_dias > o.multi_day_max then
      perform private.error_reserva('ORINV', o.name || case when o.multi_day_max = 1 then ' se renta un solo día'
        else ' se renta hasta ' || o.multi_day_max || ' días seguidos' end);
    end if;
    salida := salida || jsonb_build_object('servicio', o.id, 'pct', o.discount_pct,
                                           'dias_pct', private.descuento_dias(o.id, p_dias));
  end loop;
  return salida;
end;
$$;

-- Precio del paquete. Con un servicio más, el descuento es sobre la suma de los dos. Con varios, cada
-- uno lleva el suyo y el principal el mayor. Sin extras es el precio de siempre; null si falta alguno.
create function private.total_paquete(p_servicio uuid, p_dia date, p_dias int, p_turno uuid, p_invitados int,
  p_descuento int, p_extras jsonb) returns numeric
language sql stable security definer set search_path = '' as $$
  with x as (
    select p_servicio as servicio, p_descuento as dias_pct,
           coalesce((select max((e ->> 'pct')::int) from jsonb_array_elements(p_extras) e), 0) as pct
    union all
    select (e ->> 'servicio')::uuid, (e ->> 'dias_pct')::int, (e ->> 'pct')::int from jsonb_array_elements(p_extras) e
  ), y as (
    select round(private.total_renta(servicio, p_dia, p_dias, p_turno, p_invitados, dias_pct)
                 * (100 - pct) / 100.0, 2) as monto from x
  )
  select case when bool_and(monto is not null) then sum(monto) end from y
$$;

-- Ocupa el calendario de todos los servicios de la reserva. Siempre en el mismo orden, para que dos
-- personas apartando a la vez no se esperen una a la otra. Regresa el recurso del servicio principal.
create function private.ocupar_paquete(p_reserva uuid, p_servicio uuid, p_dia date, p_turno uuid,
                                       p_horario tstzrange, p_dias int) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uno uuid;
  recurso uuid;
  principal uuid;
begin
  for uno in select x from unnest(private.servicios_de(p_reserva)) x order by x loop
    recurso := private.ocupar_horario(p_reserva, uno, p_dia, p_turno, p_horario, p_dias);
    if uno = p_servicio then
      if recurso is null then return null; end if;
      principal := recurso;
    elsif recurso is null then
      perform private.error_reserva('ORNAL', (select name from public.services where id = uno)
        || ' ya está ocupado ' || private.texto_dias(p_dia, p_dias));
    end if;
  end loop;
  return principal;
end;
$$;

-- ============================================================ Lo que ve el cliente al apartar
-- Los servicios que puede sumar, con su precio de esos días (antes del descuento) y si están libres.
create function public.opciones_paquete(p_service uuid, p_from date, p_shift uuid, p_guests int, p_days int default 1)
returns table (servicio uuid, nombre text, categoria text, foto text, descuento int, precio numeric,
               libre boolean, motivo text)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, c.name, private.foto_servicio(o.id), sc.discount_pct, x.precio, x.motivo is null, x.motivo
  from public.service_combos sc
  join public.services o on o.id = case when sc.service_a = p_service then sc.service_b else sc.service_a end and o.active
  join public.services s on s.id = p_service and s.active
  join public.providers p on p.id = s.provider_id and p.status = 'aprobado'
  join public.shifts sh on sh.id = p_shift and sh.provider_id = p.id
  join public.categories c on c.id = o.category_id
  cross join lateral (
    select private.total_renta(o.id, p_from, p_days, p_shift, greatest(p_guests, 1),
                               private.descuento_dias(o.id, p_days)) as precio,
      case when p_guests > o.capacity_max then 'Recibe hasta ' || o.capacity_max || ' invitados'
           when p_days > o.multi_day_max then case when o.multi_day_max = 1 then 'Se renta un solo día'
             else 'Se renta hasta ' || o.multi_day_max || ' días seguidos' end
           when not private.renta_libre(o.id, p_from, p_days, p_shift) then 'Ocupado en esa fecha' end as motivo) x
  where p_service in (sc.service_a, sc.service_b) and p_days between 1 and 30 and x.precio is not null
    -- Si los dos usan el mismo lugar o equipo, no se pueden dar a la vez.
    and not exists (select 1 from public.service_resources r1 join public.service_resources r2 on r2.resource_id = r1.resource_id
                    where r1.service_id = p_service and r2.service_id = o.id)
  order by sc.discount_pct desc, o.name
$$;


-- ============================================================ Apartar
drop function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int);

CREATE OR REPLACE FUNCTION public.create_booking(p_service uuid, p_dates date[], p_shift uuid, p_guests integer, p_notes text DEFAULT NULL::text, p_event uuid DEFAULT NULL::uuid, p_event_time_zone text DEFAULT NULL::text, p_payment_method text DEFAULT NULL::text, p_event_name text DEFAULT NULL::text, p_days integer DEFAULT 1, p_package uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  yo uuid := auth.uid();
  s public.services;
  p public.providers;
  ev public.events;
  exige boolean;
  pct int;
  tasa numeric;
  tarifa jsonb := coalesce((select value from public.app_settings where key = 'tarifa_servicio'), '{}');
  dia date;
  monto numeric;
  anticipo numeric;
  horario tstzrange;
  nueva uuid;
  recurso uuid;
  reservas jsonb := '[]'::jsonb;
  suma numeric := 0;
  suma_anticipo numeric := 0;
  limite timestamptz;
  descuento int;
  extras jsonb;
  b public.bookings;
begin
  if yo is null then
    perform private.error_reserva('ORFBD', 'Inicia sesión para apartar');
  end if;
  perform private.expirar_reservas();

  select * into s from public.services where id = p_service and active;
  select * into p from public.providers where id = s.provider_id and status = 'aprobado';
  if s.id is null or p.id is null then
    perform private.error_reserva('ORNFD', 'Servicio no encontrado');
  end if;
  if p.owner_id = yo then
    perform private.error_reserva('ORFBD', 'No puedes apartar en tu propio negocio');
  end if;
  if p_dates is null or cardinality(p_dates) = 0 or p_guests is null or p_guests < 1 then
    perform private.error_reserva('ORINV', 'Faltan fechas o invitados');
  end if;
  if (select count(distinct d) from unnest(p_dates) d) <> cardinality(p_dates) then
    perform private.error_reserva('ORINV', 'Hay fechas repetidas');
  end if;
  if s.capacity_max is not null and p_guests > s.capacity_max then
    perform private.error_reserva('ORINV', 'Este servicio recibe hasta ' || s.capacity_max || ' invitados');
  end if;
  if not exists (select 1 from public.shifts where id = p_shift and provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Turno desconocido');
  end if;
  if p_days is null or p_days < 1 or p_days > s.multi_day_max then
    perform private.error_reserva('ORINV', case when s.multi_day_max = 1 then 'Este servicio se renta un solo día'
      else 'Este servicio se renta hasta ' || s.multi_day_max || ' días seguidos' end);
  end if;
  -- Con días seguidos, cada fecha es el primer día de una renta: no se pueden encimar.
  if p_days > 1 and cardinality(p_dates) > 1 then
    perform private.error_reserva('ORINV', 'Aparta una sola renta de varios días a la vez');
  end if;
  descuento := private.descuento_dias(s.id, p_days);
  extras := private.armar_paquete(s.id, p_package, p_days, p_guests);
  if extras <> '[]'::jsonb and cardinality(p_dates) > 1 then
    perform private.error_reserva('ORINV', 'Un paquete se aparta para una sola fecha');
  end if;
  exige := coalesce(s.requires_deposit, p.requires_deposit_to_book);
  if p_payment_method is not null and p_payment_method not in ('tarjeta', 'oxxo', 'spei') then
    perform private.error_reserva('ORINV', 'Forma de pago desconocida');
  end if;
  if exige and p_payment_method is null then
    perform private.error_reserva('ORINV', 'Este proveedor exige anticipo: elige cómo pagar');
  end if;

  -- Toda reserva pertenece a un evento: el que eligió o uno nuevo.
  if p_event is not null then
    select * into ev from public.events where id = p_event and user_id = yo;
    if ev.id is null then
      perform private.error_reserva('ORNFD', 'Evento no encontrado');
    end if;
    if ev.status in ('pasado', 'cancelado') then
      perform private.error_reserva('ORNAL', 'Ese evento ya no está activo');
    end if;
  else
    insert into public.events (user_id, name, date, guest_count, status, time_zone)
    values (yo, coalesce(nullif(btrim(p_event_name), ''), 'Mi evento'),
            (select min(d) from unnest(p_dates) d), p_guests, 'activo',
            coalesce(p_event_time_zone, p.time_zone))
    returning * into ev;
  end if;
  if ev.status = 'borrador' then
    update public.events set status = 'activo' where id = ev.id;
  end if;

  pct := coalesce(s.deposit_pct, p.deposit_pct);
  tasa := private.comision_de(p.id);
  limite := now() + case when exige and p_payment_method = 'tarjeta' then interval '15 minutes'
                         else interval '24 hours' end;

  foreach dia in array (select array_agg(d order by d) from unnest(p_dates) d) loop
    horario := private.rango_renta(p_shift, dia, p_days);
    if lower(horario) <= now() then
      perform private.error_reserva('ORINV', 'No se puede apartar una fecha que ya pasó');
    end if;
    if not private.fechas_abiertas(p.id, dia, p_days) then
      perform private.error_reserva('ORINV', 'Este proveedor todavía no abre ' || private.texto_dias(dia, p_days));
    end if;
    monto := private.total_paquete(s.id, dia, p_days, p_shift, p_guests, descuento, extras);
    if monto is null then
      perform private.error_reserva('ORINV', 'Este servicio no tiene precio para ' || private.texto_dias(dia, p_days));
    end if;
    monto := round(monto, 2);
    anticipo := least(monto, greatest(500, round(monto * pct / 100.0, 2)));

    -- La reserva necesita un recurso: se aparta con uno provisional y se ajusta al ocupar el horario.
    insert into public.bookings (event_id, user_id, provider_id, service_id, resource_id, during,
      shift_id, guest_count, notes, status, total, deposit_amount, user_fee, commission_rate,
      commission_amount, confirmed_at, deposit_due_at, provider_free_cancel_until, days, policy_snapshot)
    values (ev.id, yo, p.id, s.id,
      (select sr.resource_id from public.service_resources sr where sr.service_id = s.id limit 1),
      horario, p_shift, p_guests, nullif(btrim(coalesce(p_notes, '')), ''),
      case when exige then 'esperando_pago' else 'confirmada' end::public.booking_status,
      monto, anticipo,
      case when (tarifa ->> 'activa')::boolean then round(monto * (tarifa ->> 'porcentaje')::numeric, 2) else 0 end,
      tasa, round(monto * tasa, 2),
      case when exige then null else now() end,
      limite,
      case when exige then null else now() + interval '24 hours' end,
      p_days,
      jsonb_build_object('anticipo_pct', pct, 'exige_anticipo', exige, 'forma_de_pago', p_payment_method,
                         'reembolso_completo_dias', 7)
        || case when descuento > 0 then jsonb_build_object('descuento_dias_pct', descuento) else '{}'::jsonb end)
    returning id into nueva;
    if nueva is null or (select resource_id from public.bookings where id = nueva) is null then
      perform private.error_reserva('ORNAL', 'Este servicio todavía no tiene agenda');
    end if;

    insert into public.booking_package_items (booking_id, service_id, discount_pct, days_discount_pct)
    select nueva, x.servicio, x.pct, x.dias_pct
    from jsonb_to_recordset(extras) as x(servicio uuid, pct int, dias_pct int);

    recurso := private.ocupar_paquete(nueva, s.id, dia, p_shift, horario, p_days);
    if recurso is null then
      -- Todo o nada: si un día está ocupado no se aparta ninguno (se deshace toda la operación).
      perform private.error_reserva('ORTKN', case when p_days = 1 then 'El ' || to_char(dia, 'DD/MM/YYYY') || ' ya está ocupado en ese turno'
        else 'Alguno de los días ' || private.texto_dias(dia, p_days) || ' ya está ocupado' end);
    end if;
    update public.bookings set resource_id = recurso where id = nueva returning * into b;

    insert into public.event_items (event_id, service_id, booking_id, estimated_price)
    values (ev.id, s.id, nueva, monto);
    if extras <> '[]'::jsonb then
      perform private.sincronizar_checklist(ev.id);
    end if;
    reservas := reservas || private.json_reserva(b);
    suma := suma + monto;
    -- Si el evento es tan pronto que el plazo del saldo ya pasó, lo que se paga al apartar es todo.
    suma_anticipo := suma_anticipo + b.deposit_amount;
  end loop;

  perform private.avisar(p.owner_id, 'reserva_nueva',
    jsonb_build_object('reservas', cardinality(p_dates), 'evento', ev.id, 'servicio', private.nombre_con_paquete(b.id, s.name)));
  return jsonb_build_object('eventId', ev.id, 'timeZone', ev.time_zone, 'bookings', reservas,
                            'total', suma, 'depositTotal', suma_anticipo);
end;
$function$;


-- ============================================================ Cambiar de fecha o de invitados: el paquete completo

CREATE OR REPLACE FUNCTION public.reschedule_booking(p_booking uuid, p_date date, p_shift uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.bookings;
  horario tstzrange;
  libre boolean;
  nuevo uuid;
  dueno uuid;
begin
  perform private.expirar_reservas();
  select * into b from public.bookings where id = p_booking and user_id = auth.uid();
  if b.id is null then
    perform private.error_reserva('ORNFD', 'Reserva no encontrada');
  end if;
  if b.status not in ('confirmada', 'anticipo_pagado', 'pagada') then
    perform private.error_reserva('ORNAL', 'Esta reserva no se puede reprogramar');
  end if;
  if exists (select 1 from public.booking_changes where booking_id = b.id and status = 'solicitado') then
    perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta en esta reserva');
  end if;
  if not exists (select 1 from public.shifts where id = p_shift and provider_id = b.provider_id) then
    perform private.error_reserva('ORINV', 'Turno desconocido');
  end if;
  -- Una renta de varios días se mueve completa: p_date es su nuevo primer día.
  horario := private.rango_renta(p_shift, p_date, b.days);
  if lower(horario) <= now() then
    perform private.error_reserva('ORINV', 'Elige una fecha que no haya pasado');
  end if;
  if horario = b.during then
    perform private.error_reserva('ORINV', 'Esa es la fecha que ya tienes');
  end if;
  if not private.fechas_abiertas(b.provider_id, p_date, b.days) then
    perform private.error_reserva('ORINV', 'Este proveedor todavía no abre ' || private.texto_dias(p_date, b.days));
  end if;
  select bool_and(private.renta_libre(x, p_date, b.days, p_shift, b.id)) into libre
  from unnest(private.servicios_de(b.id)) x;
  if not libre then
    perform private.error_reserva('ORTKN', case when b.days = 1 then 'Esa fecha ya está ocupada en ese turno'
      else 'Alguno de esos días ya está ocupado' end);
  end if;

  begin
  insert into public.booking_changes (booking_id, requested_by, before, after)
  values (b.id, auth.uid(),
          jsonb_build_object('date', (lower(b.during) at time zone (select time_zone from public.providers where id = b.provider_id))::date,
                             'shift_id', b.shift_id),
          jsonb_build_object('date', p_date, 'shift_id', p_shift,
                             'motivo', nullif(btrim(coalesce(p_reason, '')), '')))
  returning id into nuevo;
  exception when unique_violation then
    perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta en esta reserva');
  end;
  select owner_id into dueno from public.providers where id = b.provider_id;
  perform private.avisar(dueno, 'reprogramacion_solicitada', jsonb_build_object('reserva', b.id, 'folio', b.folio));
  return jsonb_build_object('id', nuevo, 'bookingId', b.id, 'date', p_date, 'shiftId', p_shift,
                            'status', 'solicitado');
end;
$function$;

CREATE OR REPLACE FUNCTION public.answer_reschedule(p_request uuid, p_accept boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.booking_changes;
  b public.bookings;
  dia date;
  turno uuid;
  horario tstzrange;
  recurso uuid;
begin
  select * into b from public.bookings where id = (select booking_id from public.booking_changes where id = p_request) for update;
  select * into c from public.booking_changes where id = p_request for update;
  if c.id is null then
    perform private.error_reserva('ORNFD', 'Solicitud no encontrada');
  end if;
  -- Solo contesta cambios de fecha que pidió el cliente (no las propuestas del propio proveedor).
  if c.requested_by is distinct from b.user_id or not (c.after ? 'date') then
    perform private.error_reserva('ORNFD', 'Solicitud no encontrada');
  end if;
  if not private.owns_provider(b.provider_id) then
    perform private.error_reserva('ORFBD', 'Solo el proveedor contesta el cambio');
  end if;
  if c.status <> 'solicitado' then
    perform private.error_reserva('ORNAL', 'La solicitud ya se contestó');
  end if;
  if p_accept then
    if b.status not in ('confirmada', 'anticipo_pagado', 'pagada') or lower(b.during) <= now() then
      perform private.error_reserva('ORNAL', 'La reserva ya no está vigente');
    end if;
    dia := (c.after ->> 'date')::date;
    turno := (c.after ->> 'shift_id')::uuid;
    horario := private.rango_renta(turno, dia, b.days);
    -- Se suelta el horario actual y se ocupa el nuevo; si ya no está libre, no cambia nada.
    delete from public.resource_slots where booking_id = b.id;
    recurso := private.ocupar_paquete(b.id, b.service_id, dia, turno, horario, b.days);
    if recurso is null then
      perform private.error_reserva('ORTKN', 'La nueva fecha ya se ocupó');
    end if;
    update public.bookings set during = horario, shift_id = turno, resource_id = recurso
    where id = b.id returning * into b;
  end if;
  update public.booking_changes set status = case when p_accept then 'aprobado' else 'rechazado' end
  where id = c.id;
  perform private.avisar(b.user_id, 'reprogramacion_respondida',
    jsonb_build_object('reserva', b.id, 'folio', b.folio, 'aceptada', p_accept));
  return private.json_reserva(b);
end;
$function$;

CREATE OR REPLACE FUNCTION public.modificar_reserva(p_booking uuid, p_invitados integer DEFAULT NULL::integer, p_notas text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.bookings;
  s public.services;
  nuevo_total numeric;
  notas text := nullif(btrim(coalesce(p_notas, '')), '');
  dia date;
  extras jsonb;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  if b.status not in ('confirmada', 'anticipo_pagado', 'pagada') or lower(b.during) <= now() then
    perform private.error_reserva('ORNAL', 'Esta reserva ya no se puede modificar');
  end if;
  if p_notas is not null and coalesce(notas, '') is distinct from coalesce(b.notes, '') then
    if char_length(coalesce(notas, '')) > 1000 then
      perform private.error_reserva('ORINV', 'Las notas pueden tener hasta 1,000 caracteres');
    end if;
    notas := private.ocultar_contacto(notas);
    update public.bookings set notes = notas where id = b.id;
    insert into public.booking_changes (booking_id, requested_by, before, after, status)
    values (b.id, auth.uid(), jsonb_build_object('notas', b.notes), jsonb_build_object('notas', notas), 'aprobado');
  end if;
  if p_invitados is not null and p_invitados <> b.guest_count then
    select * into s from public.services where id = b.service_id;
    if p_invitados < 1 or (s.capacity_max is not null and p_invitados > s.capacity_max)
       or (s.capacity_min is not null and p_invitados < s.capacity_min) then
      perform private.error_reserva('ORINV', 'Ese número de invitados no cabe en este servicio');
    end if;
    if exists (select 1 from public.booking_package_items i join public.services x on x.id = i.service_id
               where i.booking_id = b.id and (p_invitados > x.capacity_max or p_invitados < x.capacity_min)) then
      perform private.error_reserva('ORINV', 'Ese número de invitados no cabe en uno de los servicios del paquete');
    end if;
    if exists (select 1 from public.booking_changes where booking_id = b.id and status = 'solicitado') then
      perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta');
    end if;
    dia := (lower(b.during) at time zone (select time_zone from public.providers where id = b.provider_id))::date;
    -- Con los descuentos que tenía al apartar, aunque el proveedor los haya cambiado después.
    select coalesce(jsonb_agg(jsonb_build_object('servicio', i.service_id, 'pct', i.discount_pct,
             'dias_pct', i.days_discount_pct)), '[]'::jsonb) into extras
    from public.booking_package_items i where i.booking_id = b.id;
    nuevo_total := coalesce(private.total_paquete(b.service_id, dia, b.days, b.shift_id, p_invitados,
      coalesce((b.policy_snapshot ->> 'descuento_dias_pct')::int, 0), extras), b.total);
    -- Nunca menos de lo que el cliente ya pagó: el reembolso de una diferencia llega con pagos (A3).
    if nuevo_total < (case b.status when 'pagada' then b.total when 'anticipo_pagado' then b.deposit_amount else 0 end) then
      perform private.error_reserva('ORNAL', 'Con ese cambio el total quedaría por debajo de lo que el cliente ya pagó');
    end if;
    begin
      insert into public.booking_changes (booking_id, requested_by, before, after)
      values (b.id, auth.uid(), jsonb_build_object('invitados', b.guest_count, 'total', b.total),
              jsonb_build_object('invitados', p_invitados, 'total', nuevo_total));
    exception when unique_violation then
      perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta');
    end;
    perform private.avisar(b.user_id, 'cambio_propuesto',
      jsonb_build_object('reserva', b.id, 'folio', b.folio, 'invitados', p_invitados, 'total', nuevo_total));
  end if;
  return public.reserva_proveedor(b.id);
end;
$function$;


-- ============================================================ Dónde se ve: el nombre dice todo lo apartado

CREATE OR REPLACE FUNCTION public.reserva_proveedor(p_booking uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.bookings;
  p public.providers;
  pagado_conmigo boolean;
  salida jsonb;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  select * into p from public.providers where id = b.provider_id;
  -- Contacto y calificación del cliente: solo con el anticipo pagado (anti-fuga, RF-071 y RF-120).
  pagado_conmigo := private.client_has_paid_me(b.user_id);
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'status', b.status,
    'servicio', private.nombre_con_paquete(b.id, s.name), 'servicioId', s.id, 'tipoEvento', coalesce(e.type, e.name), 'evento', e.name,
    'dia', (lower(b.during) at time zone p.time_zone)::date, 'dias', b.days, 'turno', sh.name,
    'inicio', lower(b.during), 'fin', upper(b.during), 'zona', p.time_zone,
    'invitados', b.guest_count, 'capacidadMin', s.capacity_min, 'capacidadMax', s.capacity_max,
    'notas', case when pagado_conmigo then b.notes else private.ocultar_contacto(b.notes) end,
    'total', b.total, 'anticipo', b.deposit_amount,
    'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                            when 'anticipo_pagado' then b.deposit_amount else 0 end,
    'paquete', private.json_paquete(b.id),
    'comisionTasa', b.commission_rate, 'comision', b.commission_amount,
    'recibes', b.total - b.commission_amount,
    'anticipoVence', b.deposit_due_at, 'anticipoPagadoEl', b.deposit_paid_at, 'saldoVence', b.balance_due_at,
    'sinMultaHasta', b.provider_free_cancel_until, 'creada', b.created_at, 'confirmada', b.confirmed_at,
    'canceladaEl', b.cancelled_at, 'cancelo', b.cancelled_by, 'motivoCancelacion', b.cancel_reason,
    'multaPct', private.multa_proveedor(),
    'multa', (select jsonb_build_object('monto', pp.amount, 'estado', pp.status)
              from public.provider_penalties pp where pp.booking_id = b.id),
    'cliente', jsonb_build_object(
      'nombre', private.nombre_corto(b.user_id),
      'nombreCompleto', case when pagado_conmigo then nullif(btrim(concat_ws(' ', pr.full_name, pr.last_name)), '') end,
      'reservas', (select count(*) from public.bookings x where x.user_id = b.user_id
                   and x.status in ('anticipo_pagado', 'pagada', 'completada')),
      'promedio', case when pagado_conmigo then
                    (select round(avg(c.rating), 1) from public.client_reviews c join public.bookings x on x.id = c.booking_id
                     where x.user_id = b.user_id and c.published_at is not null) end,
      'calificaciones', case when pagado_conmigo then
                    (select count(*) from public.client_reviews c join public.bookings x on x.id = c.booking_id
                     where x.user_id = b.user_id and c.published_at is not null) end,
      'telefono', case when pagado_conmigo then pr.phone end,
      'correo', case when pagado_conmigo then u.email::text end),
    'cambioPendiente', (select jsonb_build_object('id', c.id, 'antes', c.before, 'despues', c.after,
                              'pedidoPor', case when c.requested_by = b.user_id then 'cliente' else 'proveedor' end,
                              'creado', c.created_at)
                        from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    'historial', coalesce((select jsonb_agg(h order by h ->> 'fecha') from (
        select jsonb_build_object('fecha', b.created_at, 'texto', 'Apartó la fecha') h
        union all select jsonb_build_object('fecha', b.confirmed_at, 'texto', 'Se confirmó al instante') where b.confirmed_at is not null
        union all select jsonb_build_object('fecha', b.deposit_paid_at, 'texto', 'Llegó el anticipo') where b.deposit_paid_at is not null
        union all select jsonb_build_object('fecha', c.created_at, 'texto',
                    case when c.after ? 'notas' then 'Cambiaste las notas'
                         when c.after ? 'invitados' then 'Cambio de invitados: ' || (c.before ->> 'invitados') || ' a ' || (c.after ->> 'invitados')
                         else 'Cambio de fecha' end
                    || case c.status when 'solicitado' then ' (espera respuesta)' when 'rechazado' then ' (rechazado)' else '' end)
          from public.booking_changes c where c.booking_id = b.id
        union all select jsonb_build_object('fecha', b.cancelled_at, 'texto',
                    'Cancelada por ' || case b.cancelled_by when 'proveedor' then 'ti' else 'el cliente' end)
          where b.cancelled_at is not null) x), '[]'::jsonb),
    'miCalificacion', (select jsonb_build_object('rating', cr.rating, 'pagos', cr.payment_punctuality,
                              'trato', cr.respect, 'acuerdos', cr.agreements, 'comentario', cr.comment,
                              'publicada', cr.published_at)
                       from public.client_reviews cr where cr.booking_id = b.id),
    'puedeCalificar', b.status = 'completada' and upper(b.during) > now() - interval '14 days'
                      and not exists (select 1 from public.client_reviews cr where cr.booking_id = b.id),
    'resena', (select jsonb_build_object('id', r.id, 'rating', r.rating, 'comentario', r.comment,
                       'respuesta', r.reply, 'respondida', r.replied_at, 'publicada', r.published_at)
               from public.reviews r where r.booking_id = b.id and r.published_at is not null)
  ) into salida
  from public.services s
  join public.events e on e.id = b.event_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles pr on pr.id = b.user_id
  left join auth.users u on u.id = b.user_id
  where s.id = b.service_id;
  return salida;
end;
$function$;

CREATE OR REPLACE FUNCTION public.mis_reservas()
 RETURNS TABLE(id uuid, folio text, status booking_status, evento_id uuid, evento text, evento_fecha date, evento_invitados integer, zona text, proveedor_id uuid, proveedor text, proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamp with time zone, fin timestamp with time zone, invitados integer, notas text, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamp with time zone, anticipo_pagado_el timestamp with time zone, saldo_vence timestamp with time zone, saldo_dias integer, proveedor_cancela_hasta timestamp with time zone, exige_anticipo boolean, creada timestamp with time zone, cancelada_el timestamp with time zone, cancelo text, motivo_cancelacion text, cambio_pendiente jsonb, telefono text, correo text, dias integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select b.id, b.folio, b.status, e.id, e.name, e.date, e.guest_count, e.time_zone, p.id, p.name,
    p.slug, s.id, private.nombre_con_paquete(b.id, s.name),
    (select m.url from public.media m where m.provider_id = p.id and (m.service_id = s.id or m.service_id is null)
     order by m.is_main desc, (m.service_id = s.id) desc nulls last, m.position limit 1),
    (lower(b.during) at time zone p.time_zone)::date, sh.name, lower(b.during), upper(b.during),
    b.guest_count, b.notes, b.total, b.deposit_amount,
    case b.status when 'pagada' then b.total when 'completada' then b.total
                  when 'anticipo_pagado' then b.deposit_amount else 0 end,
    b.deposit_due_at, b.deposit_paid_at, b.balance_due_at,
    coalesce((b.policy_snapshot ->> 'saldo_dias')::int, 3), b.provider_free_cancel_until,
    coalesce((b.policy_snapshot ->> 'exige_anticipo')::boolean, true),
    b.created_at, b.cancelled_at, b.cancelled_by, b.cancel_reason,
    (select jsonb_build_object('id', c.id, 'fecha', c.after ->> 'date', 'turno',
            (select name from public.shifts where id = (c.after ->> 'shift_id')::uuid),
            'invitados', (c.after ->> 'invitados')::int, 'invitadosAntes', (c.before ->> 'invitados')::int,
            'total', (c.after ->> 'total')::numeric,
            'pedidoPor', case when c.requested_by = b.user_id then 'cliente' else 'proveedor' end)
     from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then o.phone end,
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then u.email::text end, b.days
  from public.bookings b
  join public.events e on e.id = b.event_id
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles o on o.id = p.owner_id
  left join auth.users u on u.id = p.owner_id
  where b.user_id = auth.uid()
  order by lower(b.during)
$function$;

CREATE OR REPLACE FUNCTION public.reservas_proveedor()
 RETURNS TABLE(id uuid, folio text, status booking_status, servicio_id uuid, servicio text, tipo_evento text, cliente text, dia date, turno text, inicio timestamp with time zone, fin timestamp with time zone, invitados integer, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamp with time zone, saldo_vence timestamp with time zone, sin_multa_hasta timestamp with time zone, creada timestamp with time zone, cancelo text, cambio_pendiente boolean, por_calificar boolean, dias integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select b.id, b.folio, b.status, s.id, private.nombre_con_paquete(b.id, s.name), coalesce(e.type, e.name), private.nombre_corto(b.user_id),
    (lower(b.during) at time zone p.time_zone)::date, sh.name, lower(b.during), upper(b.during),
    b.guest_count, b.total, b.deposit_amount,
    case b.status when 'pagada' then b.total when 'completada' then b.total
                  when 'anticipo_pagado' then b.deposit_amount else 0 end,
    b.deposit_due_at, b.balance_due_at, b.provider_free_cancel_until, b.created_at, b.cancelled_by,
    exists (select 1 from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado'),
    b.status = 'completada' and upper(b.during) > now() - interval '14 days'
      and not exists (select 1 from public.client_reviews cr where cr.booking_id = b.id), b.days
  from public.bookings b
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  join public.events e on e.id = b.event_id
  left join public.shifts sh on sh.id = b.shift_id
  where p.owner_id = auth.uid() and b.status <> 'expirada'
  order by lower(b.during)
$function$;

CREATE OR REPLACE FUNCTION public.calendario_proveedor(p_provider uuid, p_from date, p_to date, p_service uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.providers;
  hoy date;
  hasta date := least(p_to, p_from + 61);  -- como máximo dos meses por consulta
  salida jsonb;
begin
  p := private.negocio_para_bloquear(p_provider, null, p_service);
  hoy := (now() at time zone p.time_zone)::date;
  with recursos as (
    select r.id from private.recursos_de(p.id, p_service) r(id)
  ),
  celdas as (
    select d.day::date as dia, sh.id as turno, sh.start_time, sh.end_time,
      private.rango_turno(sh.id, d.day::date) as horario
    from generate_series(p_from, hasta, interval '1 day') d(day)
    join public.shifts sh on sh.provider_id = p.id
  ),
  por_recurso as (
    select c.dia, c.turno, o.reservas, o.bloqueos, o.ocupado, a.cerrado, a.reglas
    from celdas c cross join recursos r
    cross join lateral (
      select array_agg(rs.booking_id) filter (where rs.booking_id is not null) as reservas,
        array_agg(rs.block_id) filter (where rs.block_id is not null) as bloqueos,
        count(*) > 0 as ocupado
      from public.resource_slots rs
      where rs.resource_id = r.id and rs.during && c.horario
        and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())) o
    cross join lateral (
      select array_agg(av.block_id) filter (where av.block_id is not null) as reglas,
        count(*) > 0 as cerrado
      from public.availability av
      where av.resource_id = r.id
        and (av.weekday is null or av.weekday = extract(dow from c.dia))
        and (av.shift_id is null or av.shift_id = c.turno)
        and (av.from_date is null or c.dia >= av.from_date)
        and (av.to_date is null or c.dia <= av.to_date)) a
  ),
  agenda as (
    select c.dia, c.turno, c.start_time, c.end_time, lower(c.horario) <= now() as pasado,
      (select count(*) from por_recurso x where x.dia = c.dia and x.turno = c.turno) as total,
      (select count(*) from por_recurso x where x.dia = c.dia and x.turno = c.turno
         and not x.ocupado and not x.cerrado) as libres,
      (select coalesce(jsonb_agg(distinct u), '[]') from por_recurso x, unnest(x.reservas) u
       where x.dia = c.dia and x.turno = c.turno) as reservas,
      (select coalesce(jsonb_agg(distinct u), '[]') from por_recurso x,
         unnest(coalesce(x.bloqueos, '{}') || coalesce(x.reglas, '{}')) u
       where x.dia = c.dia and x.turno = c.turno) as bloqueos
    from celdas c
  )
  select jsonb_build_object(
    'hoy', hoy,
    'turnos', (select coalesce(jsonb_agg(jsonb_build_object('id', sh.id, 'nombre', sh.name,
        'inicio', to_char(sh.start_time, 'HH24:MI'), 'fin', to_char(sh.end_time, 'HH24:MI'))
        order by sh.start_time, sh.end_time <= sh.start_time, sh.end_time), '[]')
      from public.shifts sh where sh.provider_id = p.id),
    'servicios', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.name)
        order by s.created_at, s.name), '[]')
      from public.services s where s.provider_id = p.id and s.active),
    'dias', (select coalesce(jsonb_agg(jsonb_build_object('dia', x.dia, 'turnos', x.turnos) order by x.dia), '[]')
      from (select dia, jsonb_agg(jsonb_build_object('turno', turno, 'pasado', pasado, 'total', total,
              'libres', libres, 'reservas', reservas, 'bloqueos', bloqueos)
              order by start_time, end_time <= start_time, end_time) as turnos
            from agenda group by dia) x),
    'reservas', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', b.id, 'folio', b.folio, 'status', b.status, 'servicio', private.nombre_con_paquete(b.id, s.name),
        'cliente', private.nombre_corto(b.user_id), 'tipoEvento', coalesce(e.type, e.name),
        'dia', (lower(b.during) at time zone p.time_zone)::date, 'dias', b.days, 'turno', sh.name,
        'inicio', to_char(lower(b.during) at time zone p.time_zone, 'HH24:MI'),
        'fin', to_char(upper(b.during) at time zone p.time_zone, 'HH24:MI'),
        'invitados', b.guest_count, 'anticipo', b.deposit_amount,
        'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                                when 'anticipo_pagado' then b.deposit_amount else 0 end)
        order by lower(b.during)), '[]')
      from public.bookings b
      join public.services s on s.id = b.service_id
      join public.events e on e.id = b.event_id
      left join public.shifts sh on sh.id = b.shift_id
      where b.id in (select u from por_recurso x, unnest(x.reservas) u)),
    'bloqueos', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.kind,
        'motivo', c.reason, 'turno', c.shift_id, 'servicio', s.name, 'semanal', c.weekday is not null,
        'anual', c.yearly,
        'juntos', (select count(*) from public.calendar_blocks g where g.group_id = c.group_id))), '[]')
      from public.calendar_blocks c left join public.services s on s.id = c.service_id
      where c.id in (select u from por_recurso x,
                       unnest(coalesce(x.bloqueos, '{}') || coalesce(x.reglas, '{}')) u)),
    -- Lo que sigue vigente de hoy en adelante, agrupado como se bloqueó.
    'cierres', (select coalesce(jsonb_agg(to_jsonb(g) - 'orden' order by g.orden, g.desde), '[]')
      from (select (array_agg(c.id))[1] as id, c.kind as tipo, c.reason as motivo, s.name as servicio,
              sh.name as turno, min(coalesce(c.day, c.from_date)) as desde,
              max(coalesce(c.day, c.to_date)) as hasta, count(c.day) as fechas,
              coalesce(array_agg(c.weekday order by (c.weekday + 6) % 7) filter (where c.weekday is not null), '{}') as semana,
              (count(c.day) = 0)::int as orden
            from public.calendar_blocks c
            left join public.services s on s.id = c.service_id
            left join public.shifts sh on sh.id = c.shift_id
            where c.provider_id = p.id and not c.yearly
              and (p_service is null or c.service_id is null or c.service_id = p_service)
            group by c.group_id, c.kind, c.reason, s.name, sh.name
            having bool_or(coalesce(c.day, c.to_date, hoy) >= hoy)) g)
  ) into salida;
  return salida;
end;
$function$;

CREATE OR REPLACE FUNCTION public.armador_resumen(p_event uuid)
 RETURNS TABLE(item_id uuid, service_id uuid, service_name text, provider_slug text, provider_name text, category_slug text, category_name text, shift_id uuid, shift_name text, total numeric, deposit numeric, fee numeric, requires_deposit boolean, available boolean, booking_id uuid, booking_status text, photo text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ev public.events := private.mi_evento(p_event);
  tarifa jsonb := coalesce((select value from public.app_settings where key = 'tarifa_servicio'), '{}');
  pct_tarifa numeric := case when (tarifa ->> 'activa')::boolean
                             then (tarifa ->> 'porcentaje')::numeric else 0 end;
begin
  return query
  select x.id, s.id, private.nombre_con_paquete(b.id, s.name), p.slug, p.name, cat.slug, cat.name, sh.id, sh.name,
         x.monto,
         case when b.id is not null then b.deposit_amount
              else least(x.monto, greatest(500, round(x.monto * coalesce(s.deposit_pct, p.deposit_pct) / 100.0, 2))) end,
         case when b.id is not null then b.user_fee else round(x.monto * pct_tarifa, 2) end,
         coalesce(s.requires_deposit, p.requires_deposit_to_book),
         b.id is not null or (
           x.monto is not null and s.active and p.status = 'aprobado'
           and (s.capacity_max is null or ev.guest_count is null or s.capacity_max >= ev.guest_count)
           and exists (select 1 from public.service_calendar(s.id, ev.date, ev.date) c
                       where c.shift_id = sh.id and c.state = 'libre')),
         b.id, b.status::text, private.foto_servicio(s.id)
  from (
    select ei.*, case when ei.booking_id is not null
                      then (select bk.total from public.bookings bk where bk.id = ei.booking_id)
                      when ev.date is null or ev.guest_count is null or ei.shift_id is null then null
                      else round(private.precio_reserva(ei.service_id, ev.date, ei.shift_id, ev.guest_count), 2)
                 end as monto
    from public.event_items ei where ei.event_id = ev.id
  ) x
  join public.services s on s.id = x.service_id
  join public.providers p on p.id = s.provider_id
  left join public.categories cat on cat.id = s.category_id
  left join public.bookings b on b.id = x.booking_id
  left join public.shifts sh on sh.id = coalesce(b.shift_id, x.shift_id)
  where b.id is null or b.status not in ('cancelada', 'expirada')
  order by x.created_at;
end;
$function$;

CREATE OR REPLACE FUNCTION public.equipo_evento(p_booking uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.bookings;
  ev public.events;
  apartadas constant public.booking_status[] :=
    array['confirmada', 'anticipo_pagado', 'pagada', 'completada']::public.booking_status[];
  equipo jsonb;
  lugar record;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  select * into ev from public.events where id = b.event_id;
  if not ev.providers_coordinate or not (b.status = any (apartadas)) then
    return null;
  end if;

  select jsonb_agg(jsonb_build_object(
           'id', x.id, 'negocio', p.name, 'categoria', c.name,
           -- Texto libre del proveedor: se le quitan teléfonos, correos y redes.
           'servicio', private.ocultar_contacto(private.nombre_con_paquete(x.id, s.name)),
           'dia', (lower(x.during) at time zone ev.time_zone)::date,
           'turno', private.ocultar_contacto(sh.name),
           'inicio', lower(x.during), 'fin', upper(x.during))
           order by lower(x.during), p.name, s.name)
    into equipo
  from public.bookings x
  join public.providers p on p.id = x.provider_id
  join public.services s on s.id = x.service_id
  join public.categories c on c.id = s.category_id
  left join public.shifts sh on sh.id = x.shift_id
  where x.event_id = b.event_id and x.provider_id <> b.provider_id and x.status = any (apartadas);
  if equipo is null then
    return null;
  end if;

  -- Dónde es: el salón apartado, con la colonia que ya es pública. La calle no se enseña. Si hay
  -- varios (fiesta de dos días, o misa en un jardín y cena en un salón), el que coincide con mi
  -- horario; entre esos, el mío; y si ninguno coincide, el más cercano a mi hora.
  select p.name as nombre, coalesce(s.address_colonia, p.colonia) as colonia,
         x.provider_id = b.provider_id as es_mio, x.guest_count as invitados,
         (lower(x.during) at time zone ev.time_zone)::date as dia
    into lugar
  from public.bookings x
  join public.providers p on p.id = x.provider_id
  join public.services s on s.id = any (private.servicios_de(x.id))
  join public.categories c on c.id = s.category_id
  where x.event_id = b.event_id and c.slug = 'salones' and x.status = any (apartadas)
  order by x.during && b.during desc, x.provider_id = b.provider_id desc,
           abs(extract(epoch from lower(x.during) - lower(b.during))), x.id
  limit 1;

  return jsonb_build_object(
    'zona', ev.time_zone,
    -- Mi día en la hora del evento, para compararlo con el de los demás.
    'miDia', (lower(b.during) at time zone ev.time_zone)::date,
    -- Lo acordado con el salón es lo más reciente: el número del evento no cambia al modificar.
    'invitados', coalesce(lugar.invitados, ev.guest_count),
    'lugar', case when lugar.nombre is not null then
               jsonb_build_object('nombre', lugar.nombre, 'colonia', lugar.colonia,
                                  'esMio', lugar.es_mio, 'dia', lugar.dia) end,
    'proveedores', equipo);
end;
$function$;

CREATE OR REPLACE FUNCTION public.mis_eventos()
 RETURNS TABLE(id uuid, nombre text, tipo text, fecha date, invitados integer, presupuesto numeric, estado text, zona text, reservas integer, reservado numeric, por_pagar numeric, tareas integer, tareas_listas integer, categorias text[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.id, e.name, e.type, e.date, e.guest_count, e.budget, e.status, e.time_zone,
    (select count(*)::int from public.bookings b where b.event_id = e.id
       and b.status not in ('cancelada', 'expirada')),
    coalesce((select sum(b.total) from public.bookings b where b.event_id = e.id
       and b.status not in ('cancelada', 'expirada')), 0),
    coalesce((select sum(b.total - case b.status when 'pagada' then b.total when 'completada' then b.total
                                                  when 'anticipo_pagado' then b.deposit_amount else 0 end)
              from public.bookings b where b.event_id = e.id and b.status not in ('cancelada', 'expirada')), 0),
    (select count(*)::int from public.event_tasks t where t.event_id = e.id),
    (select count(*)::int from public.event_tasks t where t.event_id = e.id and t.done_at is not null),
    array(select distinct c.name from public.bookings b join public.services s on s.id = any (private.servicios_de(b.id))
          join public.categories c on c.id = s.category_id
          where b.event_id = e.id and b.status not in ('cancelada', 'expirada') order by c.name)
  from public.events e
  where e.user_id = auth.uid()
  order by e.date nulls last
$function$;

CREATE OR REPLACE FUNCTION private.cumplidas(p_event uuid)
 RETURNS TABLE(categoria text, detalle text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct on (c.slug) c.slug,
         p.name || ' · ' || case b.status when 'esperando_pago' then 'apartado'
                                          when 'confirmada' then 'confirmado'
                                          else 'pagado' end
  from public.bookings b
  join public.services s on s.id = any (private.servicios_de(b.id))
  join public.categories c on c.id = s.category_id
  join public.providers p on p.id = b.provider_id
  where b.event_id = p_event
    and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada', 'completada')
  union all
  select 'invitados', n || ' personas'
  from (select coalesce(e.guest_count,
                        (select max(b.guest_count) from public.bookings b where b.event_id = e.id
                           and b.status not in ('cancelada', 'expirada'))) as n
        from public.events e where e.id = p_event) x
  where n is not null
$function$;

CREATE OR REPLACE FUNCTION public.block_weekly(p_provider uuid, p_weekdays integer[], p_shift uuid DEFAULT NULL::uuid, p_service uuid DEFAULT NULL::uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.providers;
  grupo uuid := gen_random_uuid();
  hoy date;
  desde date;
  d int;
  bloqueo uuid;
  creados int := 0;
begin
  p := private.negocio_para_bloquear(p_provider, p_shift, p_service);
  hoy := (now() at time zone p.time_zone)::date;
  desde := greatest(coalesce(p_from, hoy), hoy);
  if p_weekdays is null or cardinality(p_weekdays) = 0
     or exists (select 1 from unnest(p_weekdays) x where x is null or x not between 0 and 6) then
    perform private.error_reserva('ORINV', 'Elige al menos un día de la semana');
  end if;
  if p_to is not null and p_to < desde then
    perform private.error_reserva('ORINV', 'La fecha final va después de la inicial');
  end if;
  if char_length(btrim(p_reason)) > 120 then
    perform private.error_reserva('ORINV', 'El motivo puede tener hasta 120 letras');
  end if;
  if not exists (select 1 from private.recursos_de(p.id, p_service)) then
    perform private.error_reserva('ORINV', 'Primero publica un servicio');
  end if;

  for d in select distinct x from unnest(p_weekdays) x loop
    continue when exists (
      select 1 from public.calendar_blocks c
      where c.provider_id = p.id and c.weekday = d
        and c.shift_id is not distinct from p_shift and c.service_id is not distinct from p_service
        and c.from_date <= desde and (c.to_date is null or c.to_date >= p_to));
    insert into public.calendar_blocks
      (provider_id, group_id, service_id, reason, weekday, from_date, to_date, shift_id)
    values (p.id, grupo, p_service, nullif(btrim(p_reason), ''), d, desde, p_to, p_shift)
    returning id into bloqueo;
    -- Cerrar un horario cierra también los que se enciman con él ("Día completo").
    insert into public.availability (resource_id, weekday, shift_id, from_date, to_date, block_id)
    select r, d, t.id, desde, p_to, bloqueo
    from private.recursos_de(p.id, p_service) r
    cross join lateral (
      select null::uuid as id where p_shift is null
      union all
      select sh.id from public.shifts sh
      where p_shift is not null and sh.provider_id = p.id
        and private.rango_turno(sh.id, hoy) && private.rango_turno(p_shift, hoy)) t;
    creados := creados + 1;
  end loop;
  return jsonb_build_object('groupId', case when creados > 0 then grupo end, 'conflicts', (
    select coalesce(jsonb_agg(distinct x.dia order by x.dia), '[]')
    from public.bookings b
    cross join lateral (select (lower(b.during) at time zone p.time_zone)::date as dia) x
    where b.provider_id = p.id and (p_service is null or p_service = any (private.servicios_de(b.id)))
      and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada')
      and extract(dow from x.dia)::int = any (p_weekdays)
      and x.dia >= desde and (p_to is null or x.dia <= p_to)
      and (p_shift is null or b.during && private.rango_turno(p_shift, x.dia))));
end;
$function$;

CREATE OR REPLACE FUNCTION public.paquetes_del_servicio(p_servicio uuid)
 RETURNS TABLE(servicio uuid, nombre text, categoria text, descuento integer, precio numeric, foto text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select o.id, o.name, c.slug, sc.discount_pct,
         (select pr.amount from public.prices pr
          where pr.service_id = o.id and pr.season_start is null and pr.weekdays is null limit 1),
         private.foto_servicio(o.id)
  from public.service_combos sc
  join public.services o on o.id = case when sc.service_a = p_servicio then sc.service_b else sc.service_a end
  join public.categories c on c.id = o.category_id
  where p_servicio in (sc.service_a, sc.service_b)
    and ((o.active and exists (select 1 from public.services s where s.id = p_servicio and s.active))
         or private.owns_provider(sc.provider_id) or private.tiene_permiso('aprobar_negocios'))
  order by sc.discount_pct desc, o.name;
$function$;

-- ============================================================ Permisos
revoke execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[])
  from public, anon;
grant execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[])
  to authenticated;
revoke execute on function public.opciones_paquete(uuid, date, uuid, int, int) from public;
grant execute on function public.opciones_paquete(uuid, date, uuid, int, int) to anon, authenticated;
revoke execute on function private.servicios_de(uuid), private.nombre_con_paquete(uuid, text),
  private.json_paquete(uuid), private.armar_paquete(uuid, uuid[], int, int),
  private.total_paquete(uuid, date, int, uuid, int, int, jsonb),
  private.ocupar_paquete(uuid, uuid, date, uuid, tstzrange, int) from public, anon, authenticated;
