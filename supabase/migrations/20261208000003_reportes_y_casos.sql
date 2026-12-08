-- Pieza 1.11 · Reportes de usuarios y casos de soporte.
-- Reportes: cualquiera reporta un perfil, un negocio, un mensaje o una foto; Moderación los revisa,
-- decide con un motivo y le avisa a quien reportó. Los botones "Reportar" se ponen en cada pantalla
-- cuando exista (perfil público, chat, galería).
-- Casos: cada problema que llega por correo, WhatsApp, teléfono o la app es un caso con responsable,
-- plazo (24 h, o 4 h si es urgente), historial con notas internas y respuestas guardadas.

-- ============================================================ Permisos
insert into public.role_permissions (role, permission, escritura)
values ('dueno', 'atender_casos', true), ('soporte', 'atender_casos', true);

-- ============================================================ Reportes de usuarios
create table public.user_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles,
  target_type text not null check (target_type in ('perfil', 'negocio', 'mensaje', 'foto')),
  target_id uuid not null,
  reason text not null check (reason in ('acoso', 'fraude', 'ofensivo', 'falso', 'spam', 'otro')),
  details text check (length(details) <= 1000),
  status text not null default 'abierto' check (status in ('abierto', 'resuelto', 'descartado')),
  action text check (action in ('ninguna', 'advertencia')),
  resolution_note text check (length(resolution_note) <= 1000),
  handled_by uuid references public.profiles,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.user_reports is
  'Reportes de perfiles, negocios, mensajes y fotos. Se crean con reportar() y los revisa Moderación.';
create unique index user_reports_uno_abierto on public.user_reports (reporter_id, target_type, target_id)
  where status = 'abierto';
create index user_reports_estado on public.user_reports (status, created_at desc);
alter table public.user_reports enable row level security;

-- Quién es el dueño de lo reportado (para avisarle si se le advierte) y cómo se llama.
create function private.reporte_objetivo(p_tipo text, p_id uuid, out dueno uuid, out nombre text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_tipo = 'perfil' then
    select p.id, nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), '')
    into dueno, nombre from public.profiles p where p.id = p_id;
  elsif p_tipo = 'negocio' then
    select pr.owner_id, pr.name into dueno, nombre from public.providers pr where pr.id = p_id;
  elsif p_tipo = 'mensaje' then
    select m.sender_id, 'Mensaje de ' || coalesce(nullif(trim(coalesce(p.full_name, '') || ' ' ||
             coalesce(p.last_name, '')), ''), 'alguien')
    into dueno, nombre
    from public.messages m left join public.profiles p on p.id = m.sender_id where m.id = p_id;
  elsif p_tipo = 'foto' then
    select pr.owner_id, 'Foto de ' || pr.name into dueno, nombre
    from public.media md join public.providers pr on pr.id = md.provider_id where md.id = p_id;
  end if;
end;
$$;

