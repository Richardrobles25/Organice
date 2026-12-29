-- Bloque B2 · RF-067 · Por horas: el cliente elige a qué hora empieza su evento.
--
-- Decisión del 15/12/2026 y del 23/12/2026: en un servicio que cobra por hora el proveedor fija
-- cuántas horas renta (`duration_min`), desde y hasta qué hora puede empezar un evento, cuánto
-- tiempo deja libre entre un evento y otro (de nada a 12 horas; 1 hora si no elige) y
-- cuántos eventos acepta al día (vacío = sin límite; decisión del 29/12/2026). También elige cada cuánto ofrece una hora de inicio (los minutos
-- que quiera, de 5 a 720; decisión del 29/12/2026). El cliente elige la de inicio y la de fin se calcula sola.
--
-- Mientras el proveedor no fije desde qué hora se empieza, el servicio sigue con sus horarios fijos
-- (como hasta ahora). La reserva por horas no lleva turno (`shift_id` vacío): su `during` es el
-- evento y su fila en `resource_slots` incluye el tiempo libre después, así la restricción de exclusión
-- sigue haciendo imposible la doble reserva. El máximo al día se cuenta con sus espacios bloqueados,
-- para que dos personas no tomen a la vez el último lugar.

-- ============================================================ Ajustes del servicio
alter table public.services
  add column hourly_start_from time,
  add column hourly_start_until time,
  add column hourly_buffer_min int not null default 60,
  add column hourly_max_per_day int,
  add column hourly_step_min int not null default 30,
  add constraint services_por_horas_rango check (
    (hourly_start_from is null) = (hourly_start_until is null)
    and (hourly_start_until is null or hourly_start_until >= hourly_start_from)),
  add constraint services_por_horas_entre check (hourly_buffer_min between 0 and 720),
  add constraint services_por_horas_maximo check (hourly_max_per_day between 1 and 50),
  add constraint services_por_horas_cada check (hourly_step_min between 5 and 720);

-- Los servicios se leen por columna: cualquiera ve cómo se aparta (la ficha y el editor las leen).
grant select (hourly_start_from, hourly_start_until, hourly_buffer_min, hourly_max_per_day, hourly_step_min)
  on public.services to anon, authenticated;

comment on column public.services.hourly_start_from is
  'RF-067 · Por hora: la primera hora a la que puede empezar un evento. Vacía = usa sus horarios fijos.';
comment on column public.services.hourly_start_until is
  'RF-067 · Por hora: la última hora a la que puede empezar un evento (cada `hourly_step_min` desde la primera).';
comment on column public.services.hourly_buffer_min is
  'RF-067 · Por hora: minutos libres después de cada evento para limpiar o desmontar.';
comment on column public.services.hourly_max_per_day is
  'RF-067 · Por hora: cuántos eventos acepta al día. Vacío = sin límite.';
comment on column public.services.hourly_step_min is
  'RF-067 · Por hora: cada cuántos minutos se ofrece una hora de inicio.';

-- ============================================================ Ayudantes
-- ¿Ese día el servicio se aparta por horas? Cobra por hora, tiene horas fijadas y desde qué hora se empieza.
create function private.por_horas(p_servicio uuid, p_dia date) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.hourly_start_from is not null and s.duration_min is not null
       and (select t.unidad from public.precio_de_fecha(s.id, p_dia) t) = 'hora'
    from public.services s where s.id = p_servicio), false)
$$;

-- Las horas a las que puede empezar un evento, cada tanto como diga el proveedor.
create function private.inicios(p_servicio uuid) returns setof time
language sql stable security definer set search_path = '' as $$
  select (s.hourly_start_from + make_interval(mins => s.hourly_step_min * n))::time
  from public.services s
  cross join lateral generate_series(
    0, floor(extract(epoch from s.hourly_start_until - s.hourly_start_from) / 60 / s.hourly_step_min)::int) n
  where s.id = p_servicio and s.hourly_start_from is not null
  order by 1
$$;

-- El evento: de la hora de inicio a la de fin, en la zona del negocio.
create function private.rango_hora(p_servicio uuid, p_dia date, p_inicio time) returns tstzrange
language sql stable security definer set search_path = '' as $$
  select tstzrange((p_dia + p_inicio) at time zone p.time_zone,
                   ((p_dia + p_inicio) at time zone p.time_zone) + make_interval(mins => s.duration_min))
  from public.services s join public.providers p on p.id = s.provider_id
  where s.id = p_servicio
