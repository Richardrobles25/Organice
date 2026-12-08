-- Bloque A2 · Motor de reservas (RF-068, RF-031 sin cobro, RF-032, RF-037, RF-038, RF-046, RF-047).
-- Funciones reales de los contratos (docs/contratos.md) que reemplazan a la versión simulada:
-- check_availability, create_booking, confirm_booking, cancel_booking, reschedule_booking y
-- answer_reschedule. La doble reserva es imposible porque cada reserva ocupa su horario en
-- `resource_slots`, que tiene una restricción de exclusión por recurso y horario: si dos personas
-- apartan lo mismo a la vez, la segunda choca con la primera y se le avisa.
--
-- Errores: códigos propios que la app traduce a `ContractErrorCode`.
--   ORTKN date_taken · ORNFD not_found · ORFBD forbidden · ORINV invalid · ORNAL not_allowed

-- ============================================================ Columnas nuevas
create sequence public.booking_folio start 1001;

alter table public.bookings
  add column folio text unique,
  add column shift_id uuid references public.shifts,
  add column deposit_paid_at timestamptz;
comment on column public.bookings.folio is 'Folio para la persona y el proveedor, como R-1001.';
comment on column public.bookings.shift_id is 'Turno apartado (día, tarde, noche…), en la hora del negocio.';
comment on column public.bookings.deposit_paid_at is
  'Cuándo se recibió el anticipo: desde ahí corren los 7 días de reembolso completo.';

update public.bookings set folio = 'R-' || nextval('public.booking_folio') where folio is null;
alter table public.bookings alter column folio set default 'R-' || nextval('public.booking_folio');
alter table public.bookings alter column folio set not null;
alter sequence public.booking_folio owned by public.bookings.folio;

grant select (folio, shift_id, deposit_paid_at) on public.bookings to authenticated;

-- ============================================================ Ayudantes
-- Horario de un turno en un día, en la hora del negocio (los turnos pueden pasar de medianoche).
create function private.rango_turno(p_turno uuid, p_dia date) returns tstzrange
language sql stable security definer set search_path = '' as $$
  select tstzrange(
    (p_dia + sh.start_time) at time zone p.time_zone,
    (p_dia + (sh.end_time <= sh.start_time)::int + sh.end_time) at time zone p.time_zone)
  from public.shifts sh join public.providers p on p.id = sh.provider_id
  where sh.id = p_turno
$$;

-- ¿El recurso está cerrado ese día y turno? (misma regla que service_calendar)
create function private.recurso_cerrado(p_recurso uuid, p_dia date, p_turno uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.availability a
    where a.resource_id = p_recurso
      and (a.weekday is null or a.weekday = extract(dow from p_dia))
      and (a.shift_id is null or a.shift_id = p_turno)
      and (a.from_date is null or p_dia >= a.from_date)
      and (a.to_date is null or p_dia <= a.to_date))
$$;

create function private.error_reserva(p_codigo text, p_mensaje text) returns void
language plpgsql stable set search_path = '' as $$
begin
  raise exception '%', p_mensaje using errcode = p_codigo;
end;
$$;

-- Las reservas sin anticipo pagado a tiempo pasan a "expirada" y liberan su horario. Se llama
-- antes de apartar o reprogramar y cada 5 minutos (pg_cron, abajo).
create function private.expirar_reservas() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  with vencidas as (
    update public.bookings b set status = 'expirada'
    where b.status in ('esperando_pago', 'confirmada')
      and b.deposit_paid_at is null and b.deposit_due_at < now()
    returning b.id)
  delete from public.resource_slots rs using vencidas v where rs.booking_id = v.id;
  get diagnostics n = row_count;
  -- Pagadas cuyo evento ya pasó.
  update public.bookings set status = 'completada'
  where status = 'pagada' and upper(during) < now();
  return n;
end;
$$;

-- Precio total de un servicio en una fecha y turno para tantos invitados.
create function private.precio_reserva(p_servicio uuid, p_dia date, p_turno uuid, p_invitados int)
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
    select extract(epoch from (upper(r) - lower(r))) / 3600 into horas
    from private.rango_turno(p_turno, p_dia) r;
    return t.monto * horas;
  end if;
  return t.monto;
end;
$$;

-- Aparta el horario en algún recurso libre del servicio. Si dos personas apartan a la vez, la
-- restricción de exclusión hace que la segunda falle en ese recurso y se prueba el siguiente.
-- Devuelve el recurso o null si ninguno quedó libre.
create function private.ocupar_horario(p_reserva uuid, p_servicio uuid, p_dia date, p_turno uuid,
                                       p_horario tstzrange)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select res.id from public.service_resources sr
    join public.resources res on res.id = sr.resource_id and res.active
    where sr.service_id = p_servicio
    order by res.created_at
  loop
    continue when private.recurso_cerrado(r.id, p_dia, p_turno);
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
$$;

