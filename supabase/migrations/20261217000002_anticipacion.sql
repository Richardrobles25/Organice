-- Bloque B2 · RF-064 · Hasta cuándo recibe reservas cada negocio.
--
-- El proveedor elige con cuántos meses de anticipación se le puede apartar (12 si no elige). El
-- límite avanza solo cada día. Además puede abrir fechas sueltas más lejanas. Una fecha sin abrir no
-- sale en la búsqueda ni se puede apartar; las reservas que ya existen no cambian.

alter table public.providers
  add column booking_window_months int not null default 12
    check (booking_window_months in (3, 6, 12, 18, 24));
comment on column public.providers.booking_window_months is
  'Meses de anticipación con que recibe reservas. Se cambia con set_booking_window.';

create table public.provider_open_dates (
  provider_id uuid not null references public.providers on delete cascade,
  day date not null,
  created_at timestamptz not null default now(),
  primary key (provider_id, day)
);
comment on table public.provider_open_dates is
  'Fechas sueltas que el proveedor abrió más allá de su límite. Solo se usa con funciones.';
alter table public.provider_open_dates enable row level security;
revoke all on public.provider_open_dates from anon, authenticated;

-- ============================================================ Regla
-- Último día que abre solo, contando desde hoy en la zona del negocio.
create function private.abre_hasta(p_provider uuid) returns date
language sql stable security definer set search_path = '' as $$
  select ((now() at time zone p.time_zone)::date + make_interval(months => p.booking_window_months))::date
  from public.providers p where p.id = p_provider