$$;

-- Lo que ocupa en la agenda: el evento más el tiempo libre después.
create function private.rango_ocupa(p_servicio uuid, p_dia date, p_inicio time) returns tstzrange
language sql stable security definer set search_path = '' as $$
  select tstzrange(lower(e), upper(e) + make_interval(mins => s.hourly_buffer_min))
  from public.services s
  cross join lateral private.rango_hora(s.id, p_dia, p_inicio) e
  where s.id = p_servicio
$$;

-- ¿Ese día el servicio ya tiene todos los eventos que acepta? Cuenta los de sus espacios (reservas de
-- cualquier servicio que los use y eventos propios del proveedor) por el día en que empiezan; una
-- renta de varios días cuenta en cada uno. p_reserva se ignora (al cambiar de hora).
create function private.dia_lleno(p_servicio uuid, p_dia date, p_reserva uuid default null) returns boolean
language sql stable security definer set search_path = '' as $$
  select s.hourly_max_per_day is not null and s.hourly_max_per_day <= (
    select count(distinct coalesce(rs.booking_id, rs.own_event_id))
    from public.service_resources sr
    join public.resource_slots rs on rs.resource_id = sr.resource_id
    left join public.bookings b on b.id = rs.booking_id
    where sr.service_id = s.id
      and coalesce(rs.booking_id, rs.own_event_id) is not null
      and rs.booking_id is distinct from p_reserva
      and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())
      and rs.during && tstzrange(p_dia::timestamp at time zone p.time_zone,
                                 (p_dia + 1)::timestamp at time zone p.time_zone)
      and p_dia between (lower(rs.during) at time zone p.time_zone)::date
                    and (lower(rs.during) at time zone p.time_zone)::date + coalesce(b.days, 1) - 1)
  from public.services s join public.providers p on p.id = s.provider_id
  where s.id = p_servicio
$$;

-- ¿El recurso está cerrado a esas horas? Un cierre de día completo cierra todo; uno de un horario
-- solo cierra lo que se encima con ese horario.
create function private.hora_cerrada(p_recurso uuid, p_dia date, p_rango tstzrange) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.availability a
    where a.resource_id = p_recurso
      and (a.weekday is null or a.weekday = extract(dow from p_dia))
      and (a.from_date is null or p_dia >= a.from_date)
      and (a.to_date is null or p_dia <= a.to_date)
      and (a.shift_id is null or private.rango_turno(a.shift_id, p_dia) && p_rango))
$$;

-- ¿Algún espacio del servicio está libre para empezar a esa hora? p_reserva se ignora (al cambiar de hora).
create function private.hora_libre(p_servicio uuid, p_dia date, p_inicio time, p_reserva uuid default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select not private.dia_lleno(p_servicio, p_dia, p_reserva) and exists (
    select 1 from public.service_resources sr
    join public.resources r on r.id = sr.resource_id and r.active
    where sr.service_id = p_servicio
      and not private.hora_cerrada(r.id, p_dia, private.rango_hora(p_servicio, p_dia, p_inicio))
      and not exists (
        select 1 from public.resource_slots rs
        where rs.resource_id = r.id and rs.during && private.rango_ocupa(p_servicio, p_dia, p_inicio)
          and rs.booking_id is distinct from p_reserva
          and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())))
$$;

-- Aparta el evento en el primer espacio libre. La restricción de exclusión decide si dos llegan a la vez.
create function private.ocupar_horas(p_reserva uuid, p_servicio uuid, p_dia date, p_inicio time)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  -- Con un máximo al día se cuenta de uno en uno: quien llega a la vez espera a que termine el otro.
  if exists (select 1 from public.services where id = p_servicio and hourly_max_per_day is not null) then
    perform 1 from public.resources res
    where res.id in (select resource_id from public.service_resources where service_id = p_servicio)
    order by res.id for no key update;
    if private.dia_lleno(p_servicio, p_dia, p_reserva) then
      return null;
    end if;
  end if;
  for r in
    select res.id from public.service_resources sr
    join public.resources res on res.id = sr.resource_id and res.active
    where sr.service_id = p_servicio
    order by res.created_at
  loop
    continue when private.hora_cerrada(r.id, p_dia, private.rango_hora(p_servicio, p_dia, p_inicio));
    begin
      insert into public.resource_slots (resource_id, during, kind, booking_id)
      values (r.id, private.rango_ocupa(p_servicio, p_dia, p_inicio), 'reserva', p_reserva);
      return r.id;
    exception when exclusion_violation then
      -- Ocupado (quizá por alguien que apartó en este mismo instante): siguiente espacio.
    end;
  end loop;
  return null;
