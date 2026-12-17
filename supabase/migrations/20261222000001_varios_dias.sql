-- Rentar varios días seguidos (decisión de Ricardo, 16/12/2026; RF-126): expos, ferias y bodas de fin
-- de semana. Cada proveedor decide por servicio si lo permite, hasta cuántos días y con qué descuento.
--
-- Una renta de varios días es UNA sola reserva: su horario va del inicio del turno del primer día al
-- final del turno del último, así que las noches de en medio quedan ocupadas y el montaje no se quita.
-- Por eso lleva un anticipo, un saldo y un folio, y se cancela o cambia de fecha completa.

alter table public.services
  add column multi_day_max int not null default 1 check (multi_day_max between 1 and 30),
  add column multi_day_discount_pct int check (multi_day_discount_pct between 1 and 50),
  add column multi_day_discount_from int,
  add constraint services_descuento_dias check (
    (multi_day_discount_pct is null and multi_day_discount_from is null)
    or (multi_day_discount_pct is not null and multi_day_discount_from is not null
        and multi_day_discount_from between 2 and multi_day_max));
comment on column public.services.multi_day_max is 'Cuántos días seguidos se puede rentar (1 = un solo día).';
comment on column public.services.multi_day_discount_pct is 'Descuento sobre la suma de los días (1 a 50 %); vacío = sin descuento.';
comment on column public.services.multi_day_discount_from is 'Desde cuántos días aplica el descuento.';
grant select (multi_day_max, multi_day_discount_pct, multi_day_discount_from) on public.services to anon, authenticated;

alter table public.bookings add column days int not null default 1 check (days between 1 and 30);
comment on column public.bookings.days is 'Días seguidos de la renta; `during` va del inicio del primero al final del último.';
grant select (days) on public.bookings to authenticated;

-- ============================================================ Ayudantes
create function private.texto_dias(p_dia date, p_dias int) returns text
language sql immutable set search_path = '' as $$
  select case when p_dias = 1 then 'el ' || to_char(p_dia, 'DD/MM/YYYY')
    else 'del ' || to_char(p_dia, 'DD/MM/YYYY') || ' al ' || to_char(p_dia + p_dias - 1, 'DD/MM/YYYY') end
$$;

create function private.rango_renta(p_turno uuid, p_dia date, p_dias int) returns tstzrange
language sql stable security definer set search_path = '' as $$
  select tstzrange(lower(private.rango_turno(p_turno, p_dia)),
                   upper(private.rango_turno(p_turno, p_dia + p_dias - 1)))
$$;

create function private.fechas_abiertas(p_provider uuid, p_dia date, p_dias int) returns boolean
language sql stable security definer set search_path = '' as $$
  select bool_and(private.fecha_abierta(p_provider, p_dia + n)) from generate_series(0, p_dias - 1) n
$$;

create function private.descuento_dias(p_servicio uuid, p_dias int) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce((select multi_day_discount_pct from public.services
                   where id = p_servicio and p_dias >= multi_day_discount_from), 0)
$$;

-- Suma del precio de cada día (cada uno con su tarifa) menos el descuento; null si a uno le falta precio.
create function private.total_renta(p_servicio uuid, p_dia date, p_dias int, p_turno uuid, p_invitados int,
                                    p_descuento int default 0) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when count(x.monto) = p_dias then round(sum(x.monto) * (100 - coalesce(p_descuento, 0)) / 100.0, 2) end
  from (select round(private.precio_reserva(p_servicio, p_dia + n, p_turno, p_invitados), 2) as monto
        from generate_series(0, p_dias - 1) n) x
$$;