create function public.reportar(p_tipo text, p_id uuid, p_motivo text, p_detalle text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  obj record;
  nuevo uuid;
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para reportar' using errcode = '42501';
  end if;
  if p_tipo not in ('perfil', 'negocio', 'mensaje', 'foto') then
    raise exception 'No se puede reportar eso' using errcode = '22023';
  end if;
  if p_motivo not in ('acoso', 'fraude', 'ofensivo', 'falso', 'spam', 'otro') then
    raise exception 'Elige el motivo del reporte' using errcode = '22023';
  end if;
  select * into obj from private.reporte_objetivo(p_tipo, p_id);
  if obj.dueno is null then
    raise exception 'No encontramos lo que quieres reportar' using errcode = '22023';
  end if;
  if obj.dueno = auth.uid() then
    raise exception 'No puedes reportar algo tuyo' using errcode = '22023';
  end if;
  if (select count(*) from public.user_reports
      where reporter_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Ya mandaste muchos reportes hoy. Inténtalo mañana.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_reports where reporter_id = auth.uid() and target_type = p_tipo
             and target_id = p_id and status = 'abierto') then
    raise exception 'Ya reportaste esto; lo estamos revisando' using errcode = '23505';
  end if;
  insert into public.user_reports (reporter_id, target_type, target_id, reason, details)
  values (auth.uid(), p_tipo, p_id, p_motivo, nullif(btrim(coalesce(p_detalle, '')), ''))
  returning id into nuevo;
  return nuevo;
end;
$$;

create function public.reportes_lista()
returns table (id uuid, tipo text, objetivo uuid, nombre text, motivo text, detalle text,
               estado text, accion text, nota text, reporto text, atendio text, llego timestamptz,
               resuelto timestamptz, contenido text, veces int)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('moderar');
  return query
    select r.id, r.target_type, r.target_id, o.nombre, r.reason, r.details, r.status, r.action,
           r.resolution_note,
           nullif(trim(coalesce(rp.full_name, '') || ' ' || coalesce(rp.last_name, '')), ''),
           nullif(trim(coalesce(h.full_name, '') || ' ' || coalesce(h.last_name, '')), ''),
           r.created_at, r.resolved_at,
           -- Solo lo reportado: el mensaje o la foto, nunca el resto de la conversación.
           case r.target_type
             when 'mensaje' then (select m.body from public.messages m where m.id = r.target_id)
             when 'foto' then (select md.url from public.media md where md.id = r.target_id)
           end,
           (select count(*)::int from public.user_reports x
            where x.target_type = r.target_type and x.target_id = r.target_id)
    from public.user_reports r
    cross join lateral private.reporte_objetivo(r.target_type, r.target_id) o
    left join public.profiles rp on rp.id = r.reporter_id
    left join public.profiles h on h.id = r.handled_by
    order by (r.status = 'abierto') desc, (r.reason in ('acoso', 'fraude')) desc, r.created_at desc;
end;
$$;

create function public.resolver_reporte(p_reporte uuid, p_estado text, p_accion text, p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r public.user_reports;
  obj record;
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  perform private.exigir('moderar');
  select * into r from public.user_reports where id = p_reporte for update;
  if r.id is null then
    raise exception 'No encontramos ese reporte' using errcode = '22023';
  end if;
  if r.status <> 'abierto' then
    raise exception 'Ese reporte ya se cerró' using errcode = '22023';
  end if;
  if p_estado not in ('resuelto', 'descartado') or p_accion not in ('ninguna', 'advertencia') then
    raise exception 'Elige qué hacer con el reporte' using errcode = '22023';
  end if;
  if nota is null or length(nota) < 5 then
    raise exception 'Escribe el motivo de la decisión' using errcode = '22023';
  end if;
  update public.user_reports
  set status = p_estado, action = p_accion, resolution_note = nota, handled_by = auth.uid(),
      resolved_at = now()
  where id = p_reporte;

  -- A quien reportó se le avisa que ya se revisó (sin decirle qué se hizo con la otra persona).
  insert into public.notifications (user_id, category, type, data)
  values (r.reporter_id, 'sistema', 'aviso', jsonb_build_object(
    'titulo', 'Revisamos tu reporte',
    'texto', 'Gracias por avisarnos. Ya revisamos lo que reportaste y tomamos las medidas necesarias.'));

  if p_accion = 'advertencia' then
    select * into obj from private.reporte_objetivo(r.target_type, r.target_id);
    insert into public.notifications (user_id, category, type, data)
    values (obj.dueno, 'sistema', 'aviso', jsonb_build_object(
      'titulo', 'Recibimos un reporte sobre tu cuenta',
      'texto', 'Revisamos un reporte y te pedimos seguir las reglas de ORGANICE. Si se repite, podemos suspender tu cuenta.',
      'enlace', '/terminos'));
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'resolver_reporte', 'user_reports', p_reporte,
          jsonb_build_object('estado', p_estado, 'accion', p_accion, 'motivo', nota));
end;
$$;

-- ============================================================ Casos de soporte
create sequence public.support_case_folio start 1001;

create table public.support_cases (
  id uuid primary key default gen_random_uuid(),
  folio int not null unique default nextval('public.support_case_folio'),
  profile_id uuid references public.profiles,
  contact text check (length(contact) <= 120),
  subject text not null check (length(trim(subject)) between 3 and 120),
  channel text not null check (channel in ('correo', 'whatsapp', 'telefono', 'app')),
  priority text not null default 'normal' check (priority in ('normal', 'urgente')),
  status text not null default 'abierto'
    check (status in ('abierto', 'esperando_cliente', 'resuelto')),
  assigned_to uuid references public.profiles,
  due_at timestamptz not null,
  created_by uuid not null references public.profiles,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (profile_id is not null or contact is not null)
);
comment on table public.support_cases is
  'Casos de soporte (buzón del equipo). Plazo: 24 h, o 4 h si es urgente.';
alter sequence public.support_case_folio owned by public.support_cases.folio;

create table public.support_case_events (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references public.support_cases on delete cascade,
  author_id uuid references public.profiles,
  kind text not null check (kind in ('creado', 'mensaje', 'nota', 'respuesta', 'estado', 'asignado')),
  body text check (length(body) <= 4000),
  created_at timestamptz not null default now()
);
create index support_case_events_caso on public.support_case_events (case_id, created_at);

create table public.saved_replies (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 3 and 80),
  body text not null check (length(trim(body)) between 10 and 4000),
  created_by uuid not null references public.profiles,
  created_at timestamptz not null default now()
);

