-- Regla P05, ajuste del 08/12/2026 (Ricardo y Nicolás) · Reservas de último momento.
-- Si al apartar ya pasó el plazo del saldo (el evento es antes de los días que fijó el proveedor),
-- el saldo vence junto con el anticipo: lo que se paga al apartar es el total. Así se cumple la
-- regla del proveedor sin impedir las reservas de último momento. Al recibir ese pago, la reserva
-- queda "pagada". Además, el plazo para pagar el anticipo nunca pasa del inicio del evento.

create or replace function private.plazo_saldo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  dias int;
  plazo timestamptz;
begin
  if tg_op = 'INSERT' then
    dias := coalesce((select balance_due_days from public.services where id = new.service_id), 3);
    new.policy_snapshot := coalesce(new.policy_snapshot, '{}'::jsonb) || jsonb_build_object('saldo_dias', dias);
    if new.deposit_due_at is not null then
      new.deposit_due_at := least(new.deposit_due_at, lower(new.during));
    end if;
    plazo := lower(new.during) - make_interval(days => dias);
    if plazo <= now() then
      new.deposit_amount := new.total;
      new.balance_due_at := coalesce(new.deposit_due_at, now());
      new.policy_snapshot := new.policy_snapshot || jsonb_build_object('saldo_con_anticipo', true);
    else
      new.balance_due_at := plazo;
    end if;
  else
    -- Al cambiar de fecha se recalcula con los mismos días; si ya pasó, hay 24 horas (sin pasar
    -- del inicio del evento).
    dias := coalesce((new.policy_snapshot ->> 'saldo_dias')::int, 3);
    plazo := lower(new.during) - make_interval(days => dias);
    new.balance_due_at := case when plazo > now() then plazo
                               else least(now() + interval '24 hours', lower(new.during)) end;
  end if;
  return new;
end;
$$;

create or replace function public.create_booking(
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
    -- Si el evento es tan pronto que el plazo del saldo ya pasó, lo que se paga al apartar es todo.
    suma_anticipo := suma_anticipo + b.deposit_amount;
  end loop;

  perform private.avisar(p.owner_id, 'reserva_nueva',
    jsonb_build_object('reservas', cardinality(p_dates), 'evento', ev.id, 'servicio', s.name));
  return jsonb_build_object('eventId', ev.id, 'timeZone', ev.time_zone, 'bookings', reservas,
                            'total', suma, 'depositTotal', suma_anticipo);
end;
$$;

create or replace function public.confirm_booking(p_bookings uuid[], p_payment_ref text)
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
    set status = case when deposit_amount >= total then 'pagada' else 'anticipo_pagado' end::public.booking_status,
        deposit_paid_at = now(), deposit_due_at = null,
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
