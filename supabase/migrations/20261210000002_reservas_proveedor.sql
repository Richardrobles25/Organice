-- Bloque B3 · Reservas del proveedor (RF-069, RF-070, RF-071, RF-072, RF-044, RF-120, RF-121).
-- El proveedor ve sus reservas y el detalle de cada una, cambia los invitados (el cliente aprueba)
-- y las notas (al momento), cancela con el cancel_booking del A2 (sin multa dentro de sus 24 h;
-- después, multa registrada para Finanzas), califica al cliente y responde reseñas.
-- Las calificaciones de los dos lados se publican a ciegas: cuando ambos calificaron o a los 14
-- días del evento. El cliente nunca lee lo que le escribieron, solo su promedio.

-- ============================================================ Ayudas
-- Multa al proveedor que cancela fuera de sus 24 horas (RF-121): el 10 % del precio de la reserva.
-- Vive en Configuración · Límites para que un dueño la ajuste sin tocar el código.
update public.app_settings set value = value || '{"multa_proveedor": 0.10}'::jsonb
where key = 'limites' and not (value ? 'multa_proveedor');

create function private.multa_proveedor() returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> 'multa_proveedor')::numeric from public.app_settings where key = 'limites'), 0.10)
$$;
revoke execute on function private.multa_proveedor() from public, anon, authenticated;

create or replace function private.limite_valido(p_clave text, p_valor numeric) returns boolean
language sql immutable set search_path = '' as $$
  select case p_clave
    when 'reembolso_dueno' then p_valor between 0 and 1000000
    when 'multa_dueno' then p_valor between 0 and 1000000
    when 'cancelacion_proveedor' then p_valor > 0 and p_valor <= 1
    when 'respuesta_horas' then p_valor between 1 and 168
    when 'multa_proveedor' then p_valor >= 0 and p_valor <= 0.5
    else false end
$$;

-- "Ricardo N.": nombre y la inicial del apellido (el proveedor no ve el apellido completo).
create function private.nombre_corto(p_persona uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(split_part(coalesce(pr.full_name, ''), ' ', 1)), ''), 'Cliente')
         || coalesce(' ' || left(nullif(btrim(coalesce(pr.last_name, split_part(pr.full_name, ' ', 2))), ''), 1) || '.', '')
  from public.profiles pr where pr.id = p_persona
$$;

-- ¿La reserva es de un negocio mío? Devuelve la reserva o lanza el error.
create function private.reserva_de_mi_negocio(p_booking uuid) returns public.bookings
language plpgsql stable security definer set search_path = '' as $$
declare
  b public.bookings;
begin
  select x.* into b from public.bookings x join public.providers p on p.id = x.provider_id
  where x.id = p_booking and p.owner_id = auth.uid();
  if b.id is null then
    perform private.error_reserva('ORNFD', 'Reserva no encontrada');
  end if;
  return b;
end;
$$;

