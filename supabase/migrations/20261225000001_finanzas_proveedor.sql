-- Bloque B5 · Dinero del proveedor, parte que no depende de la pasarela: resumen y pagos (RF-073) y
-- reclamaciones de pago (RF-076). El dinero sale solo de `payments` (cobros reales), nunca del estado
-- de la reserva. La cuenta de pago y los depósitos (RF-074, RF-075) llegan con la pasarela (bloque A3).

-- ============================================================ Reclamaciones: columnas y permisos
create sequence public.claim_folio start 1001;
alter table public.claims
  add column folio text not null unique default 'C-' || nextval('public.claim_folio'),
  add column booking_id uuid not null references public.bookings (id),
  add column expected_amount numeric(12,2) not null check (expected_amount > 0),
  add column received_amount numeric(12,2) not null default 0 check (received_amount >= 0),
  add column response text,
  add column responded_at timestamptz,
  add column handled_by uuid references public.profiles (id);
create index claims_handled_by_idx on public.claims (handled_by);
create index claims_booking_id_idx on public.claims (booking_id);
-- Una reclamación sin resolver por reserva, también con dos envíos a la vez.
create unique index claims_una_abierta on public.claims (booking_id) where status <> 'resuelta';
comment on column public.claims.expected_amount is
  'Lo que le toca al proveedor según los cobros. Lo calcula la base, nunca el proveedor.';

-- Se crean solo con `crear_reclamacion`.
drop policy claims_crear on public.claims;
revoke insert on public.claims from authenticated;

insert into public.role_permissions (role, permission, escritura) values
  ('dueno', 'atender_reclamaciones', true), ('finanzas', 'atender_reclamaciones', true);

-- ============================================================ Cobros de una reserva
-- Lo que de verdad entró por cada cobro, ya sin reembolsos. Un cobro pendiente, fallido, reembolsado
-- completo o en contracargo no cuenta.
create function private.cobros_reserva(p_booking uuid)
returns table (pago uuid, tipo text, fecha timestamptz, bruto numeric, comision numeric,
               pasarela numeric, neto numeric, liberado boolean)
language sql stable security definer set search_path = '' as $$
  select p.id, p.kind, coalesce(p.paid_at, p.created_at), round(p.amount * f.parte, 2),
         round(p.platform_fee * f.parte, 2), round(p.gateway_fee * f.parte, 2),
         round(p.provider_amount * f.parte, 2), coalesce(p.release_at <= now(), false)
  from public.payments p
  cross join lateral (
    select greatest(0, 1 - case when p.status = 'reembolso_parcial' then coalesce(
      (select sum(r.amount) from public.refunds r where r.payment_id = p.id and r.status = 'procesado'), 0)
      / p.amount else 0 end) as parte) f
  where p.booking_id = p_booking and p.status in ('pagado', 'reembolso_parcial') and f.parte > 0
$$;

-- ============================================================ finanzas_proveedor
create function public.finanzas_proveedor() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  zona text;
  salida jsonb;
begin
  select time_zone into zona from public.providers where owner_id = auth.uid() order by created_at limit 1;
  if zona is null then
    perform private.error_reserva('ORFBD', 'Solo para proveedores');
  end if;
  with mias as (
    select b.id, b.folio, b.status, b.during, b.user_id, e.time_zone,
           private.ocultar_contacto(coalesce(e.type, e.name)) as evento
    from public.bookings b
    join public.providers p on p.id = b.provider_id
    join public.events e on e.id = b.event_id
    where p.owner_id = auth.uid()
  ), cobros as (
    select m.id as reserva, c.* from mias m cross join lateral private.cobros_reserva(m.id) c
  ), sumas as (
    select reserva, sum(bruto) bruto, sum(comision) comision, sum(pasarela) pasarela, sum(neto) neto,
           bool_and(liberado) liberado
    from cobros group by reserva
  )
  select jsonb_build_object(
    'zona', zona, 'hoy', (now() at time zone zona)::date,
    'cobros', coalesce((select jsonb_agg(jsonb_build_object('reserva', c.reserva, 'tipo', c.tipo,
        'dia', (c.fecha at time zone zona)::date, 'bruto', c.bruto, 'comision', c.comision,
        'pasarela', c.pasarela, 'neto', c.neto) order by c.fecha, c.pago) from cobros c), '[]'),
    'reservas', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'folio', m.folio,
        'evento', m.evento, 'cliente', private.nombre_corto(m.user_id),
        'dia', (lower(m.during) at time zone m.time_zone)::date,
        'bruto', s.bruto, 'comision', s.comision, 'pasarela', s.pasarela, 'neto', s.neto,
        'estado', case when s.liberado then 'liberado' when m.status = 'cancelada' then 'cancelada'
                       when upper(m.during) <= now() then 'por_liberar' else 'programado' end,
        -- La pasarela libera de 24 a 48 horas después del evento: este es el último día.
        'limite', ((upper(m.during) + interval '48 hours') at time zone m.time_zone)::date,
        'reclamable', s.neto > 0 and upper(m.during) + interval '48 hours' < now()
          and not exists (select 1 from public.claims q where q.booking_id = m.id and q.status <> 'resuelta'))
        order by lower(m.during), m.id) from mias m join sumas s on s.reserva = m.id), '[]'),
    'multas', coalesce((select jsonb_agg(jsonb_build_object('reserva', m.id, 'folio', m.folio,
        'monto', x.amount, 'estado', x.status, 'creada', x.created_at) order by x.created_at desc)
        from public.provider_penalties x join mias m on m.id = x.booking_id), '[]'))
  into salida;
  return salida;