$$;
create function private.fecha_abierta(p_provider uuid, p_day date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_day <= private.abre_hasta(p_provider)
      or exists (select 1 from public.provider_open_dates o where o.provider_id = p_provider and o.day = p_day)
$$;

-- ============================================================ Lo que usa el proveedor
create function public.booking_window(p_provider uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hasta date := private.abre_hasta(p.id);
begin
  return jsonb_build_object('meses', p.booking_window_months, 'hasta', hasta,
    'abiertas', (select coalesce(jsonb_agg(o.day order by o.day), '[]')
                 from public.provider_open_dates o where o.provider_id = p.id and o.day > hasta));
end;
$$;

create function public.set_booking_window(p_provider uuid, p_months int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
begin
  if p_months is null or p_months not in (3, 6, 12, 18, 24) then
    perform private.error_reserva('ORINV', 'Elige 3, 6, 12, 18 o 24 meses');
  end if;
  update public.providers set booking_window_months = p_months where id = p.id;
  return public.booking_window(p.id);
end;
$$;

-- Abre (o vuelve a cerrar) fechas que están más allá del límite.
create function public.open_dates(p_provider uuid, p_dates date[], p_open boolean default true) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.providers := private.negocio_para_bloquear(p_provider, null, null);
  hoy date := (now() at time zone p.time_zone)::date;
begin
  if p_dates is null or cardinality(p_dates) = 0 or array_position(p_dates, null) is not null then
    perform private.error_reserva('ORINV', 'Elige al menos una fecha');
  end if;
  if p_open is not false then
    if cardinality(p_dates) > 366 then
      perform private.error_reserva('ORINV', 'Puedes abrir hasta un año a la vez');
    end if;
    if exists (select 1 from unnest(p_dates) d where d < hoy or d > (hoy + interval '5 years')::date) then
      perform private.error_reserva('ORINV', 'Puedes abrir fechas de hoy a 5 años');
    end if;
    insert into public.provider_open_dates (provider_id, day)
    select distinct p.id, d from unnest(p_dates) d where d > private.abre_hasta(p.id)
    on conflict do nothing;
  else
    delete from public.provider_open_dates where provider_id = p.id and day = any (p_dates);
  end if;
  return public.booking_window(p.id);
end;
$$;

revoke execute on function private.abre_hasta(uuid) from public, anon, authenticated;
revoke execute on function private.fecha_abierta(uuid, date) from public, anon, authenticated;
revoke execute on function public.booking_window(uuid) from public, anon;
revoke execute on function public.set_booking_window(uuid, int) from public, anon;
revoke execute on function public.open_dates(uuid, date[], boolean) from public, anon;
grant execute on function public.booking_window(uuid) to authenticated;
grant execute on function public.set_booking_window(uuid, int) to authenticated;
grant execute on function public.open_dates(uuid, date[], boolean) to authenticated;

-- ============================================================ Búsqueda: solo fechas abiertas
create or replace function private.free_offers(p_date date, p_guests integer, p_category text)
 RETURNS TABLE(provider_id uuid, service_id uuid, capacity_max integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct p.id, s.id, s.capacity_max
  from public.providers p
  join public.services s on s.provider_id = p.id and s.active
  join public.categories c on c.id = s.category_id and c.slug = p_category
  join public.service_resources sr on sr.service_id = s.id
  join public.resources r on r.id = sr.resource_id and r.active and r.provider_id = p.id
  join public.shifts sh on sh.provider_id = p.id
  cross join lateral (
    select tstzrange(
      (p_date + sh.start_time) at time zone p.time_zone,
      -- Si el turno termina a una hora menor o igual a la de inicio, cruza la medianoche.
      (p_date + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone p.time_zone
    ) as during
  ) t
  where p.status = 'aprobado'
    and (p_guests is null or s.capacity_max is null or s.capacity_max >= p_guests)
    and lower(t.during) > now()
    and private.fecha_abierta(p.id, p_date)
    and not exists (
      select 1 from public.resource_slots rs
      where rs.resource_id = r.id
        and rs.during && t.during
        and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())
    )
    and not exists (
      select 1 from public.availability a
      where a.resource_id = r.id
        and (a.weekday is null or a.weekday = extract(dow from p_date))
        and (a.shift_id is null or a.shift_id = sh.id)
        and (a.from_date is null or p_date >= a.from_date)
        and (a.to_date is null or p_date <= a.to_date)
    )
$function$;

-- ============================================================ Ficha: estado nuevo 'sin_abrir'
create or replace function public.service_calendar(p_service uuid, p_from date, p_to date)
 RETURNS TABLE(day date, shift_id uuid, shift_name text, start_time time without time zone, end_time time without time zone, state text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with negocio as (
    select p.id, p.time_zone
    from public.services s
    join public.providers p on p.id = s.provider_id
    where s.id = p_service and s.active and p.status = 'aprobado'
  ),
  turnos as (
    select d.day::date as day, private.fecha_abierta(n.id, d.day::date) as abierta, sh.id as shift_id, sh.name, sh.start_time, sh.end_time,
      tstzrange(
        (d.day::date + sh.start_time) at time zone n.time_zone,
        (d.day::date + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone n.time_zone
      ) as during
    from negocio n
    join public.shifts sh on sh.provider_id = n.id
    -- Como máximo dos meses por consulta.
    cross join generate_series(p_from, least(p_to, p_from + 61), interval '1 day') as d(day)
  )
  select t.day, t.shift_id, t.name, t.start_time, t.end_time,
    case
      when lower(t.during) <= now() then 'pasado'
      when not t.abierta then 'sin_abrir'
      when bool_or(not o.ocupado and not o.cerrado) then 'libre'
      when bool_or(o.ocupado) then 'ocupado'
      else 'cerrado'
    end
  from turnos t
  left join lateral (
    select
      exists (
        select 1 from public.resource_slots rs
        where rs.resource_id = r.id and rs.during && t.during
          and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())
      ) as ocupado,
      exists (
        select 1 from public.availability a
        where a.resource_id = r.id
          and (a.weekday is null or a.weekday = extract(dow from t.day))
          and (a.shift_id is null or a.shift_id = t.shift_id)
          and (a.from_date is null or t.day >= a.from_date)
          and (a.to_date is null or t.day <= a.to_date)
      ) as cerrado
    from public.service_resources sr
    join public.resources r on r.id = sr.resource_id and r.active
    where sr.service_id = p_service
  ) o on true
  group by t.day, t.abierta, t.shift_id, t.name, t.start_time, t.end_time, t.during
  order by t.day, t.start_time
$function$;

-- ============================================================ check_availability: sin abrir = no disponible
create or replace function public.check_availability(p_provider uuid, p_date date, p_shift uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  servicios jsonb;
  libres int;
  total int;
  cerrados int;
begin
  if not exists (select 1 from public.providers where id = p_provider and status = 'aprobado') then
    perform private.error_reserva('ORNFD', 'Proveedor no encontrado');
  end if;
  with filas as (
    select s.id as servicio, c.shift_id, c.shift_name, c.state
    from public.services s
    cross join lateral public.service_calendar(s.id, p_date, p_date) c
    where s.provider_id = p_provider and s.active
      and (p_shift is null or c.shift_id = p_shift))
  select
    coalesce(jsonb_agg(jsonb_build_object('serviceId', servicio, 'shifts', turnos)), '[]'),
    coalesce(sum(n_libres), 0), coalesce(sum(n), 0), coalesce(sum(n_cerrados), 0)
  into servicios, libres, total, cerrados
  from (
    select servicio,
      jsonb_agg(jsonb_build_object('shiftId', shift_id, 'name', shift_name,
                                   'available', state = 'libre') order by shift_name) as turnos,
      count(*) filter (where state = 'libre') as n_libres,
      count(*) as n,
      count(*) filter (where state in ('cerrado', 'pasado', 'sin_abrir')) as n_cerrados
    from filas group by servicio) x;
  return jsonb_build_object('date', p_date, 'services', servicios, 'status',
    case when total = 0 or cerrados = total then 'unavailable'
         when libres = total then 'available'
         when libres > 0 then 'partial'
         else 'busy' end);
end;
$function$;

-- ============================================================ create_booking: igual que 20261209000005, más el límite
create or replace function public.create_booking(p_service uuid, p_dates date[], p_shift uuid, p_guests integer, p_notes text DEFAULT NULL::text, p_event uuid DEFAULT NULL::uuid, p_event_time_zone text DEFAULT NULL::text, p_payment_method text DEFAULT NULL::text, p_event_name text DEFAULT NULL::text)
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
    horario := private.rango_turno(p_shift, dia);
    if lower(horario) <= now() then
      perform private.error_reserva('ORINV', 'No se puede apartar una fecha que ya pasó');
    end if;
    if not private.fecha_abierta(p.id, dia) then
      perform private.error_reserva('ORINV', 'Este proveedor todavía no abre el ' || to_char(dia, 'DD/MM/YYYY'));
    end if;
    monto := private.precio_reserva(s.id, dia, p_shift, p_guests);
    if monto is null then
      perform private.error_reserva('ORINV', 'Este servicio no tiene precio para el ' || to_char(dia, 'DD/MM/YYYY'));
    end if;
    monto := round(monto, 2);
    anticipo := least(monto, greatest(500, round(monto * pct / 100.0, 2)));

    -- La reserva necesita un recurso: se aparta con uno provisional y se ajusta al ocupar el horario.
    insert into public.bookings (event_id, user_id, provider_id, service_id, resource_id, during,
      shift_id, guest_count, notes, status, total, deposit_amount, user_fee, commission_rate,
      commission_amount, confirmed_at, deposit_due_at, provider_free_cancel_until, policy_snapshot)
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
      jsonb_build_object('anticipo_pct', pct, 'exige_anticipo', exige, 'forma_de_pago', p_payment_method,
                         'reembolso_completo_dias', 7))
    returning id into nueva;
    if nueva is null or (select resource_id from public.bookings where id = nueva) is null then
      perform private.error_reserva('ORNAL', 'Este servicio todavía no tiene agenda');
    end if;

    recurso := private.ocupar_horario(nueva, s.id, dia, p_shift, horario);
    if recurso is null then
      -- Todo o nada: si un día está ocupado no se aparta ninguno (se deshace toda la operación).
      perform private.error_reserva('ORTKN', 'El ' || to_char(dia, 'DD/MM/YYYY') || ' ya está ocupado en ese turno');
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

-- ============================================================ reschedule_booking: igual que 20261210000002, más el límite
-- Contestar un cambio ya pedido no lo revisa: el proveedor decide.
create or replace function public.reschedule_booking(p_booking uuid, p_date date, p_shift uuid, p_reason text DEFAULT NULL::text)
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
  horario := private.rango_turno(p_shift, p_date);
  if lower(horario) <= now() then
    perform private.error_reserva('ORINV', 'Elige una fecha que no haya pasado');
  end if;
  if horario = b.during then
    perform private.error_reserva('ORINV', 'Esa es la fecha que ya tienes');
  end if;
  if not private.fecha_abierta(b.provider_id, p_date) then
    perform private.error_reserva('ORINV', 'Este proveedor todavía no abre el ' || to_char(p_date, 'DD/MM/YYYY'));
  end if;
  select exists (
    select 1 from public.service_calendar(b.service_id, p_date, p_date) c
    where c.shift_id = p_shift and c.state = 'libre') into libre;
  if not libre then
    perform private.error_reserva('ORTKN', 'Esa fecha ya está ocupada en ese turno');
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