end;
$$;

-- Revisa que la hora sea una de las que ofrece el servicio; si no, error con el rango.
create function private.validar_inicio(p_servicio uuid, p_dia date, p_inicio time) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.services;
begin
  select * into s from public.services where id = p_servicio;
  if not private.por_horas(p_servicio, p_dia) then
    perform private.error_reserva('ORINV', 'Este servicio no se aparta por horas el ' || to_char(p_dia, 'DD/MM/YYYY'));
  end if;
  if p_inicio is null or not exists (select 1 from private.inicios(p_servicio) i where i = p_inicio) then
    perform private.error_reserva('ORINV', 'Elige una hora de inicio entre las ' || to_char(s.hourly_start_from, 'HH24:MI')
      || ' y las ' || to_char(s.hourly_start_until, 'HH24:MI') || ', cada '
      || case when s.hourly_step_min = 60 then 'hora' else s.hourly_step_min || ' minutos' end);
  end if;
end;
$$;

-- ============================================================ Lo que ve el cliente
-- Las horas a las que puede empezar ese día y si están libres. null si el servicio no es por horas.
create function public.horas_inicio(p_service uuid, p_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when private.por_horas(s.id, p_day) then jsonb_build_object(
    'horas', round(s.duration_min / 60.0, 2),
    'desde', to_char(s.hourly_start_from, 'HH24:MI'),
    'hasta', to_char(s.hourly_start_until, 'HH24:MI'),
    'entre', s.hourly_buffer_min,
    'maximoAlDia', s.hourly_max_per_day,
    'inicios', coalesce((
      select jsonb_agg(jsonb_build_object(
        'hora', to_char(i, 'HH24:MI'),
        'fin', to_char((upper(private.rango_hora(s.id, p_day, i)) at time zone p.time_zone)::time, 'HH24:MI'),
        'libre', lower(private.rango_hora(s.id, p_day, i)) > now()
                 and private.fecha_abierta(p.id, p_day)
                 and private.hora_libre(s.id, p_day, i)) order by i)
      from private.inicios(s.id) i), '[]'::jsonb)) end
  from public.services s
  join public.providers p on p.id = s.provider_id
  where s.id = p_service and s.active and p.status = 'aprobado'
$$;

-- El calendario público: un servicio por horas tiene una sola fila por día ("Por horas", sin turno),
-- libre si queda alguna hora de inicio. Los demás siguen con sus horarios fijos.
create or replace function public.service_calendar(p_service uuid, p_from date, p_to date)
returns table(day date, shift_id uuid, shift_name text, start_time time, end_time time, state text)
language sql stable security definer set search_path = '' as $$
  with negocio as (
    select p.id, p.time_zone
    from public.services s
    join public.providers p on p.id = s.provider_id
    where s.id = p_service and s.active and p.status = 'aprobado'
  ),
  dias as (
    select d.day::date as day, private.fecha_abierta(n.id, d.day::date) as abierta,
           private.por_horas(p_service, d.day::date) as por_horas
    from negocio n
    -- Como máximo dos meses por consulta.
    cross join generate_series(p_from, least(p_to, p_from + 61), interval '1 day') as d(day)
  ),
  turnos as (
    select d.day, d.abierta, sh.id as shift_id, sh.name, sh.start_time, sh.end_time,
      tstzrange(
        (d.day + sh.start_time) at time zone n.time_zone,
        (d.day + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone n.time_zone
      ) as during
    from dias d
    cross join negocio n
    join public.shifts sh on sh.provider_id = n.id
    where not d.por_horas
  ),
  fijos as (
    select t.day, t.shift_id, t.name, t.start_time, t.end_time,
      case
        when lower(t.during) <= now() then 'pasado'
        when not t.abierta then 'sin_abrir'
        when bool_or(not o.ocupado and not o.cerrado) then 'libre'
        when bool_or(o.ocupado) then 'ocupado'
        else 'cerrado'
      end as state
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
  ),
  horas as (
    select d.day, null::uuid as shift_id, 'Por horas'::text as name,
      s.hourly_start_from as start_time, s.hourly_start_until as end_time,
      case
        when not exists (select 1 from private.inicios(p_service) i
                         where lower(private.rango_hora(p_service, d.day, i)) > now()) then 'pasado'
        when not d.abierta then 'sin_abrir'
        when exists (select 1 from private.inicios(p_service) i
                     where lower(private.rango_hora(p_service, d.day, i)) > now()
                       and private.hora_libre(p_service, d.day, i)) then 'libre'
        when exists (
          select 1 from public.service_resources sr
          join public.resource_slots rs on rs.resource_id = sr.resource_id
          where sr.service_id = p_service
            and rs.during && tstzrange(d.day::timestamp at time zone n.time_zone,
                                       (d.day + 1)::timestamp at time zone n.time_zone)
            and not (rs.kind = 'apartado_temporal' and rs.expires_at <= now())) then 'ocupado'
        else 'cerrado'
      end as state
    from dias d
    cross join negocio n
    join public.services s on s.id = p_service
    where d.por_horas
  )
  select * from fijos
  union all
  select * from horas
  order by 1, 4
$$;

-- ============================================================ Precio
-- Por hora con turno: las horas del turno. Por horas (sin turno): las horas que fijó el proveedor.
create or replace function private.precio_reserva(p_servicio uuid, p_dia date, p_turno uuid, p_invitados int)
returns numeric language plpgsql stable security definer set search_path = '' as $$
declare
  t record;
  horas numeric;
begin
  select monto, unidad into t from public.precio_de_fecha(p_servicio, p_dia);
  if t.monto is null then
    return null;
  end if;
  if t.unidad = 'persona' then
    return t.monto * p_invitados;
  elsif t.unidad = 'hora' then
    if p_turno is null then
      select duration_min / 60.0 into horas from public.services where id = p_servicio;
    else
      select extract(epoch from (upper(r) - lower(r))) / 3600 into horas
      from private.rango_turno(p_turno, p_dia) r;
    end if;
    return t.monto * horas;
  end if;
  return t.monto;
end;
$$;

-- ============================================================ Ajustes del proveedor
create function public.fijar_por_horas(p_servicio uuid, p_desde time, p_hasta time,
                                        p_entre int default 60, p_maximo int default null,
                                        p_cada int default 30)
returns void language plpgsql security definer set search_path = '' as $$
declare
  horas int;
begin
  if not exists (select 1 from public.services s join public.providers p on p.id = s.provider_id
                 where s.id = p_servicio and p.owner_id = auth.uid()) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  -- Sin "desde", el servicio vuelve a sus horarios fijos.
  if p_desde is null then
    update public.services set hourly_start_from = null, hourly_start_until = null where id = p_servicio;
    return;
  end if;
  select duration_min into horas from public.services where id = p_servicio;
  if horas is null then
    raise exception 'Primero di cuántas horas rentas' using errcode = '22023';
  end if;
  if p_hasta is null or p_hasta < p_desde then
    raise exception 'La última hora de inicio va después de la primera' using errcode = '22023';
  end if;
  if extract(second from p_desde) <> 0 or extract(second from p_hasta) <> 0 then
    raise exception 'Las horas van en horas y minutos' using errcode = '22023';
  end if;
  if coalesce(p_entre, -1) not between 0 and 720 then
    raise exception 'El tiempo entre eventos es de 0 a 720 minutos' using errcode = '22023';
  end if;
  if p_maximo not between 1 and 50 then
    raise exception 'El máximo de eventos al día va de 1 a 50' using errcode = '22023';
  end if;
  if coalesce(p_cada, -1) not between 5 and 720 then
    raise exception 'Las horas de inicio van cada 5 a 720 minutos' using errcode = '22023';
  end if;
  update public.services set
    hourly_start_from = p_desde,
    hourly_start_until = p_hasta,
    hourly_buffer_min = p_entre,
    hourly_max_per_day = p_maximo,
    hourly_step_min = p_cada
  where id = p_servicio;
end;
$$;

-- ============================================================ Apartar
drop function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb);

create function public.create_booking(p_service uuid, p_dates date[], p_shift uuid, p_guests integer,
  p_notes text default null, p_event uuid default null, p_event_time_zone text default null,
  p_payment_method text default null, p_event_name text default null, p_days integer default 1,
  p_package uuid[] default null, p_addons jsonb default null, p_start time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
  cargos jsonb;
  b public.bookings;
  -- RF-067 · Con hora de inicio la reserva es por horas y no lleva turno.
  turno uuid := case when p_start is null then p_shift end;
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
  if p_start is null and not exists (select 1 from public.shifts where id = p_shift and provider_id = p.id) then
    perform private.error_reserva('ORINV', 'Turno desconocido');
  end if;
  if p_days is null or p_days < 1 or p_days > s.multi_day_max then
    perform private.error_reserva('ORINV', case when s.multi_day_max = 1 then 'Este servicio se renta un solo día'
      else 'Este servicio se renta hasta ' || s.multi_day_max || ' días seguidos' end);
  end if;
  if p_start is not null and p_days > 1 then
    perform private.error_reserva('ORINV', 'Por horas se aparta un solo día');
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
  if extras <> '[]'::jsonb and p_start is not null then
    perform private.error_reserva('ORINV', 'Un paquete se aparta en un horario fijo, no por horas');
  end if;
  cargos := private.armar_extras(s.id, p_addons);
  if cargos <> '[]'::jsonb and cardinality(p_dates) > 1 then
    perform private.error_reserva('ORINV', 'Los cargos extra se agregan a una sola fecha');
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
    if p_start is null then
      horario := private.rango_renta(turno, dia, p_days);
    else
      perform private.validar_inicio(s.id, dia, p_start);
      horario := private.rango_hora(s.id, dia, p_start);
    end if;
    if lower(horario) <= now() then
      perform private.error_reserva('ORINV', 'No se puede apartar una fecha que ya pasó');
    end if;
    if not private.fechas_abiertas(p.id, dia, p_days) then
      perform private.error_reserva('ORINV', 'Este proveedor todavía no abre ' || private.texto_dias(dia, p_days));
    end if;
    monto := private.total_paquete(s.id, dia, p_days, turno, p_guests, descuento, extras);
    if monto is null then
      perform private.error_reserva('ORINV', 'Este servicio no tiene precio para ' || private.texto_dias(dia, p_days));
    end if;
    -- Los cargos extra van completos: no entran en el descuento por paquete ni por días.
    monto := round(monto + (select coalesce(sum(x.precio * x.cantidad), 0)
                            from jsonb_to_recordset(cargos) as x(precio numeric, cantidad int)), 2);
    anticipo := least(monto, greatest(500, round(monto * pct / 100.0, 2)));

    -- La reserva necesita un recurso: se aparta con uno provisional y se ajusta al ocupar el horario.
    insert into public.bookings (event_id, user_id, provider_id, service_id, resource_id, during,
      shift_id, guest_count, notes, status, total, deposit_amount, user_fee, commission_rate,
      commission_amount, confirmed_at, deposit_due_at, provider_free_cancel_until, days, policy_snapshot)
    values (ev.id, yo, p.id, s.id,
      (select sr.resource_id from public.service_resources sr where sr.service_id = s.id limit 1),
      horario, turno, p_guests, nullif(btrim(coalesce(p_notes, '')), ''),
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
        || case when descuento > 0 then jsonb_build_object('descuento_dias_pct', descuento) else '{}'::jsonb end
        || case when p_start is not null then jsonb_build_object('por_horas', true) else '{}'::jsonb end)
    returning id into nueva;
    if nueva is null or (select resource_id from public.bookings where id = nueva) is null then
      perform private.error_reserva('ORNAL', 'Este servicio todavía no tiene agenda');
    end if;

    insert into public.booking_package_items (booking_id, service_id, discount_pct, days_discount_pct)
    select nueva, x.servicio, x.pct, x.dias_pct
    from jsonb_to_recordset(extras) as x(servicio uuid, pct int, dias_pct int);

    insert into public.booking_addons (booking_id, addon_id, name, quantity, price)
    select nueva, x.id, x.nombre, x.cantidad, x.precio
    from jsonb_to_recordset(cargos) as x(id uuid, nombre text, precio numeric, cantidad int);

    if p_start is null then
      recurso := private.ocupar_paquete(nueva, s.id, dia, turno, horario, p_days);
    else
      recurso := private.ocupar_horas(nueva, s.id, dia, p_start);
    end if;
    if recurso is null then
      -- Todo o nada: si un día está ocupado no se aparta ninguno (se deshace toda la operación).
      perform private.error_reserva('ORTKN', case
        when p_start is not null then 'El ' || to_char(dia, 'DD/MM/YYYY') || ' a las ' || to_char(p_start, 'HH24:MI') || ' ya está ocupado'
        when p_days = 1 then 'El ' || to_char(dia, 'DD/MM/YYYY') || ' ya está ocupado en ese turno'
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
$$;

-- La reserva trae su hora de inicio y fin (para mostrar "10:00 a 18:00" cuando no hay turno).
create or replace function private.json_reserva(b public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'eventId', b.event_id, 'providerId', b.provider_id,
    'serviceId', b.service_id,
    'date', (lower(b.during) at time zone p.time_zone)::date,
    'days', b.days, 'shiftId', b.shift_id, 'timeZone', e.time_zone, 'guestCount', b.guest_count,
    'start', to_char(lower(b.during) at time zone p.time_zone, 'HH24:MI'),
    'end', to_char(upper(b.during) at time zone p.time_zone, 'HH24:MI'),
    'status', b.status, 'total', b.total, 'depositAmount', b.deposit_amount,
    'depositDueAt', b.deposit_due_at, 'providerFreeCancelUntil', b.provider_free_cancel_until)
  from public.providers p, public.events e
  where p.id = b.provider_id and e.id = b.event_id
$$;

-- ============================================================ Cambiar de fecha u hora
drop function public.reschedule_booking(uuid, date, uuid, text);

create function public.reschedule_booking(p_booking uuid, p_date date, p_shift uuid,
                                          p_reason text default null, p_start time default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  horario tstzrange;
  libre boolean;
  nuevo uuid;
  dueno uuid;
  zona text;
  por_horas boolean;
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
  select time_zone into zona from public.providers where id = b.provider_id;
  -- Una reserva por horas se mueve a otra fecha u hora de inicio; una de turno, a otra fecha o turno.
  por_horas := b.shift_id is null or p_start is not null;
  if por_horas then
    perform private.validar_inicio(b.service_id, p_date, p_start);
    horario := private.rango_hora(b.service_id, p_date, p_start);
  else
    if not exists (select 1 from public.shifts where id = p_shift and provider_id = b.provider_id) then
      perform private.error_reserva('ORINV', 'Turno desconocido');
    end if;
    -- Una renta de varios días se mueve completa: p_date es su nuevo primer día.
    horario := private.rango_renta(p_shift, p_date, b.days);
  end if;
  if lower(horario) <= now() then
    perform private.error_reserva('ORINV', 'Elige una fecha que no haya pasado');
  end if;
  if horario = b.during then
    perform private.error_reserva('ORINV', case when por_horas then 'Esa es la fecha y hora que ya tienes'
      else 'Esa es la fecha que ya tienes' end);
  end if;
  if not private.fechas_abiertas(b.provider_id, p_date, b.days) then
    perform private.error_reserva('ORINV', 'Este proveedor todavía no abre ' || private.texto_dias(p_date, b.days));
  end if;
  if por_horas then
    libre := private.hora_libre(b.service_id, p_date, p_start, b.id);
  else
    select bool_and(private.renta_libre(x, p_date, b.days, p_shift, b.id)) into libre
    from unnest(private.servicios_de(b.id)) x;
  end if;
  if not libre then
    perform private.error_reserva('ORTKN', case when por_horas then 'Esa hora ya está ocupada'
      when b.days = 1 then 'Esa fecha ya está ocupada en ese turno'
      else 'Alguno de esos días ya está ocupado' end);
  end if;

  begin
  insert into public.booking_changes (booking_id, requested_by, before, after)
  values (b.id, auth.uid(),
          jsonb_build_object('date', (lower(b.during) at time zone zona)::date, 'shift_id', b.shift_id)
            || case when por_horas then jsonb_build_object('start', to_char(lower(b.during) at time zone zona, 'HH24:MI'))
                    else '{}'::jsonb end,
          jsonb_build_object('date', p_date, 'shift_id', case when not por_horas then p_shift end,
                             'motivo', nullif(btrim(coalesce(p_reason, '')), ''))
            || case when por_horas then jsonb_build_object('start', to_char(p_start, 'HH24:MI'))
                    else '{}'::jsonb end)
  returning id into nuevo;
  exception when unique_violation then
    perform private.error_reserva('ORNAL', 'Ya hay un cambio esperando respuesta en esta reserva');
  end;
  select owner_id into dueno from public.providers where id = b.provider_id;
  perform private.avisar(dueno, 'reprogramacion_solicitada', jsonb_build_object('reserva', b.id, 'folio', b.folio));
  return jsonb_build_object('id', nuevo, 'bookingId', b.id, 'date', p_date,
                            'shiftId', case when not por_horas then p_shift end,
                            'start', case when por_horas then to_char(p_start, 'HH24:MI') end,
                            'status', 'solicitado');
end;
$$;

create or replace function public.answer_reschedule(p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.booking_changes;
  b public.bookings;
  dia date;
  turno uuid;
  inicio time;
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
    -- Se suelta el horario actual y se ocupa el nuevo; si ya no está libre, no cambia nada.
    delete from public.resource_slots where booking_id = b.id;
    if c.after ? 'start' then
      inicio := (c.after ->> 'start')::time;
      horario := private.rango_hora(b.service_id, dia, inicio);
      recurso := private.ocupar_horas(b.id, b.service_id, dia, inicio);
    else
      turno := (c.after ->> 'shift_id')::uuid;
      horario := private.rango_renta(turno, dia, b.days);
      recurso := private.ocupar_paquete(b.id, b.service_id, dia, turno, horario, b.days);
    end if;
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
$$;

-- ============================================================ Armador
-- Un servicio por horas todavía no se aparta desde el armador (falta elegir la hora ahí): se avisa claro.
create or replace function public.armador_apartar(p_event uuid, p_payment_method text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ev public.events := private.mi_evento(p_event);
  it record;
  res jsonb;
  reservas jsonb := '[]'::jsonb;
  suma numeric := 0;
  suma_anticipo numeric := 0;
begin
  if ev.date is null or ev.guest_count is null then
    perform private.error_reserva('ORINV', 'Al evento le falta la fecha o los invitados');
  end if;
  if not exists (select 1 from public.event_items where event_id = ev.id and booking_id is null) then
    perform private.error_reserva('ORINV', 'Todavía no eliges ningún servicio');
  end if;
  for it in
    select ei.id, ei.service_id, ei.shift_id from public.event_items ei
    where ei.event_id = ev.id and ei.booking_id is null
    order by ei.created_at
  loop
    if it.shift_id is null then
      perform private.error_reserva('ORINV', case when private.por_horas(it.service_id, ev.date)
        then (select name from public.services where id = it.service_id) || ' se aparta por horas: apártalo desde su página'
        else 'A un servicio le falta el turno' end);
    end if;
    -- create_booking anota su propia fila en event_items (ya con la reserva): la elegida se quita.
    delete from public.event_items where id = it.id;
    res := public.create_booking(it.service_id, array[ev.date], it.shift_id, ev.guest_count,
                                 null, ev.id, null, p_payment_method, null);
    reservas := reservas || (res -> 'bookings');
    suma := suma + (res ->> 'total')::numeric;
    suma_anticipo := suma_anticipo + (res ->> 'depositTotal')::numeric;
  end loop;
  return jsonb_build_object('eventId', ev.id, 'bookings', reservas, 'total', suma,
                            'depositTotal', suma_anticipo);
end;
$$;

-- ============================================================ Permisos
revoke execute on function private.por_horas(uuid, date), private.inicios(uuid),
  private.rango_hora(uuid, date, time), private.rango_ocupa(uuid, date, time),
  private.dia_lleno(uuid, date, uuid),
  private.hora_cerrada(uuid, date, tstzrange), private.hora_libre(uuid, date, time, uuid),
  private.ocupar_horas(uuid, uuid, date, time), private.validar_inicio(uuid, date, time)
  from public, anon, authenticated;

revoke execute on function public.horas_inicio(uuid, date) from public;
grant execute on function public.horas_inicio(uuid, date) to anon, authenticated;

revoke execute on function public.fijar_por_horas(uuid, time, time, int, int, int) from public, anon;
grant execute on function public.fijar_por_horas(uuid, time, time, int, int, int) to authenticated;

revoke execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb, time)
  from public, anon;
grant execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb, time)
  to authenticated;

revoke execute on function public.reschedule_booking(uuid, date, uuid, text, time) from public, anon;
grant execute on function public.reschedule_booking(uuid, date, uuid, text, time) to authenticated;