-- ¿El recurso está cerrado en algún momento de la renta? Un día, igual que siempre. Con varios, también
-- cuenta un cierre de otro turno que caiga en medio (la noche del sábado en una renta de viernes a domingo).
create function private.renta_cerrada(p_recurso uuid, p_dia date, p_dias int, p_turno uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when p_dias = 1 then private.recurso_cerrado(p_recurso, p_dia, p_turno)
    else exists (
      select 1 from generate_series(0, p_dias - 1) n
      cross join lateral (select p_dia + n as dia) d
      join public.availability a on a.resource_id = p_recurso
        and (a.weekday is null or a.weekday = extract(dow from d.dia))
        and (a.from_date is null or d.dia >= a.from_date)
        and (a.to_date is null or d.dia <= a.to_date)
      where a.shift_id is null or a.shift_id = p_turno
         or private.rango_turno(a.shift_id, d.dia) && private.rango_renta(p_turno, p_dia, p_dias)) end
$$;

-- ¿Queda un recurso libre durante toda la renta? Al cambiar de fecha no cuenta la propia reserva.
create function private.renta_libre(p_servicio uuid, p_dia date, p_dias int, p_turno uuid,
                                    p_reserva uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.service_resources sr
    join public.resources r on r.id = sr.resource_id and r.active
    where sr.service_id = p_servicio
      and not private.renta_cerrada(r.id, p_dia, p_dias, p_turno)
      and not exists (
        select 1 from public.resource_slots rs
        where rs.resource_id = r.id and rs.during && private.rango_renta(p_turno, p_dia, p_dias)
          and rs.booking_id is distinct from p_reserva
          and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())))
$$;

-- ============================================================ El proveedor lo configura
create function public.fijar_varios_dias(p_servicio uuid, p_max int, p_descuento int default null,
                                         p_desde int default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.services s join public.providers p on p.id = s.provider_id
                 where s.id = p_servicio and p.owner_id = auth.uid()) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  if p_max is null or p_max not between 1 and 30 then
    raise exception 'Puedes rentar de 1 a 30 días seguidos' using errcode = '22023';
  end if;
  if p_max > 1 and p_descuento is not null then
    if p_descuento not between 1 and 50 then
      raise exception 'El descuento va de 1 %% a 50 %%' using errcode = '22023';
    end if;
    if p_desde is null or p_desde not between 2 and p_max then
      raise exception 'El descuento empieza entre 2 y % días', p_max using errcode = '22023';
    end if;
  end if;
  update public.services set
    multi_day_max = p_max,
    multi_day_discount_pct = case when p_max > 1 then p_descuento end,
    multi_day_discount_from = case when p_max > 1 and p_descuento is not null then p_desde end
  where id = p_servicio;
end;
$$;

-- ============================================================ El cliente elige el último día
-- Desde un primer día y turno, cuántos días seguidos quedan libres y cuánto cuesta cada opción. Se
-- detiene en el primer día que no se puede. La primera fila (un día) sale siempre que tenga precio.
create function public.opciones_renta(p_service uuid, p_from date, p_shift uuid, p_guests int)
returns table (dias int, hasta date, libre boolean, subtotal numeric, descuento_pct int, total numeric,
               anticipo numeric)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.services;
  p public.providers;
  pct int;
begin
  select * into s from public.services x where x.id = p_service and x.active;
  select * into p from public.providers x where x.id = s.provider_id and x.status = 'aprobado';
  if p.id is null or not exists (select 1 from public.shifts sh where sh.id = p_shift and sh.provider_id = p.id) then
    return;
  end if;
  pct := coalesce(s.deposit_pct, p.deposit_pct);
  for n in 1..s.multi_day_max loop
    dias := n;
    hasta := p_from + n - 1;
    libre := lower(private.rango_turno(p_shift, p_from)) > now()
      and private.fechas_abiertas(p.id, p_from, n) and private.renta_libre(s.id, p_from, n, p_shift);
    subtotal := private.total_renta(s.id, p_from, n, p_shift, greatest(p_guests, 1));
    exit when subtotal is null or (n > 1 and not libre);
    descuento_pct := private.descuento_dias(s.id, n);
    total := private.total_renta(s.id, p_from, n, p_shift, greatest(p_guests, 1), descuento_pct);
    -- Regla P05: si el plazo del saldo ya pasó, se paga todo al apartar.
    anticipo := case
      when lower(private.rango_turno(p_shift, p_from)) - make_interval(days => coalesce(s.balance_due_days, 3)) <= now()
        then total
      else least(total, greatest(500, round(total * pct / 100.0, 2))) end;
    return next;
    exit when not libre;
  end loop;
