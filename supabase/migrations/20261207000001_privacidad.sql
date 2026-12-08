-- Pieza 1.11 · RF-109 · Solicitudes de privacidad (derechos ARCO). La persona pide acceso, corrección,
-- borrado u oposición de sus datos; Soporte y los dueños la atienden dentro del plazo de la ley
-- (20 días hábiles) desde el panel. Todo queda en la bitácora.

-- ============================================================ Permiso
insert into public.role_permissions (role, permission, escritura)
values ('dueno', 'atender_privacidad', true), ('soporte', 'atender_privacidad', true);

-- ============================================================ Columnas
alter table public.privacy_requests
  add column details text check (length(details) <= 1000),
  add column due_on date,
  add column response text check (length(response) <= 2000),
  add column handled_by uuid references public.profiles;

comment on column public.privacy_requests.details is 'Lo que escribió la persona al pedirla.';
comment on column public.privacy_requests.due_on is 'Último día para responder: 20 días hábiles (sin sábados ni domingos).';
comment on column public.privacy_requests.response is 'La respuesta que se le mandó.';

-- La persona también puede explicar qué pide.
grant insert (details) on public.privacy_requests to authenticated;

-- Suma días hábiles (lunes a viernes). Los días festivos se agregan cuando haya una tabla de ellos.
create function private.sumar_dias_habiles(p_desde date, p_dias int) returns date
language plpgsql immutable set search_path = '' as $$
declare
  d date := p_desde;
  n int := 0;
begin
  while n < p_dias loop
    d := d + 1;
    if extract(isodow from d) < 6 then
      n := n + 1;
    end if;
  end loop;
  return d;
end;
$$;

create function private.plazo_privacidad() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.due_on := private.sumar_dias_habiles((new.created_at at time zone 'America/Mexico_City')::date, 20);
  return new;
end;
$$;

create trigger privacy_requests_plazo before insert on public.privacy_requests
  for each row execute function private.plazo_privacidad();

update public.privacy_requests
set due_on = private.sumar_dias_habiles((created_at at time zone 'America/Mexico_City')::date, 20)
where due_on is null;
alter table public.privacy_requests alter column due_on set not null;

-- ============================================================ Lista y detalle
create function public.privacidad_lista()
returns table (id uuid, cuenta uuid, nombre text, correo text, tipo text, estado text, detalle text,
  llego timestamptz, vence date, respuesta text, atendio text, resuelta timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('atender_privacidad');
  return query
    select r.id, r.profile_id,
           nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           u.email::text, r.type, r.status, r.details, r.created_at, r.due_on, r.response,
           nullif(trim(coalesce(a.full_name, '') || ' ' || coalesce(a.last_name, '')), ''),
           r.resolved_at
    from public.privacy_requests r
    join public.profiles p on p.id = r.profile_id
    left join auth.users u on u.id = r.profile_id
    left join public.profiles a on a.id = r.handled_by
    order by (r.status in ('abierta', 'en_proceso')) desc, r.due_on, r.created_at;
end;
$$;

-- Lo que impide borrar la cuenta de alguien, en palabras para el equipo (vacío si nada).
create function private.impedimentos_borrado(p_cuenta uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when exists (select 1 from public.staff_members where profile_id = p_cuenta)
      then 'Es una cuenta del equipo de ORGANICE.' end,
    case when exists (select 1 from public.providers where owner_id = p_cuenta)
      then 'Es dueña de un negocio: primero se da de baja el negocio.' end,
    case when exists (
      select 1 from public.bookings b
      where b.user_id = p_cuenta
        and b.status in ('esperando_pago', 'confirmada', 'anticipo_pagado', 'pagada')
        and upper(b.during) > now())
      then 'Tiene reservas por venir: se cancelan con su reembolso o se espera a que pase el evento.' end
  ], null)
$$;