-- Tasa de cancelación del proveedor (todas sus cancelaciones, incluso las gratuitas). Uso interno
-- para el ranking: nunca se muestra como etiqueta pública (RF-121).
create function private.tasa_cancelacion(p_provider uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when count(*) = 0 then 0
              else round(count(*) filter (where status = 'cancelada' and cancelled_by = 'proveedor')::numeric / count(*), 4) end
  from public.bookings
  where provider_id = p_provider and status in ('confirmada', 'anticipo_pagado', 'pagada', 'completada', 'cancelada')
$$;

-- ============================================================ Lista del proveedor (RF-069)
create function public.reservas_proveedor()
returns table (
  id uuid, folio text, status public.booking_status, servicio_id uuid, servicio text,
  tipo_evento text, cliente text, dia date, turno text, inicio timestamptz, fin timestamptz,
  invitados int, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamptz,
  saldo_vence timestamptz, sin_multa_hasta timestamptz, creada timestamptz, cancelo text,
  cambio_pendiente boolean, por_calificar boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.folio, b.status, s.id, s.name, coalesce(e.type, e.name), private.nombre_corto(b.user_id),
    (lower(b.during) at time zone p.time_zone)::date, sh.name, lower(b.during), upper(b.during),
    b.guest_count, b.total, b.deposit_amount,
    case b.status when 'pagada' then b.total when 'completada' then b.total
                  when 'anticipo_pagado' then b.deposit_amount else 0 end,
    b.deposit_due_at, b.balance_due_at, b.provider_free_cancel_until, b.created_at, b.cancelled_by,
    exists (select 1 from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado'),
    b.status = 'completada' and upper(b.during) > now() - interval '14 days'
      and not exists (select 1 from public.client_reviews cr where cr.booking_id = b.id)
  from public.bookings b
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  join public.events e on e.id = b.event_id
  left join public.shifts sh on sh.id = b.shift_id
  where p.owner_id = auth.uid() and b.status <> 'expirada'
  order by lower(b.during)
$$;

-- ============================================================ Detalle (RF-069, RF-071)
create function public.reserva_proveedor(p_booking uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
    'dia', (lower(b.during) at time zone p.time_zone)::date, 'turno', sh.name,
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
$$;

-- ============================================================ Modificar (RF-072)
-- Las notas se guardan al momento (y quedan en el historial). Cambiar los invitados es una
-- condición importante: se le propone al cliente y cambia hasta que la acepte.
create function public.modificar_reserva(p_booking uuid, p_invitados int default null, p_notas text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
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
    nuevo_total := coalesce(round(private.precio_reserva(b.service_id, dia, b.shift_id, p_invitados), 2), b.total);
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
$$;

-- El cliente acepta o rechaza el cambio que le propuso el proveedor.
create function public.responder_cambio(p_change uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.booking_changes;
  b public.bookings;
  dueno uuid;
begin
  -- Primero la reserva y luego el cambio, en el mismo orden que cancel_booking (sin bloqueos cruzados).
  select * into b from public.bookings where id = (select booking_id from public.booking_changes where id = p_change) for update;
  select * into c from public.booking_changes where id = p_change for update;
  if c.id is null or b.user_id is distinct from auth.uid() or c.requested_by = b.user_id
     or not (c.after ? 'invitados') then
    perform private.error_reserva('ORNFD', 'Cambio no encontrado');
  end if;
  if c.status <> 'solicitado' then
    perform private.error_reserva('ORNAL', 'Este cambio ya se respondió');
  end if;
  if p_accept and (b.status not in ('confirmada', 'anticipo_pagado', 'pagada') or lower(b.during) <= now()) then
    perform private.error_reserva('ORNAL', 'La reserva ya no se puede cambiar');
  end if;
  if p_accept then
    update public.bookings
    set guest_count = (c.after ->> 'invitados')::int,
        total = (c.after ->> 'total')::numeric,
        commission_amount = round((c.after ->> 'total')::numeric * commission_rate, 2),
        user_fee = case when total > 0 then round(user_fee * (c.after ->> 'total')::numeric / total, 2) else user_fee end,
        -- Sin anticipo pagado, el anticipo se recalcula sobre el total nuevo (mismo % y mínimo de
        -- $500; si es de último momento, es el total). Ya pagado, no cambia.
        deposit_amount = case
          when deposit_paid_at is not null then deposit_amount
          when coalesce((policy_snapshot ->> 'saldo_con_anticipo')::boolean, false) then (c.after ->> 'total')::numeric
          else least((c.after ->> 'total')::numeric,
                     greatest(500, round((c.after ->> 'total')::numeric * coalesce((policy_snapshot ->> 'anticipo_pct')::numeric, 20) / 100.0, 2)))
          end,
        status = case when status = 'pagada' and (c.after ->> 'total')::numeric > total then 'anticipo_pagado'::public.booking_status
                      else status end
    where id = b.id;
  end if;
  update public.booking_changes set status = case when p_accept then 'aprobado' else 'rechazado' end where id = c.id;
  select owner_id into dueno from public.providers where id = b.provider_id;
  perform private.avisar(dueno, case when p_accept then 'cambio_aceptado' else 'cambio_rechazado' end,
    jsonb_build_object('reserva', b.id, 'folio', b.folio));
  return jsonb_build_object('id', c.id, 'status', case when p_accept then 'aprobado' else 'rechazado' end);
end;
$$;

-- ============================================================ Calificar al cliente (RF-120)
create function public.calificar_cliente(p_booking uuid, p_rating int, p_pagos int, p_trato int,
                                         p_acuerdos int, p_comentario text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  comentario text := nullif(btrim(coalesce(p_comentario, '')), '');
begin
  b := private.reserva_de_mi_negocio(p_booking);
  if b.status <> 'completada' then
    perform private.error_reserva('ORNAL', 'Solo se califica al cliente después de un evento completado');
  end if;
  if upper(b.during) <= now() - interval '14 days' then
    perform private.error_reserva('ORNAL', 'Ya pasaron los 14 días para calificar');
  end if;
  if exists (select 1 from public.client_reviews where booking_id = b.id) then
    perform private.error_reserva('ORNAL', 'Ya calificaste a este cliente');
  end if;
  if p_rating is null or p_pagos is null or p_trato is null or p_acuerdos is null
     or least(p_rating, p_pagos, p_trato, p_acuerdos) < 1 or greatest(p_rating, p_pagos, p_trato, p_acuerdos) > 5 then
    perform private.error_reserva('ORINV', 'Las calificaciones van de 1 a 5 estrellas');
  end if;
  if char_length(coalesce(comentario, '')) > 300 then
    perform private.error_reserva('ORINV', 'El comentario puede tener hasta 300 caracteres');
  end if;
  begin
    insert into public.client_reviews (booking_id, rating, payment_punctuality, respect, agreements, comment)
    values (b.id, p_rating, p_pagos, p_trato, p_acuerdos, left(private.ocultar_contacto(comentario), 300));
  exception when unique_violation then
    perform private.error_reserva('ORNAL', 'Ya calificaste a este cliente');
  end;
  perform private.publicar_a_ciegas(b.id);
  return jsonb_build_object('bookingId', b.id, 'rating', p_rating,
    'publicada', (select published_at from public.client_reviews where booking_id = b.id));
end;
$$;

-- ============================================================ Responder reseñas (RF-044)
-- Una respuesta por reseña; se puede editar durante 24 horas.
create function public.responder_resena(p_review uuid, p_texto text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.reviews;
  b public.bookings;
  texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  select * into r from public.reviews where id = p_review for update;
  if r.id is null then
    perform private.error_reserva('ORNFD', 'Reseña no encontrada');
  end if;
  b := private.reserva_de_mi_negocio(r.booking_id);
  if r.published_at is null then
    perform private.error_reserva('ORNAL', 'La reseña todavía no se publica');
  end if;
  if r.reply is not null and r.replied_at < now() - interval '24 hours' then
    perform private.error_reserva('ORNAL', 'La respuesta solo se puede editar durante 24 horas');
  end if;
  if texto is null or char_length(texto) > 500 then
    perform private.error_reserva('ORINV', 'Escribe una respuesta de hasta 500 caracteres');
  end if;
  update public.reviews set reply = private.ocultar_contacto(texto),
         replied_at = case when reply is null then now() else replied_at end
  where id = r.id;
  if r.reply is null then
    perform private.avisar(b.user_id, 'resena_respondida', jsonb_build_object('reserva', b.id, 'resena', r.id));
  end if;
  return jsonb_build_object('id', r.id, 'respuesta', (select reply from public.reviews where id = r.id),
                            'respondida', (select replied_at from public.reviews where id = r.id));
end;
$$;

-- ============================================================ Publicación a ciegas (RF-120, RF-043)
-- Las dos calificaciones se publican juntas cuando ambas existen; si solo hay una, a los 14 días.
create function private.publicar_a_ciegas(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.reviews where booking_id = p_booking)
     and exists (select 1 from public.client_reviews where booking_id = p_booking) then
    update public.reviews set published_at = now() where booking_id = p_booking and published_at is null;
    update public.client_reviews set published_at = now() where booking_id = p_booking and published_at is null;
  end if;
end;
$$;

create function private.publicar_a_ciegas_trigger() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.publicar_a_ciegas(new.booking_id);
  return null;
end;
$$;
create trigger reviews_a_ciegas after insert on public.reviews
  for each row execute function private.publicar_a_ciegas_trigger();
create trigger client_reviews_a_ciegas after insert on public.client_reviews
  for each row execute function private.publicar_a_ciegas_trigger();

create function private.publicar_vencidas() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  m int;
begin
  update public.reviews r set published_at = now()
  from public.bookings b where b.id = r.booking_id and r.published_at is null
    and upper(b.during) <= now() - interval '14 days';
  get diagnostics n = row_count;
  update public.client_reviews c set published_at = now()
  from public.bookings b where b.id = c.booking_id and c.published_at is null
    and upper(b.during) <= now() - interval '14 days';
  get diagnostics m = row_count;
  return n + m;
end;
$$;

-- Escribir directo en las tablas ya no: todo pasa por las funciones de arriba (una vez, a tiempo
-- y con el filtro de contacto). La reseña del cliente (A6) sigue entrando por su tabla.
revoke insert on public.client_reviews from authenticated;
drop policy if exists client_reviews_crear on public.client_reviews;
revoke update on public.reviews from authenticated;
drop policy if exists reviews_editar on public.reviews;

revoke execute on function private.nombre_corto(uuid), private.reserva_de_mi_negocio(uuid),
  private.tasa_cancelacion(uuid), private.publicar_a_ciegas(uuid), private.publicar_a_ciegas_trigger(),
  private.publicar_vencidas() from public, anon, authenticated;
revoke execute on function public.reservas_proveedor(), public.reserva_proveedor(uuid),
  public.modificar_reserva(uuid, int, text), public.responder_cambio(uuid, boolean),
  public.calificar_cliente(uuid, int, int, int, int, text), public.responder_resena(uuid, text)
  from public, anon;
grant execute on function public.reservas_proveedor(), public.reserva_proveedor(uuid),
  public.modificar_reserva(uuid, int, text), public.responder_cambio(uuid, boolean),
  public.calificar_cliente(uuid, int, int, int, int, text), public.responder_resena(uuid, text)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('publicar-calificaciones', '17 * * * *', 'select private.publicar_vencidas()');
  end if;
end;
$$;

-- ============================================================ Lo que ve el cliente
-- "Mis reservas" también muestra el cambio de invitados que le propone el proveedor, para que
-- lo acepte o lo rechace (responder_cambio).
create or replace function public.mis_reservas()
returns table (
  id uuid, folio text, status public.booking_status, evento_id uuid, evento text,
  evento_fecha date, evento_invitados int, zona text, proveedor_id uuid, proveedor text,
  proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamptz,
  fin timestamptz, invitados int, notas text, total numeric, anticipo numeric, pagado numeric,
  anticipo_vence timestamptz, anticipo_pagado_el timestamptz, saldo_vence timestamptz, saldo_dias int, proveedor_cancela_hasta timestamptz,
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
revoke execute on function public.mis_reservas() from public, anon;
grant execute on function public.mis_reservas() to authenticated;

-- ============================================================ Auditoría del B3 (08/12/2026)
-- Un solo cambio esperando respuesta por reserva, aunque lleguen dos solicitudes a la vez.
create unique index booking_changes_uno_pendiente on public.booking_changes (booking_id) where status = 'solicitado';

-- ============================================================ cancel_booking
create or replace function public.cancel_booking(p_booking uuid, p_reason text default null)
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
  -- Ya empezó el evento: no se cancela desde la app (si algo salió mal, es un caso de Soporte).
  if lower(b.during) <= now() then
    perform private.error_reserva('ORNAL', 'El evento ya empezó; si hubo un problema, escríbele a Soporte');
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
    -- Multa: el 10 % del precio de la reserva (decisión del 10/12/2026), configurable por un dueño
    -- en Configuración · Límites. Queda pendiente y Finanzas la descuenta del siguiente pago.
    insert into public.provider_penalties (provider_id, booking_id, amount)
    values (b.provider_id, b.id, round(b.total * private.multa_proveedor(), 2))
    on conflict (booking_id) do nothing;
  end if;

  perform private.avisar(case when quien = 'usuario' then dueno else b.user_id end,
    'reserva_cancelada', jsonb_build_object('reserva', b.id, 'folio', b.folio, 'quien', quien));
  return jsonb_build_object('bookingId', b.id, 'cancelledBy', quien, 'refundAmount', reembolso,
                            'penalty', multa);
end;
$$;


-- ============================================================ answer_reschedule (proveedor)
create or replace function public.answer_reschedule(p_request uuid, p_accept boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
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

-- ============================================================ reschedule_booking
create or replace function public.reschedule_booking(p_booking uuid, p_date date, p_shift uuid,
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
$$;


-- Si la reserva se cancela, expira o termina, el cambio que esperaba respuesta se cierra solo
-- (el cliente no ve botones para aceptar algo que ya no aplica).
create function private.cerrar_cambios_pendientes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('cancelada', 'expirada', 'completada') and old.status is distinct from new.status then
    update public.booking_changes set status = 'rechazado' where booking_id = new.id and status = 'solicitado';
  end if;
  return null;
end;
$$;
revoke execute on function private.cerrar_cambios_pendientes() from public, anon, authenticated;
create trigger bookings_cerrar_cambios after update of status on public.bookings
  for each row execute function private.cerrar_cambios_pendientes();