end;
$$;

-- ============================================================ Motor de reservas
drop function private.ocupar_horario(uuid, uuid, date, uuid, tstzrange);
CREATE OR REPLACE FUNCTION private.ocupar_horario(p_reserva uuid, p_servicio uuid, p_dia date, p_turno uuid, p_horario tstzrange, p_dias integer DEFAULT 1)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
begin
  for r in
    select res.id from public.service_resources sr
    join public.resources res on res.id = sr.resource_id and res.active
    where sr.service_id = p_servicio
    order by res.created_at
  loop
    continue when private.renta_cerrada(r.id, p_dia, p_dias, p_turno);
    begin
      insert into public.resource_slots (resource_id, during, kind, booking_id)
      values (r.id, p_horario, 'reserva', p_reserva);
      return r.id;
    exception when exclusion_violation then
      -- Ocupado (quizá por alguien que apartó en este mismo instante): siguiente recurso.
    end;
  end loop;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION private.json_reserva(b bookings)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'eventId', b.event_id, 'providerId', b.provider_id,
    'serviceId', b.service_id,
    'date', (lower(b.during) at time zone p.time_zone)::date,
    'days', b.days, 'shiftId', b.shift_id, 'timeZone', e.time_zone, 'guestCount', b.guest_count,
    'status', b.status, 'total', b.total, 'depositAmount', b.deposit_amount,
    'depositDueAt', b.deposit_due_at, 'providerFreeCancelUntil', b.provider_free_cancel_until)
  from public.providers p, public.events e
  where p.id = b.provider_id and e.id = b.event_id
$function$;

-- `p_days`: días seguidos a partir de la fecha. Sin él, todo sigue igual (una reserva por fecha).
drop function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text);
CREATE OR REPLACE FUNCTION public.create_booking(p_service uuid, p_dates date[], p_shift uuid, p_guests integer, p_notes text DEFAULT NULL::text, p_event uuid DEFAULT NULL::uuid, p_event_time_zone text DEFAULT NULL::text, p_payment_method text DEFAULT NULL::text, p_event_name text DEFAULT NULL::text, p_days integer DEFAULT 1)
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
    monto := private.total_renta(s.id, dia, p_days, p_shift, p_guests, descuento);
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

    recurso := private.ocupar_horario(nueva, s.id, dia, p_shift, horario, p_days);
    if recurso is null then
      -- Todo o nada: si un día está ocupado no se aparta ninguno (se deshace toda la operación).
      perform private.error_reserva('ORTKN', case when p_days = 1 then 'El ' || to_char(dia, 'DD/MM/YYYY') || ' ya está ocupado en ese turno'
        else 'Alguno de los días ' || private.texto_dias(dia, p_days) || ' ya está ocupado' end);
    end if;
    update public.bookings set resource_id = recurso where id = nueva returning * into b;

    insert into public.event_items (event_id, service_id, booking_id, estimated_price)
    values (ev.id, s.id, nueva, monto);
    reservas := reservas || private.json_reserva(b);
    suma := suma + monto;
    -- Si el evento es tan pronto que el plazo del saldo ya pasó, lo que se paga al apartar es todo.
    suma_anticipo := suma_anticipo + b.deposit_amount;
  end loop;

  perform private.avisar(p.owner_id, 'reserva_nueva',
    jsonb_build_object('reservas', cardinality(p_dates), 'evento', ev.id, 'servicio', s.name));
  return jsonb_build_object('eventId', ev.id, 'timeZone', ev.time_zone, 'bookings', reservas,
                            'total', suma, 'depositTotal', suma_anticipo);