-- Resumen de los datos de la persona para atender la solicitud (y para "Acceso", el archivo completo).
create function public.privacidad_datos(p_solicitud uuid, p_completo boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  cuenta uuid;
  datos jsonb;
begin
  perform private.exigir('atender_privacidad');
  select profile_id into cuenta from public.privacy_requests where id = p_solicitud;
  if cuenta is null then
    raise exception 'No existe esa solicitud' using errcode = 'P0002';
  end if;

  datos := jsonb_build_object(
    'perfil', (select jsonb_build_object('nombre', p.full_name, 'apellido', p.last_name,
                 'telefono', p.phone, 'nacimiento', p.birth_date, 'estado', p.status,
                 'desde', p.created_at)
               from public.profiles p where p.id = cuenta),
    'correo', (select email from auth.users where id = cuenta),
    'conteos', jsonb_build_object(
      'eventos', (select count(*) from public.events where user_id = cuenta),
      'reservas', (select count(*) from public.bookings where user_id = cuenta),
      'favoritos', (select count(*) from public.favorites where user_id = cuenta),
      'consentimientos', (select count(*) from public.consents where profile_id = cuenta)),
    'promociones', not exists (
      select 1 from public.notification_preferences
      where user_id = cuenta and category = 'promociones' and not enabled),
    'impedimentos', to_jsonb(private.impedimentos_borrado(cuenta)));

  if p_completo then
    datos := datos || jsonb_build_object(
      'eventos', coalesce((select jsonb_agg(to_jsonb(e) - 'user_id') from public.events e
                           where e.user_id = cuenta), '[]'),
      'reservas', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'estado', b.status,
                              'fecha', lower(b.during), 'total', b.total, 'creada', b.created_at))
                            from public.bookings b where b.user_id = cuenta), '[]'),
      'favoritos', coalesce((select jsonb_agg(jsonb_build_object('negocio', pr.name,
                               'desde', f.created_at))
                             from public.favorites f join public.providers pr on pr.id = f.provider_id
                             where f.user_id = cuenta), '[]'),
      'consentimientos', coalesce((select jsonb_agg(to_jsonb(c) - 'profile_id') from public.consents c
                                   where c.profile_id = cuenta), '[]'),
      'solicitudes_de_privacidad', coalesce((select jsonb_agg(jsonb_build_object('tipo', r.type,
                                     'estado', r.status, 'fecha', r.created_at))
                                   from public.privacy_requests r where r.profile_id = cuenta), '[]'));
    insert into public.audit_logs (actor_id, action, entity, entity_id)
    values (auth.uid(), 'privacidad_exportar', 'privacy_requests', p_solicitud);
  end if;
  return datos;
end;
$$;

-- ============================================================ Atender
create function private.solicitud_abierta(p_solicitud uuid) returns public.privacy_requests
language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
begin
  select * into r from public.privacy_requests where id = p_solicitud for update;
  if not found then
    raise exception 'No existe esa solicitud' using errcode = 'P0002';
  end if;
  if r.status not in ('abierta', 'en_proceso') then
    raise exception 'Esa solicitud ya está cerrada' using errcode = '22023';
  end if;
  return r;
end;
$$;

create function public.privacidad_en_proceso(p_solicitud uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('atender_privacidad');
  perform private.solicitud_abierta(p_solicitud);
  update public.privacy_requests set status = 'en_proceso', handled_by = auth.uid()
  where id = p_solicitud;
  insert into public.audit_logs (actor_id, action, entity, entity_id)
  values (auth.uid(), 'privacidad_en_proceso', 'privacy_requests', p_solicitud);
end;
$$;

-- Corrige nombre, apellido o teléfono (Rectificación).
create function public.privacidad_corregir(p_solicitud uuid, p_nombre text, p_apellido text,
  p_telefono text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
  antes public.profiles;
begin
  perform private.exigir('atender_privacidad', true);
  r := private.solicitud_abierta(p_solicitud);
  if length(trim(coalesce(p_nombre, ''))) < 2 then
    raise exception 'Escribe el nombre' using errcode = '22023';
  end if;
  select * into antes from public.profiles where id = r.profile_id;
  update public.profiles
  set full_name = trim(p_nombre), last_name = nullif(trim(coalesce(p_apellido, '')), ''),
      phone = nullif(trim(coalesce(p_telefono, '')), ''),
      phone_verified_at = case when phone is distinct from nullif(trim(coalesce(p_telefono, '')), '')
                               then null else phone_verified_at end
  where id = r.profile_id;
  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), 'privacidad_corregir', 'profiles', r.profile_id,
          jsonb_build_object('nombre', antes.full_name, 'apellido', antes.last_name, 'telefono', antes.phone),
          jsonb_build_object('nombre', trim(p_nombre), 'apellido', p_apellido, 'telefono', p_telefono,
                             'solicitud', p_solicitud));
end;
$$;

-- Apaga las promociones por todos los canales (Oposición).
create function public.privacidad_sin_promociones(p_solicitud uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
begin
  perform private.exigir('atender_privacidad', true);
  r := private.solicitud_abierta(p_solicitud);
  insert into public.notification_preferences (user_id, category, channel, enabled)
  select r.profile_id, 'promociones', c, false from unnest(array['email', 'push', 'sms', 'whatsapp']) c
  on conflict (user_id, category, channel) do update set enabled = false;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'privacidad_sin_promociones', 'profiles', r.profile_id,
          jsonb_build_object('solicitud', p_solicitud));
