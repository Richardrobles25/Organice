-- Anti-fuga de comisión · El contacto nunca se comparte (decisión de Ricardo, 25/12/2026; sustituye a
-- la regla F01, que lo mostraba con el anticipo pagado). Ni el cliente ve el teléfono, WhatsApp o
-- correo del proveedor, ni el proveedor los del cliente, antes o después de pagar: hablan por el chat.
--   · La base ya no los entrega en ninguna función ni tabla. Administración los sigue viendo.
--   · El chat, las notas y los motivos de cancelación ocultan siempre los datos de contacto.
-- No borra ningún dato: cada quien sigue viendo y editando el suyo.

-- ============================================================ El contacto del proveedor
-- Lo leen su dueño y quien aprueba negocios; el cliente, ya nunca.
alter policy provider_contacts_ver on public.provider_contacts
  using (private.owns_provider(provider_id) or (select private.tiene_permiso('aprobar_negocios')));
drop function private.paid_with_provider(uuid);

drop function public.mis_reservas();
CREATE FUNCTION public.mis_reservas()
 RETURNS TABLE(id uuid, folio text, status booking_status, evento_id uuid, evento text, evento_fecha date, evento_invitados integer, zona text, proveedor_id uuid, proveedor text, proveedor_slug text, servicio_id uuid, servicio text, foto text, dia date, turno text, inicio timestamp with time zone, fin timestamp with time zone, invitados integer, notas text, total numeric, anticipo numeric, pagado numeric, anticipo_vence timestamp with time zone, anticipo_pagado_el timestamp with time zone, saldo_vence timestamp with time zone, saldo_dias integer, proveedor_cancela_hasta timestamp with time zone, exige_anticipo boolean, creada timestamp with time zone, cancelada_el timestamp with time zone, cancelo text, motivo_cancelacion text, cambio_pendiente jsonb, dias integer)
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
    b.created_at, b.cancelled_at, b.cancelled_by, private.ocultar_contacto(b.cancel_reason),
    (select jsonb_build_object('id', c.id, 'fecha', c.after ->> 'date', 'turno',
            (select name from public.shifts where id = (c.after ->> 'shift_id')::uuid),
            'invitados', (c.after ->> 'invitados')::int, 'invitadosAntes', (c.before ->> 'invitados')::int,
            'total', (c.after ->> 'total')::numeric,
            'pedidoPor', case when c.requested_by = b.user_id then 'cliente' else 'proveedor' end)
     from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    b.days
  from public.bookings b
  join public.events e on e.id = b.event_id
  join public.providers p on p.id = b.provider_id
  join public.services s on s.id = b.service_id
  left join public.shifts sh on sh.id = b.shift_id
  where b.user_id = auth.uid()
  order by lower(b.during)
$function$;
revoke execute on function public.mis_reservas() from public, anon;
grant execute on function public.mis_reservas() to authenticated;

-- ============================================================ El contacto del cliente
-- Teléfono y correo solo para quien atiende clientes en el equipo; al proveedor le llega el nombre.
create or replace function public.booking_client(p_booking uuid)
returns table (full_name text, last_name text, phone text, email text)
language sql stable security definer set search_path = '' as $$
  select pr.full_name, pr.last_name,
    case when private.tiene_permiso('atender_clientes') then pr.phone end,
    case when private.tiene_permiso('atender_clientes') then u.email::text end
  from public.bookings b
  join public.profiles pr on pr.id = b.user_id
  left join auth.users u on u.id = b.user_id
  where b.id = p_booking
    and (private.booking_is_for_my_business(b.id) or private.tiene_permiso('atender_clientes'))
$$;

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
  reputacion jsonb;
  salida jsonb;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  select * into p from public.providers where id = b.provider_id;
  -- Su calificación y su nombre completo, con el anticipo pagado (RF-071 y RF-120). Su teléfono y su
  -- correo, nunca: se escriben por el chat (anti-fuga).
  pagado_conmigo := private.client_has_paid_me(b.user_id);
  reputacion := private.reputacion_cliente(b.user_id);
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'status', b.status,
    'servicio', private.nombre_con_paquete(b.id, s.name), 'servicioId', s.id, 'tipoEvento', private.ocultar_contacto(coalesce(e.type, e.name)), 'evento', private.ocultar_contacto(e.name),
    'dia', (lower(b.during) at time zone p.time_zone)::date, 'dias', b.days, 'turno', sh.name,
    'inicio', lower(b.during), 'fin', upper(b.during), 'zona', p.time_zone,
    'invitados', b.guest_count, 'capacidadMin', s.capacity_min, 'capacidadMax', s.capacity_max,
    'notas', private.ocultar_contacto(b.notes),
    'total', b.total, 'anticipo', b.deposit_amount,
    'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                            when 'anticipo_pagado' then b.deposit_amount else 0 end,
    'paquete', private.json_paquete(b.id),
    'extras', private.json_extras(b.id),
    'comisionTasa', b.commission_rate, 'comision', b.commission_amount,
    'recibes', b.total - b.commission_amount,
    'anticipoVence', b.deposit_due_at, 'anticipoPagadoEl', b.deposit_paid_at, 'saldoVence', b.balance_due_at,
    'sinMultaHasta', b.provider_free_cancel_until, 'creada', b.created_at, 'confirmada', b.confirmed_at,
    'canceladaEl', b.cancelled_at, 'cancelo', b.cancelled_by, 'motivoCancelacion', private.ocultar_contacto(b.cancel_reason),
    'multaPct', private.multa_proveedor(),
    'multa', (select jsonb_build_object('monto', pp.amount, 'estado', pp.status)
              from public.provider_penalties pp where pp.booking_id = b.id),
    'cliente', jsonb_build_object(
      'nombre', private.nombre_corto(b.user_id),
      'nombreCompleto', case when pagado_conmigo then nullif(btrim(concat_ws(' ', pr.full_name, pr.last_name)), '') end,
      'reservas', (select count(*) from public.bookings x where x.user_id = b.user_id
                   and x.status in ('anticipo_pagado', 'pagada', 'completada')),
      -- Antigüedad y eventos: desde que aparta. Lo demás, con el anticipo pagado.
      'desde', reputacion -> 'desde', 'eventos', reputacion -> 'eventos',
      'promedio', case when pagado_conmigo then reputacion -> 'promedio' end,
      'calificaciones', case when pagado_conmigo then reputacion -> 'calificaciones' end,
      'temas', case when pagado_conmigo then reputacion -> 'temas' end,
      -- Los de otros negocios, sin decir cuál los escribió ni de qué evento.
      'comentarios', case when pagado_conmigo then coalesce((
          select jsonb_agg(jsonb_build_object('estrellas', c.rating, 'texto', c.comment,
                   'cuando', to_char(c.published_at at time zone p.time_zone, 'YYYY-MM')) order by c.published_at desc, c.id)
          from (select cr.* from public.client_reviews cr
                join public.bookings x on x.id = cr.booking_id
                join public.providers otro on otro.id = x.provider_id
                where x.user_id = b.user_id and otro.owner_id <> p.owner_id
                  and cr.published_at is not null and cr.comment is not null
                order by cr.published_at desc, cr.id limit 20) c), '[]'::jsonb) end),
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
    'resena', (select private.json_resena(r, b)
                      || jsonb_build_object('rating', r.rating, 'respondida', r.replied_at)
               from public.reviews r where r.booking_id = b.id and r.published_at is not null)
  ) into salida
  from public.services s
  join public.events e on e.id = b.event_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles pr on pr.id = b.user_id
  where s.id = b.service_id;
  return salida;