-- Sin permisos directos: todo con las funciones de abajo.
alter table public.support_cases enable row level security;
alter table public.support_case_events enable row level security;
alter table public.saved_replies enable row level security;

create function private.nombre_de(p_cuenta uuid) returns text
language sql stable security definer set search_path = '' as $$
  select nullif(trim(coalesce(full_name, '') || ' ' || coalesce(last_name, '')), '')
  from public.profiles where id = p_cuenta
$$;

create function public.casos_lista()
returns table (id uuid, folio int, asunto text, persona text, contacto text, canal text,
               prioridad text, estado text, responsable uuid, responsable_nombre text,
               vence timestamptz, creado timestamptz, actualizado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  return query
    select c.id, c.folio, c.subject, private.nombre_de(c.profile_id),
           coalesce(c.contact, (select u.email::text from auth.users u where u.id = c.profile_id)),
           c.channel, c.priority, c.status, c.assigned_to, private.nombre_de(c.assigned_to),
           c.due_at, c.created_at, c.updated_at
    from public.support_cases c
    order by (c.status = 'resuelto'), c.due_at;
end;
$$;

create function public.caso_historial(p_caso uuid)
returns table (id uuid, tipo text, autor text, texto text, creado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  return query
    select e.id, e.kind, private.nombre_de(e.author_id), e.body, e.created_at
    from public.support_case_events e where e.case_id = p_caso order by e.created_at;
end;
$$;

create function public.crear_caso(p_correo text, p_asunto text, p_canal text, p_prioridad text,
                                  p_mensaje text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  correo text := lower(nullif(btrim(coalesce(p_correo, '')), ''));
  cuenta uuid;
  nuevo uuid;
begin
  perform private.exigir('atender_casos');
  if correo is null then
    raise exception 'Escribe el correo o el teléfono de la persona' using errcode = '22023';
  end if;
  if p_canal not in ('correo', 'whatsapp', 'telefono', 'app') or p_prioridad not in ('normal', 'urgente') then
    raise exception 'Elige el canal y la prioridad' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_asunto, ''))) < 3 then
    raise exception 'Escribe el asunto' using errcode = '22023';
  end if;
  select u.id into cuenta from auth.users u where lower(u.email) = correo;
  insert into public.support_cases (profile_id, contact, subject, channel, priority, due_at, created_by,
                                    assigned_to)
  values (cuenta, case when cuenta is null then correo end, btrim(p_asunto), p_canal, p_prioridad,
          now() + case p_prioridad when 'urgente' then interval '4 hours' else interval '24 hours' end,
          auth.uid(), null)
  returning id into nuevo;
  insert into public.support_case_events (case_id, author_id, kind, body)
  values (nuevo, auth.uid(), 'creado', null);
  if length(btrim(coalesce(p_mensaje, ''))) > 0 then
    insert into public.support_case_events (case_id, author_id, kind, body)
    values (nuevo, null, 'mensaje', btrim(p_mensaje));
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'crear_caso', 'support_cases', nuevo,
          jsonb_build_object('asunto', btrim(p_asunto), 'canal', p_canal, 'prioridad', p_prioridad));
  return nuevo;
end;
$$;