end;
$$;

-- Borra los datos personales de una cuenta y la cierra (Cancelación). Lo que pide la ley fiscal
-- (reservas, pagos, facturas) se conserva, pero ya sin nombre. No se puede deshacer.
create function private.anonimizar_cuenta(p_cuenta uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  motivos text[] := private.impedimentos_borrado(p_cuenta);
begin
  if cardinality(motivos) > 0 then
    raise exception '%', array_to_string(motivos, ' ') using errcode = '22023';
  end if;

  update public.profiles
  set full_name = 'Cliente eliminado', last_name = null, phone = null, phone_verified_at = null,
      avatar_url = null, birth_date = null, favorite_event_type = null, status = 'eliminada'
  where id = p_cuenta;

  delete from public.favorites where user_id = p_cuenta;
  delete from public.favorite_shares where user_id = p_cuenta;
  delete from public.notifications where user_id = p_cuenta;
  delete from public.push_subscriptions where user_id = p_cuenta;
  delete from public.visit_questions where user_id = p_cuenta;
  -- Eventos sin reservas, cotizaciones ni chats (con sus invitados, tareas e invitaciones).
  delete from public.events e
  where e.user_id = p_cuenta
    and not exists (select 1 from public.bookings b where b.event_id = e.id)
    and not exists (select 1 from public.quote_requests q where q.event_id = e.id)
    and not exists (select 1 from public.conversations c where c.event_id = e.id);
  update public.events set name = 'Evento', budget = null where user_id = p_cuenta;

  -- La cuenta ya no puede entrar y su correo queda libre.
  update auth.users
  set email = 'eliminada+' || p_cuenta || '@organice.invalid', phone = null,
      raw_user_meta_data = '{}'::jsonb, banned_until = 'infinity'
  where id = p_cuenta;
  delete from auth.identities where user_id = p_cuenta;
  delete from auth.mfa_factors where user_id = p_cuenta;
  delete from auth.sessions where user_id = p_cuenta;
end;
$$;

create function public.privacidad_borrar(p_solicitud uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.privacy_requests;
begin
  perform private.exigir('atender_privacidad', true);
  r := private.solicitud_abierta(p_solicitud);
  if r.type not in ('cancelacion', 'eliminacion') then
    raise exception 'Solo una solicitud de cancelación borra la cuenta' using errcode = '22023';
  end if;
  perform private.anonimizar_cuenta(r.profile_id);
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'privacidad_borrar', 'profiles', r.profile_id,
          jsonb_build_object('solicitud', p_solicitud));
end;
$$;

-- Cierra la solicitud con su respuesta (la app le manda el correo).
create function public.privacidad_cerrar(p_solicitud uuid, p_estado text, p_respuesta text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('atender_privacidad', true);
  perform private.solicitud_abierta(p_solicitud);
  if p_estado not in ('resuelta', 'rechazada') then
    raise exception 'Estado no válido' using errcode = '22023';
  end if;
  if length(trim(coalesce(p_respuesta, ''))) < 10 then
    raise exception 'Escribe la respuesta para la persona' using errcode = '22023';
  end if;
  update public.privacy_requests
  set status = p_estado, response = trim(p_respuesta), handled_by = auth.uid(), resolved_at = now()
  where id = p_solicitud;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'privacidad_' || case p_estado when 'resuelta' then 'resolver' else 'rechazar' end,
          'privacy_requests', p_solicitud, jsonb_build_object('respuesta', trim(p_respuesta)));
end;
$$;

revoke execute on function public.privacidad_lista(), public.privacidad_datos(uuid, boolean),
  public.privacidad_en_proceso(uuid), public.privacidad_corregir(uuid, text, text, text),
  public.privacidad_sin_promociones(uuid), public.privacidad_borrar(uuid),
  public.privacidad_cerrar(uuid, text, text) from public, anon;
grant execute on function public.privacidad_lista(), public.privacidad_datos(uuid, boolean),
  public.privacidad_en_proceso(uuid), public.privacidad_corregir(uuid, text, text, text),
  public.privacidad_sin_promociones(uuid), public.privacidad_borrar(uuid),
  public.privacidad_cerrar(uuid, text, text) to authenticated;
revoke execute on function private.anonimizar_cuenta(uuid), private.impedimentos_borrado(uuid),
  private.solicitud_abierta(uuid) from public, anon, authenticated;