end;
$$;

-- ============================================================ Reclamaciones del proveedor
create function public.reclamaciones_proveedor() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'folio', q.folio, 'reserva', b.id,
      'reservaFolio', b.folio, 'evento', private.ocultar_contacto(coalesce(e.type, e.name)),
      'cliente', private.nombre_corto(b.user_id), 'esperado', q.expected_amount,
      'recibido', q.received_amount, 'descripcion', q.description, 'estado', q.status,
      'creada', q.created_at, 'responder', q.due_at, 'respuesta', q.response,
      'respondida', q.responded_at) order by q.created_at desc), '[]')
  from public.claims q
  join public.providers p on p.id = q.provider_id
  join public.bookings b on b.id = q.booking_id
  join public.events e on e.id = b.event_id
  where p.owner_id = auth.uid()
$$;

create function public.crear_reclamacion(p_booking uuid, p_recibido numeric, p_descripcion text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings := private.reserva_de_mi_negocio(p_booking);
  esperado numeric;
  texto text := btrim(coalesce(p_descripcion, ''));
  numero text;
begin
  select sum(neto) into esperado from private.cobros_reserva(b.id);
  if coalesce(esperado, 0) <= 0 then
    perform private.error_reserva('ORNAL', 'Esta reserva no tiene dinero por recibir');
  end if;
  if upper(b.during) + interval '48 hours' >= now() then
    perform private.error_reserva('ORNAL', 'El pago puede tardar hasta 48 horas después del evento');
  end if;
  if p_recibido is null or p_recibido < 0 or p_recibido = 'NaN' or p_recibido <> round(p_recibido, 2) then
    perform private.error_reserva('ORINV', 'Escribe cuánto recibiste, o 0 si no llegó nada');
  end if;
  if p_recibido >= esperado then
    perform private.error_reserva('ORINV', 'Ya recibiste lo que te toca por esta reserva');
  end if;
  if length(texto) not between 10 and 1000 then
    perform private.error_reserva('ORINV', 'Cuéntanos qué pasó, de 10 a 1000 letras');
  end if;
  insert into public.claims (provider_id, booking_id, description, expected_amount, received_amount, due_at)
  values (b.provider_id, b.id, texto, esperado, p_recibido,
    -- 24 horas hábiles (RF-076): la misma hora del siguiente día hábil.
    (private.sumar_dias_habiles((now() at time zone 'America/Mazatlan')::date, 1)
      + (now() at time zone 'America/Mazatlan')::time) at time zone 'America/Mazatlan')
  returning folio into numero;
  return numero;
exception when unique_violation then
  perform private.error_reserva('ORNAL', 'Ya tienes una reclamación abierta de esta reserva');
  return null;
end;
$$;

-- ============================================================ Reclamaciones en el panel (Finanzas)
create function public.reclamaciones_pagos() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('ver_dinero');
  return (select coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'folio', q.folio,
      'negocio', p.name, 'dueno', private.nombre_de(p.owner_id), 'reservaFolio', b.folio,
      'dia', (lower(b.during) at time zone e.time_zone)::date, 'esperado', q.expected_amount,
      'recibido', q.received_amount, 'descripcion', q.description, 'estado', q.status,
      'creada', q.created_at, 'responder', q.due_at, 'respuesta', q.response,
      'respondida', q.responded_at, 'atendio', private.nombre_de(q.handled_by),
      'liberado', coalesce((select bool_and(c.liberado) from private.cobros_reserva(b.id) c), false))
      order by q.status = 'resuelta', q.due_at), '[]')
    from public.claims q
    join public.providers p on p.id = q.provider_id
    join public.bookings b on b.id = q.booking_id
    join public.events e on e.id = b.event_id);