end;
$function$;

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
  libre := private.renta_libre(b.service_id, p_date, b.days, p_shift, b.id);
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
    recurso := private.ocupar_horario(b.id, b.service_id, dia, turno, horario, b.days);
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
    if exists (select 1 from public.booking_changes where booking_id = b.id and status = 'solicitado') then
      perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta');
    end if;
    dia := (lower(b.during) at time zone (select time_zone from public.providers where id = b.provider_id))::date;
    nuevo_total := coalesce(private.total_renta(b.service_id, dia, b.days, b.shift_id, p_invitados,
      coalesce((b.policy_snapshot ->> 'descuento_dias_pct')::int, 0)), b.total);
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
    'servicio', s.name, 'servicioId', s.id, 'tipoEvento', coalesce(e.type, e.name), 'evento', e.name,
    'dia', (lower(b.during) at time zone p.time_zone)::date, 'dias', b.days, 'turno', sh.name,
    'inicio', lower(b.during), 'fin', upper(b.during), 'zona', p.time_zone,
    'invitados', b.guest_count, 'capacidadMin', s.capacity_min, 'capacidadMax', s.capacity_max,
    'notas', case when pagado_conmigo then b.notes else private.ocultar_contacto(b.notes) end,
    'total', b.total, 'anticipo', b.deposit_amount,
    'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                            when 'anticipo_pagado' then b.deposit_amount else 0 end,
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
        'id', b.id, 'folio', b.folio, 'status', b.status, 'servicio', s.name,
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

drop function public.mis_reservas();
CREATE OR REPLACE FUNCTION public.mis_reservas()
 RETURNS TABLE(id uuid, folio text, status booking_status, evento_id uuid, evento text, evento_fecha date, evento_invitados integer, zona text, proveedor_id uuid, proveedor text, proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamp with time zone, fin timestamp with time zone, invitados integer, notas text, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamp with time zone, anticipo_pagado_el timestamp with time zone, saldo_vence timestamp with time zone, saldo_dias integer, proveedor_cancela_hasta timestamp with time zone, exige_anticipo boolean, creada timestamp with time zone, cancelada_el timestamp with time zone, cancelo text, motivo_cancelacion text, cambio_pendiente jsonb, telefono text, correo text, dias integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select b.id, b.folio, b.status, e.id, e.name, e.date, e.guest_count, e.time_zone, p.id, p.name,
    p.slug, s.id, s.name,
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

drop function public.reservas_proveedor();
CREATE OR REPLACE FUNCTION public.reservas_proveedor()
 RETURNS TABLE(id uuid, folio text, status booking_status, servicio_id uuid, servicio text, tipo_evento text, cliente text, dia date, turno text, inicio timestamp with time zone, fin timestamp with time zone, invitados integer, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamp with time zone, saldo_vence timestamp with time zone, sin_multa_hasta timestamp with time zone, creada timestamp with time zone, cancelo text, cambio_pendiente boolean, por_calificar boolean, dias integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select b.id, b.folio, b.status, s.id, s.name, coalesce(e.type, e.name), private.nombre_corto(b.user_id),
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

-- ============================================================ Permisos
revoke execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int),
  public.mis_reservas(), public.reservas_proveedor(), public.fijar_varios_dias(uuid, int, int, int)
  from public, anon;
grant execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int),
  public.mis_reservas(), public.reservas_proveedor(), public.fijar_varios_dias(uuid, int, int, int)
  to authenticated;
revoke execute on function public.opciones_renta(uuid, date, uuid, int) from public;
grant execute on function public.opciones_renta(uuid, date, uuid, int) to anon, authenticated;
revoke execute on function private.texto_dias(date, int), private.rango_renta(uuid, date, int),
  private.fechas_abiertas(uuid, date, int), private.descuento_dias(uuid, int),
  private.total_renta(uuid, date, int, uuid, int, int), private.renta_cerrada(uuid, date, int, uuid),
  private.renta_libre(uuid, date, int, uuid, uuid),
  private.ocupar_horario(uuid, uuid, date, uuid, tstzrange, int) from public, anon, authenticated;