end;
$function$;

-- ============================================================ Lo que se escribe
CREATE OR REPLACE FUNCTION private.ocultar_contacto(p_texto text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  r text := p_texto;
  m text[];
begin
  r := regexp_replace(r, private.patron_contacto('correo'), '[dato oculto]', 'gi');
  r := regexp_replace(r, private.patron_contacto('enlace'), '[dato oculto]', 'gi');
  -- Solo los números con 8 dígitos o más; los precios y las fechas se quedan.
  for m in select regexp_matches(r, '(' || private.patron_contacto('telefono') || ')', 'g') loop
    if length(regexp_replace(m[1], '[^0-9]', '', 'g')) >= 8 then
      r := replace(r, m[1], '[dato oculto]');
    end if;
  end loop;
  -- "IG: salonluz", "face = Salón Luz": también el usuario que va después de la red.
  r := regexp_replace(r, '\m(ig|insta|instagram|face|facebook|fb|tiktok|telegram|snapchat)\M[[:space:]]*[:=][[:space:]]*[^[:space:],.;]+',
                      ' [dato oculto]', 'gi');
  r := regexp_replace(r, private.patron_contacto('redes'), ' [dato oculto]', 'gi');
  r := btrim(regexp_replace(r, '  +', ' ', 'g'));
  -- Si aún se reconoce un contacto (dictado con palabras o con letras), se oculta todo el mensaje.
  if cardinality(private.tipos_de_contacto(r)) > 0 then
    r := '[Mensaje oculto: tenía datos de contacto. En ORGANICE todo se platica por el chat.]';
  end if;
  return r;
end;
$function$;

-- En el chat se oculta siempre, también con el anticipo pagado.
CREATE OR REPLACE FUNCTION private.filtrar_contacto()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  tipos text[];
begin
  if new.body is null then
    return new;
  end if;
  tipos := private.tipos_de_contacto(new.body);
  if cardinality(tipos) > 0 then
    new.body := private.ocultar_contacto(new.body);
    new.contact_filtered := true;
    insert into public.contact_attempts (sender_id, conversation_id, message_id, kinds)
    values (new.sender_id, new.conversation_id, new.id, tipos);
  end if;
  return new;
end;
$function$;
drop function private.contacto_liberado(uuid);
comment on table public.contact_attempts is
  'Mensajes del chat en los que alguien quiso pasar su contacto. Solo el tipo, nunca el texto.';

-- Las notas y el motivo de cancelar los lee la otra parte: se guardan ya sin datos de contacto.
create function private.reserva_sin_contacto() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.notes is distinct from old.notes then
    new.notes := private.ocultar_contacto(new.notes);
  end if;
  if tg_op = 'INSERT' or new.cancel_reason is distinct from old.cancel_reason then
    new.cancel_reason := private.ocultar_contacto(new.cancel_reason);
  end if;
  return new;
end;
$$;
revoke execute on function private.reserva_sin_contacto() from public, anon, authenticated;
create trigger bookings_sin_contacto before insert or update of notes, cancel_reason on public.bookings
  for each row execute function private.reserva_sin_contacto();

-- ============================================================ Textos que decían lo contrario
CREATE OR REPLACE FUNCTION public.revisar_intentos(p_persona uuid, p_accion text, p_nota text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  perform private.exigir('moderar');
  if p_accion not in ('revisado', 'advertido') then
    raise exception 'Elige qué hacer' using errcode = '22023';
  end if;
  if p_accion = 'advertido' and (nota is null or length(nota) < 5) then
    raise exception 'Escribe el motivo de la advertencia' using errcode = '22023';
  end if;
  update public.contact_attempts
  set reviewed_at = now(), reviewed_by = auth.uid(), action = p_accion
  where sender_id = p_persona and reviewed_at is null;
  if not found then
    raise exception 'No hay intentos sin revisar de esa persona' using errcode = '22023';
  end if;
  if p_accion = 'advertido' then
    insert into public.notifications (user_id, category, type, data)
    values (p_persona, 'sistema', 'aviso', jsonb_build_object(
      'titulo', 'Los datos de contacto no se comparten',
      'texto', 'Vimos que intentaste compartir tu teléfono, correo o redes en el chat. En ORGANICE todo se platica por aquí, antes y después de apartar, así tu pago y tu reserva quedan protegidos. Si se repite, podemos suspender tu cuenta.',
      'enlace', '/terminos'));
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'revisar_intentos_contacto', 'profiles', p_persona,
          jsonb_build_object('accion', p_accion, 'motivo', nota));
end;
$function$;

CREATE OR REPLACE FUNCTION private.revisar_textos_negocio()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  -- En el nombre solo teléfonos y correos: hay marcas que se llaman "Fiestas.mx" o "Insta Fiesta".
  if (tg_op = 'INSERT' or new.name is distinct from old.name)
     and private.contacto_en_perfil(new.name) && array['telefono', 'correo'] then
    raise exception 'El nombre de tu negocio no puede llevar teléfonos ni correos' using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.description is distinct from old.description)
     and cardinality(private.contacto_en_perfil(new.description)) > 0 then
    raise exception 'La descripción no puede llevar teléfonos, correos, enlaces ni redes. Los clientes te escriben por el chat'
      using errcode = '22023';
  end if;
  if (tg_op = 'INSERT' or new.history is distinct from old.history)
     and cardinality(private.contacto_en_perfil(new.history)) > 0 then
    raise exception 'Tu historia no puede llevar teléfonos, correos, enlaces ni redes. Los clientes te escriben por el chat'
      using errcode = '22023';
  end if;
  return new;
end;
$function$;