create function public.comentar_caso(p_caso uuid, p_tipo text, p_texto text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  c public.support_cases;
  texto text := nullif(btrim(coalesce(p_texto, '')), '');
begin
  perform private.exigir('atender_casos');
  select * into c from public.support_cases where id = p_caso for update;
  if c.id is null then
    raise exception 'No encontramos ese caso' using errcode = '22023';
  end if;
  if p_tipo not in ('nota', 'respuesta', 'mensaje') then
    raise exception 'Elige si es nota, respuesta o mensaje de la persona' using errcode = '22023';
  end if;
  if texto is null or length(texto) < 3 then
    raise exception 'Escribe el texto' using errcode = '22023';
  end if;
  insert into public.support_case_events (case_id, author_id, kind, body)
  values (p_caso, case when p_tipo = 'mensaje' then null else auth.uid() end, p_tipo, texto);
  update public.support_cases
  set status = case p_tipo when 'respuesta' then 'esperando_cliente'
                           when 'mensaje' then 'abierto' else status end,
      -- Si la persona vuelve a escribir, corre un plazo nuevo.
      due_at = case when p_tipo = 'mensaje'
                    then now() + case priority when 'urgente' then interval '4 hours' else interval '24 hours' end
                    else due_at end,
      assigned_to = coalesce(assigned_to, case when p_tipo = 'respuesta' then auth.uid() end),
      resolved_at = case when p_tipo = 'mensaje' then null else resolved_at end,
      updated_at = now()
  where id = p_caso;
  -- La respuesta le llega a la persona en Notificaciones si tiene cuenta. El correo se manda cuando
  -- exista la función de avisos (notify).
  if p_tipo = 'respuesta' and c.profile_id is not null then
    insert into public.notifications (user_id, category, type, data)
    values (c.profile_id, 'sistema', 'aviso', jsonb_build_object(
      'titulo', 'Respuesta de Soporte: ' || c.subject, 'texto', texto, 'caso', c.folio));
  end if;
end;
$$;

create function public.asignar_caso(p_caso uuid, p_persona uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  if p_persona is not null and not exists (
    select 1 from public.staff_members m join public.user_roles ur on ur.profile_id = m.profile_id
    where m.profile_id = p_persona and m.status = 'activo' and ur.role in ('dueno', 'soporte')) then
    raise exception 'Solo se asigna a alguien de Soporte o a un dueño' using errcode = '22023';
  end if;
  update public.support_cases set assigned_to = p_persona, updated_at = now() where id = p_caso;
  if not found then
    raise exception 'No encontramos ese caso' using errcode = '22023';
  end if;
  insert into public.support_case_events (case_id, author_id, kind, body)
  values (p_caso, auth.uid(), 'asignado', coalesce(private.nombre_de(p_persona), 'Sin asignar'));
end;
$$;

create function public.cambiar_estado_caso(p_caso uuid, p_estado text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  if p_estado not in ('abierto', 'esperando_cliente', 'resuelto') then
    raise exception 'Ese estado no existe' using errcode = '22023';
  end if;
  update public.support_cases
  set status = p_estado, updated_at = now(),
      resolved_at = case when p_estado = 'resuelto' then now() end
  where id = p_caso;
  if not found then
    raise exception 'No encontramos ese caso' using errcode = '22023';
  end if;
  insert into public.support_case_events (case_id, author_id, kind, body)
  values (p_caso, auth.uid(), 'estado', p_estado);
end;
$$;

-- Quién puede tomar casos (para "Asignar a").
create function public.casos_responsables()
returns table (id uuid, nombre text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  return query
    select distinct m.profile_id, private.nombre_de(m.profile_id)
    from public.staff_members m join public.user_roles ur on ur.profile_id = m.profile_id
    where m.status = 'activo' and ur.role in ('dueno', 'soporte')
    order by 2;
end;
$$;

create function public.respuestas_guardadas()
returns table (id uuid, titulo text, texto text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('atender_casos');
  return query select r.id, r.title, r.body from public.saved_replies r order by r.title;
end;
$$;

create function public.guardar_respuesta(p_titulo text, p_texto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  nueva uuid;
begin
  perform private.exigir('atender_casos');
  insert into public.saved_replies (title, body, created_by)
  values (btrim(p_titulo), btrim(p_texto), auth.uid())
  returning id into nueva;
  return nueva;
end;
$$;

insert into public.saved_replies (title, body, created_by)
select x.t, x.b, ur.profile_id
from (values
  ('Correo de confirmación', 'Hola, revisamos tu cuenta y te mandamos de nuevo el correo para confirmarla. Revisa tu bandeja y la carpeta de spam en unos minutos.'),
  ('Cambio de fecha', 'Hola, para cambiar la fecha de tu evento entra a Mis reservas, elige la reserva y usa "Cambiar fecha". El proveedor tiene que aceptarla.'),
  ('Reembolso en proceso', 'Hola, tu reembolso ya está en proceso. Según tu banco, se ve reflejado entre 5 y 10 días hábiles.')
) as x(t, b)
cross join lateral (select profile_id from public.user_roles where role = 'dueno' limit 1) ur;

revoke execute on function public.reportes_lista(), public.resolver_reporte(uuid, text, text, text),
  public.casos_lista(), public.caso_historial(uuid), public.crear_caso(text, text, text, text, text),
  public.comentar_caso(uuid, text, text), public.asignar_caso(uuid, uuid),
  public.cambiar_estado_caso(uuid, text), public.casos_responsables(), public.respuestas_guardadas(),
  public.guardar_respuesta(text, text), public.reportar(text, uuid, text, text) from public, anon;
grant execute on function public.reportes_lista(), public.resolver_reporte(uuid, text, text, text),
  public.casos_lista(), public.caso_historial(uuid), public.crear_caso(text, text, text, text, text),
  public.comentar_caso(uuid, text, text), public.asignar_caso(uuid, uuid),
  public.cambiar_estado_caso(uuid, text), public.casos_responsables(), public.respuestas_guardadas(),
  public.guardar_respuesta(text, text), public.reportar(text, uuid, text, text) to authenticated;
revoke execute on function private.reporte_objetivo(text, uuid), private.nombre_de(uuid)
  from public, anon, authenticated;
