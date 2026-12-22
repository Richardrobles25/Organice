-- RF-062 y RF-063 · Cargos extra con precio fijo ("Hora extra, $800"): el proveedor los escribe en su
-- servicio y el cliente los agrega al apartar. Se suman al total (y por eso al anticipo y a la
-- comisión), y quedan en la reserva con el nombre y el precio que tenían ese día.
-- No alargan el horario apartado ni ocupan calendario. Lo hecho a la medida va por el chat (RF-042).

-- ============================================================ Tablas (las dos estaban sin usar)
alter table public.service_addons add column max_quantity int not null default 1
  check (max_quantity between 1 and 50);
comment on column public.service_addons.max_quantity is 'Cuántos puede agregar el cliente en una reserva.';

-- Antes un extra contratado no se podía borrar del servicio. Ahora la reserva guarda su propia copia.
alter table public.booking_addons drop constraint booking_addons_pkey;
alter table public.booking_addons drop constraint booking_addons_addon_id_fkey;
alter table public.booking_addons alter column addon_id drop not null;
alter table public.booking_addons add constraint booking_addons_addon_id_fkey
  foreign key (addon_id) references public.service_addons (id) on delete set null;
alter table public.booking_addons add column name text;
update public.booking_addons b set name = a.name from public.service_addons a where a.id = b.addon_id;
alter table public.booking_addons alter column name set not null;
alter table public.booking_addons add primary key (booking_id, name);
create index booking_addons_addon_idx on public.booking_addons (addon_id);
comment on table public.booking_addons is
  'Cargos extra de una reserva, con el nombre y el precio que tenían al apartar. Se escribe solo con create_booking.';

-- Solo se escriben con fijar_extras, que revisa precios y datos de contacto.
revoke insert, update, delete on public.service_addons from authenticated;
drop policy service_addons_crear on public.service_addons;
drop policy service_addons_editar on public.service_addons;
drop policy service_addons_borrar on public.service_addons;