create function private.json_reserva(b public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'eventId', b.event_id, 'providerId', b.provider_id,
    'serviceId', b.service_id,
    'date', (lower(b.during) at time zone p.time_zone)::date,
    'shiftId', b.shift_id, 'timeZone', e.time_zone, 'guestCount', b.guest_count,
    'status', b.status, 'total', b.total, 'depositAmount', b.deposit_amount,
    'depositDueAt', b.deposit_due_at, 'providerFreeCancelUntil', b.provider_free_cancel_until)
  from public.providers p, public.events e
  where p.id = b.provider_id and e.id = b.event_id
$$;

create function private.avisar(p_persona uuid, p_tipo text, p_datos jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, category, type, data)
  values (p_persona, 'reservas', p_tipo, p_datos)
$$;

-- ============================================================ check_availability
create function public.check_availability(p_provider uuid, p_date date, p_shift uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
      count(*) filter (where state in ('cerrado', 'pasado')) as n_cerrados
    from filas group by servicio) x;
  return jsonb_build_object('date', p_date, 'services', servicios, 'status',
    case when total = 0 or cerrados = total then 'unavailable'
         when libres = total then 'available'
         when libres > 0 then 'partial'
         else 'busy' end);
end;
$$;

-- ============================================================ create_booking
create function public.create_booking(
  p_service uuid, p_dates date[], p_shift uuid, p_guests int, p_notes text default null,
  p_event uuid default null, p_event_time_zone text default null,
  p_payment_method text default null, p_event_name text default null)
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
    suma_anticipo := suma_anticipo + anticipo;
  end loop;

  perform private.avisar(p.owner_id, 'reserva_nueva',
    jsonb_build_object('reservas', cardinality(p_dates), 'evento', ev.id, 'servicio', s.name));
  return jsonb_build_object('eventId', ev.id, 'timeZone', ev.time_zone, 'bookings', reservas,
                            'total', suma, 'depositTotal', suma_anticipo);
end;
$$;