end;
$$;

create function public.responder_reclamacion(p_reclamacion uuid, p_estado text, p_respuesta text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  q public.claims;
  texto text := btrim(coalesce(p_respuesta, ''));
  dueno uuid;
begin
  perform private.exigir('atender_reclamaciones');
  if p_estado is null or p_estado not in ('en_proceso', 'resuelta') then
    raise exception 'Elige si sigue en revisión o si ya se resolvió' using errcode = '22023';
  end if;
  if length(texto) not between 5 and 1000 then
    raise exception 'Escribe la respuesta, de 5 a 1000 letras' using errcode = '22023';
  end if;
  select * into q from public.claims where id = p_reclamacion for update;
  if q.id is null then
    raise exception 'Reclamación no encontrada' using errcode = 'P0002';
  end if;
  if q.status = 'resuelta' then
    raise exception 'Esta reclamación ya se resolvió' using errcode = '22023';
  end if;
  update public.claims set status = p_estado, response = texto, responded_at = now(), handled_by = auth.uid()
  where id = q.id;
  select owner_id into dueno from public.providers where id = q.provider_id;
  insert into public.notifications (user_id, category, type, data)
  values (dueno, 'sistema', 'aviso', jsonb_build_object(
    'titulo', case p_estado when 'resuelta' then 'Resolvimos tu reclamación ' else 'Estamos revisando tu reclamación ' end || q.folio,
    'texto', texto, 'enlace', '/proveedor/reclamaciones'));
  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'responder_reclamacion', 'claims', q.id, jsonb_build_object('estado', q.status),
    jsonb_build_object('folio', q.folio, 'estado', p_estado, 'respuesta', texto));
end;
$$;

-- La bitácora de dinero de Finanzas incluye las reclamaciones.
CREATE OR REPLACE FUNCTION public.bitacora(p_desde timestamp with time zone DEFAULT NULL::timestamp with time zone, p_hasta timestamp with time zone DEFAULT NULL::timestamp with time zone, p_actor uuid DEFAULT NULL::uuid, p_accion text DEFAULT NULL::text, p_limite integer DEFAULT 200)
 RETURNS TABLE(id uuid, cuando timestamp with time zone, actor uuid, nombre text, correo text, roles text[], accion text, entidad text, entidad_id uuid, antes jsonb, despues jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  todo boolean := private.tiene_permiso('ver_bitacora');
begin
  if not todo then
    perform private.exigir('ver_bitacora_dinero');
  end if;
  return query
    select a.id, a.created_at, a.actor_id,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')), u.email::text,
           a.actor_roles, a.action, a.entity, a.entity_id, a.before, a.after
    from public.audit_logs a
    left join public.profiles pr on pr.id = a.actor_id
    left join auth.users u on u.id = a.actor_id
    where (p_desde is null or a.created_at >= p_desde)
      and (p_hasta is null or a.created_at < p_hasta)
      and (p_actor is null or a.actor_id = p_actor)
      and (p_accion is null or a.action = p_accion)
      and (todo or a.action = 'fijar_comision' or a.action like 'reembols%' or a.action like 'multa%'
           or a.action like 'cupon%' or a.entity in ('payments', 'payouts', 'invoices', 'coupons',
                                                      'provider_penalties', 'app_settings', 'claims'))
    order by a.created_at desc
    limit least(greatest(coalesce(p_limite, 200), 1), 1000);
end;
$function$;

revoke execute on function private.cobros_reserva(uuid) from public, anon, authenticated;
revoke execute on function public.finanzas_proveedor(), public.reclamaciones_proveedor(),
  public.crear_reclamacion(uuid, numeric, text), public.reclamaciones_pagos(),
  public.responder_reclamacion(uuid, text, text) from public, anon;
grant execute on function public.finanzas_proveedor(), public.reclamaciones_proveedor(),
  public.crear_reclamacion(uuid, numeric, text), public.reclamaciones_pagos(),
  public.responder_reclamacion(uuid, text, text) to authenticated;