-- ============================================================ El proveedor los da de alta
-- p_extras: [{ id?, nombre, precio, maximo }]. Reemplaza la lista: lo que no venga, se quita.
create function public.fijar_extras(p_servicio uuid, p_extras jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  lista jsonb := coalesce(nullif(p_extras, 'null'::jsonb), '[]'::jsonb);
  x record;
  uno uuid;
  puestos uuid[] := '{}'::uuid[];
  enviados uuid[];
begin
  if not private.owns_service(p_servicio) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  if jsonb_typeof(lista) <> 'array' or jsonb_array_length(lista) > 20 then
    raise exception 'Puedes tener hasta 20 cargos extra en cada servicio' using errcode = '22023';
  end if;
  -- Dos guardados a la vez no se mezclan.
  perform 1 from public.services where id = p_servicio for update;
  select coalesce(array_agg(e.id) filter (where e.id is not null), '{}') into enviados
  from jsonb_to_recordset(lista) as e(id uuid);

  for x in
    select e.id, regexp_replace(btrim(coalesce(e.nombre, '')), '\s+', ' ', 'g') as nombre,
           e.precio, coalesce(e.maximo, 1) as maximo
    from jsonb_to_recordset(lista) as e(id uuid, nombre text, precio numeric, maximo int)
  loop
    if char_length(x.nombre) not between 2 and 60 then
      raise exception 'El nombre de cada cargo extra lleva de 2 a 60 letras' using errcode = '22023';
    end if;
    if cardinality(private.tipos_de_contacto(x.nombre)) > 0 then
      raise exception 'El nombre de un cargo extra no puede llevar teléfonos, correos ni redes' using errcode = '22023';
    end if;
    if x.precio is null or x.precio <= 0 or x.precio > 1000000 then
      raise exception 'Escribe el precio de "%"', x.nombre using errcode = '22023';
    end if;
    if x.maximo not between 1 and 50 then
      raise exception 'De "%" se pueden agregar de 1 a 50', x.nombre using errcode = '22023';
    end if;
    uno := null;
    update public.service_addons set name = x.nombre, price = round(x.precio, 2), max_quantity = x.maximo
    where service_id = p_servicio and id = x.id returning id into uno;
    if uno is null then
      -- Sin id pero con el mismo nombre es el mismo (el asistente guarda varias veces).
      update public.service_addons set name = x.nombre, price = round(x.precio, 2), max_quantity = x.maximo
      where id = (select a.id from public.service_addons a
                  where a.service_id = p_servicio and lower(a.name) = lower(x.nombre)
                    and a.id <> all (enviados) and a.id <> all (puestos) limit 1)
      returning id into uno;
    end if;
    if uno is null then
      insert into public.service_addons (service_id, name, price, max_quantity, created_at)
      values (p_servicio, x.nombre, round(x.precio, 2), x.maximo, clock_timestamp()) returning id into uno;
    end if;
    puestos := puestos || uno;
  end loop;

  delete from public.service_addons where service_id = p_servicio and id <> all (puestos);
  if exists (select 1 from public.service_addons where service_id = p_servicio
             group by lower(name) having count(*) > 1) then
    raise exception 'Hay dos cargos extra con el mismo nombre' using errcode = '22023';
  end if;
end;
$$;

-- ============================================================ Ayudantes
-- p_extras: [{ id, cantidad, precio? }]. `precio` es el que vio el cliente: si cambió mientras
-- apartaba, se le avisa en vez de cobrarle otro.
create function private.armar_extras(p_servicio uuid, p_extras jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o record;
  salida jsonb := '[]'::jsonb;
begin
  if p_extras is null or p_extras = 'null'::jsonb then return salida; end if;
  if jsonb_typeof(p_extras) <> 'array' or jsonb_array_length(p_extras) > 20 then
    perform private.error_reserva('ORINV', 'Revisa los cargos extra');
  end if;
  if (select count(*) <> count(distinct e.id) from jsonb_to_recordset(p_extras) as e(id uuid)) then
    perform private.error_reserva('ORINV', 'Hay cargos extra repetidos');
  end if;
  for o in
    select e.cantidad, e.precio as visto, a.id, a.name, a.price, a.max_quantity
    from jsonb_to_recordset(p_extras) as e(id uuid, cantidad int, precio numeric)
    left join public.service_addons a on a.id = e.id and a.service_id = p_servicio
    order by a.created_at, a.name
  loop
    if o.id is null then
      perform private.error_reserva('ORNAL', 'Uno de los cargos extra ya no está disponible');
    end if;
    if o.cantidad is null or o.cantidad < 1 or o.cantidad > o.max_quantity then
      perform private.error_reserva('ORINV', 'De "' || o.name || '" puedes agregar hasta ' || o.max_quantity);
    end if;
    if o.visto is not null and o.visto <> o.price then
      perform private.error_reserva('ORNAL', 'El precio de "' || o.name || '" acaba de cambiar. Revisa tu cuenta');
    end if;
    salida := salida || jsonb_build_object('id', o.id, 'nombre', o.name, 'precio', o.price, 'cantidad', o.cantidad);
  end loop;
  return salida;
end;
$$;

create function private.total_extras(p_reserva uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(price * quantity), 0) from public.booking_addons where booking_id = p_reserva
$$;

create function private.json_extras(p_reserva uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('nombre', name, 'cantidad', quantity, 'precio', price)
                            order by created_at, name), '[]'::jsonb)
  from public.booking_addons where booking_id = p_reserva
$$;


-- ============================================================ Apartar
drop function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[]);

CREATE OR REPLACE FUNCTION public.create_booking(p_service uuid, p_dates date[], p_shift uuid, p_guests integer, p_notes text DEFAULT NULL::text, p_event uuid DEFAULT NULL::uuid, p_event_time_zone text DEFAULT NULL::text, p_payment_method text DEFAULT NULL::text, p_event_name text DEFAULT NULL::text, p_days integer DEFAULT 1, p_package uuid[] DEFAULT NULL::uuid[], p_addons jsonb DEFAULT NULL::jsonb)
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
  cargos jsonb;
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

    insert into public.booking_addons (booking_id, addon_id, name, quantity, price)
    select nueva, x.id, x.nombre, x.cantidad, x.precio
    from jsonb_to_recordset(cargos) as x(id uuid, nombre text, precio numeric, cantidad int);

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

-- ============================================================ Cambio de invitados: los extras siguen igual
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
      coalesce((b.policy_snapshot ->> 'descuento_dias_pct')::int, 0), extras)
      + private.total_extras(b.id), b.total);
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

-- ============================================================ Lo que ve el proveedor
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
    'extras', private.json_extras(b.id),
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

-- ============================================================ Permisos
revoke execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb)
  from public, anon;
grant execute on function public.create_booking(uuid, date[], uuid, int, text, uuid, text, text, text, int, uuid[], jsonb)
  to authenticated;
revoke execute on function public.fijar_extras(uuid, jsonb) from public, anon;
grant execute on function public.fijar_extras(uuid, jsonb) to authenticated;
revoke execute on function private.armar_extras(uuid, jsonb), private.total_extras(uuid),
  private.json_extras(uuid) from public, anon, authenticated;