-- ============================================================ confirm_booking (solo el servidor)
-- La llama la función de la pasarela (bloque A3) cuando llega el anticipo.
create function public.confirm_booking(p_bookings uuid[], p_payment_ref text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  salida jsonb := '[]'::jsonb;
  b public.bookings;
begin
  if nullif(btrim(coalesce(p_payment_ref, '')), '') is null then
    perform private.error_reserva('ORINV', 'Falta la referencia del pago');
  end if;
  if exists (select 1 from public.bookings where id = any (p_bookings)
             and status not in ('esperando_pago', 'confirmada')) then
    perform private.error_reserva('ORNAL', 'La reserva no está esperando anticipo');
  end if;
  for b in
    update public.bookings
    set status = 'anticipo_pagado', deposit_paid_at = now(), deposit_due_at = null,
        confirmed_at = coalesce(confirmed_at, now()),
        provider_free_cancel_until = coalesce(provider_free_cancel_until, now() + interval '24 hours')
    where id = any (p_bookings)
    returning *
  loop
    salida := salida || private.json_reserva(b);
    perform private.avisar(b.user_id, 'pago_recibido', jsonb_build_object('reserva', b.id, 'folio', b.folio));
  end loop;
  if jsonb_array_length(salida) <> cardinality(p_bookings) then
    perform private.error_reserva('ORNFD', 'Reserva no encontrada');
  end if;
  return salida;
end;
$$;

-- ============================================================ cancel_booking
create function public.cancel_booking(p_booking uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  b public.bookings;
  dueno uuid;
  quien text;
  pagado numeric;
  reembolso numeric;
  multa boolean := false;
  motivo text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into b from public.bookings where id = p_booking for update;
  if b.id is null then
    perform private.error_reserva('ORNFD', 'Reserva no encontrada');
  end if;
  select owner_id into dueno from public.providers where id = b.provider_id;
  quien := case when b.user_id = yo then 'usuario' when dueno = yo then 'proveedor' end;
  if quien is null then
    perform private.error_reserva('ORFBD', 'No puedes cancelar esta reserva');
  end if;
  if b.status not in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada') then
    perform private.error_reserva('ORNAL', 'La reserva ya no se puede cancelar');
  end if;
  if quien = 'proveedor' and motivo is null then
    perform private.error_reserva('ORINV', 'Escribe el motivo de la cancelación');
  end if;

  pagado := case b.status when 'pagada' then b.total
                          when 'anticipo_pagado' then b.deposit_amount else 0 end;
  -- El cliente recupera todo dentro de los 7 días después de pagar el anticipo; después depende de
  -- la política del proveedor, que sigue por definir (regla X01). Si cancela el proveedor, todo.
  reembolso := case
    when pagado = 0 then 0
    when quien = 'proveedor' then pagado
    when b.deposit_paid_at > now() - interval '7 days' then pagado
    else null end;
  multa := quien = 'proveedor' and b.provider_free_cancel_until is not null
           and now() > b.provider_free_cancel_until;

  update public.bookings
  set status = 'cancelada', cancelled_at = now(), cancelled_by = quien, cancel_reason = motivo
  where id = b.id;
  delete from public.resource_slots where booking_id = b.id;
  update public.booking_changes set status = 'rechazado'
  where booking_id = b.id and status = 'solicitado';

  if multa then
    -- El monto de la multa sigue por definir: se registra en 0 para que Finanzas lo fije (bloque B).
    insert into public.provider_penalties (provider_id, booking_id, amount)
    values (b.provider_id, b.id, 0) on conflict (booking_id) do nothing;
  end if;

  perform private.avisar(case when quien = 'usuario' then dueno else b.user_id end,
    'reserva_cancelada', jsonb_build_object('reserva', b.id, 'folio', b.folio, 'quien', quien));
  return jsonb_build_object('bookingId', b.id, 'cancelledBy', quien, 'refundAmount', reembolso,
                            'penalty', multa);
end;
$$;

-- ============================================================ reschedule_booking
create function public.reschedule_booking(p_booking uuid, p_date date, p_shift uuid,
                                          p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    perform private.error_reserva('ORNAL', 'Ya pediste un cambio de fecha; espera la respuesta');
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
  select exists (
    select 1 from public.service_calendar(b.service_id, p_date, p_date) c
    where c.shift_id = p_shift and c.state = 'libre') into libre;
  if not libre then
    perform private.error_reserva('ORTKN', 'Esa fecha ya está ocupada en ese turno');
  end if;

  insert into public.booking_changes (booking_id, requested_by, before, after)
  values (b.id, auth.uid(),
          jsonb_build_object('date', (lower(b.during) at time zone (select time_zone from public.providers where id = b.provider_id))::date,
                             'shift_id', b.shift_id),
          jsonb_build_object('date', p_date, 'shift_id', p_shift,
                             'motivo', nullif(btrim(coalesce(p_reason, '')), '')))
  returning id into nuevo;
  select owner_id into dueno from public.providers where id = b.provider_id;
  perform private.avisar(dueno, 'reprogramacion_solicitada', jsonb_build_object('reserva', b.id, 'folio', b.folio));
  return jsonb_build_object('id', nuevo, 'bookingId', b.id, 'date', p_date, 'shiftId', p_shift,
                            'status', 'solicitado');
end;
$$;

-- ============================================================ answer_reschedule (proveedor)
create function public.answer_reschedule(p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.booking_changes;
  b public.bookings;
  dia date;
  turno uuid;
  horario tstzrange;
  recurso uuid;
begin
  select * into c from public.booking_changes where id = p_request for update;
  if c.id is null then
    perform private.error_reserva('ORNFD', 'Solicitud no encontrada');
  end if;
  select * into b from public.bookings where id = c.booking_id for update;
  if not private.owns_provider(b.provider_id) then
    perform private.error_reserva('ORFBD', 'Solo el proveedor contesta el cambio');
  end if;
  if c.status <> 'solicitado' then
    perform private.error_reserva('ORNAL', 'La solicitud ya se contestó');
  end if;
  if p_accept then
    if b.status not in ('confirmada', 'anticipo_pagado', 'pagada') then
      perform private.error_reserva('ORNAL', 'La reserva ya no está vigente');
    end if;
    dia := (c.after ->> 'date')::date;
    turno := (c.after ->> 'shift_id')::uuid;
    horario := private.rango_turno(turno, dia);
    -- Se suelta el horario actual y se ocupa el nuevo; si ya no está libre, no cambia nada.
    delete from public.resource_slots where booking_id = b.id;
    recurso := private.ocupar_horario(b.id, b.service_id, dia, turno, horario);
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

-- ============================================================ Lecturas para la app
-- Mis reservas y su detalle. El contacto del proveedor solo con el anticipo pagado (anti-fuga).
create function public.mis_reservas()
returns table (
  id uuid, folio text, status public.booking_status, evento_id uuid, evento text,
  evento_fecha date, evento_invitados int, zona text, proveedor_id uuid, proveedor text,
  proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamptz,
  fin timestamptz, invitados int, notas text, total numeric, anticipo numeric, pagado numeric,
  anticipo_vence timestamptz, anticipo_pagado_el timestamptz, proveedor_cancela_hasta timestamptz,
  exige_anticipo boolean, creada timestamptz, cancelada_el timestamptz, cancelo text,
  motivo_cancelacion text, cambio_pendiente jsonb, telefono text, correo text)
language sql stable security definer set search_path = '' as $$
  select b.id, b.folio, b.status, e.id, e.name, e.date, e.guest_count, e.time_zone, p.id, p.name,
    p.slug, s.id, s.name,
    (select m.url from public.media m where m.provider_id = p.id and (m.service_id = s.id or m.service_id is null)
     order by m.is_main desc, (m.service_id = s.id) desc nulls last, m.position limit 1),
    (lower(b.during) at time zone p.time_zone)::date, sh.name, lower(b.during), upper(b.during),
    b.guest_count, b.notes, b.total, b.deposit_amount,
    case b.status when 'pagada' then b.total when 'completada' then b.total
                  when 'anticipo_pagado' then b.deposit_amount else 0 end,
    b.deposit_due_at, b.deposit_paid_at, b.provider_free_cancel_until,
    coalesce((b.policy_snapshot ->> 'exige_anticipo')::boolean, true),
    b.created_at, b.cancelled_at, b.cancelled_by, b.cancel_reason,
    (select jsonb_build_object('id', c.id, 'fecha', c.after ->> 'date', 'turno',
            (select name from public.shifts where id = (c.after ->> 'shift_id')::uuid))
     from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then o.phone end,
    case when b.status in ('anticipo_pagado', 'pagada', 'completada') then u.email::text end
  from public.bookings b
  join public.events e on e.id = b.event_id
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles o on o.id = p.owner_id
  left join auth.users u on u.id = p.owner_id
  where b.user_id = auth.uid()
  order by lower(b.during)
$$;

-- Mis eventos con su avance: reservas, lo reservado contra el presupuesto y el checklist.
create function public.mis_eventos()
returns table (id uuid, nombre text, tipo text, fecha date, invitados int, presupuesto numeric,
  estado text, zona text, reservas int, reservado numeric, por_pagar numeric, tareas int,
  tareas_listas int, categorias text[])
language sql stable security definer set search_path = '' as $$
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
    array(select distinct c.name from public.bookings b join public.services s on s.id = b.service_id
          join public.categories c on c.id = s.category_id
          where b.event_id = e.id and b.status not in ('cancelada', 'expirada') order by c.name)
  from public.events e
  where e.user_id = auth.uid()
  order by e.date nulls last
$$;

-- ============================================================ Permisos
revoke execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text),
  public.cancel_booking(uuid, text), public.reschedule_booking(uuid, date, uuid, text),
  public.answer_reschedule(uuid, boolean), public.mis_reservas(), public.mis_eventos()
  from public, anon;
grant execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text),
  public.cancel_booking(uuid, text), public.reschedule_booking(uuid, date, uuid, text),
  public.answer_reschedule(uuid, boolean), public.mis_reservas(), public.mis_eventos()
  to authenticated;
revoke execute on function public.check_availability(uuid, date, uuid) from public;
grant execute on function public.check_availability(uuid, date, uuid) to anon, authenticated;
-- confirm_booking solo con la llave del servidor (la función de la pasarela, bloque A3).
revoke execute on function public.confirm_booking(uuid[], text) from public, anon, authenticated;
grant execute on function public.confirm_booking(uuid[], text) to service_role;
revoke execute on function private.rango_turno(uuid, date), private.recurso_cerrado(uuid, date, uuid),
  private.expirar_reservas(), private.precio_reserva(uuid, date, uuid, int),
  private.ocupar_horario(uuid, uuid, date, uuid, tstzrange), private.json_reserva(public.bookings),
  private.avisar(uuid, text, jsonb) from public, anon, authenticated;

-- ============================================================ Expiración automática
-- Cada 5 minutos se vencen las reservas sin anticipo pagado a tiempo. Si pg_cron no está
-- disponible (algunas copias locales), se vencen igual al apartar o reprogramar.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('expirar-reservas', '*/5 * * * *', 'select private.expirar_reservas()');
  end if;
end;
$$;
