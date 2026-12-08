-- Pieza 1.11 · Notas internas y salud del negocio en el panel del equipo.
-- Notas: lo que el equipo quiere recordar de un negocio o de una persona ("ya se le advirtió el…").
-- Solo las ve el equipo y no se editan ni se borran, para que digan siempre quién escribió qué.
-- Salud: los números con que se ordena a un proveedor en la búsqueda (cancelaciones, respuesta,
-- calificación, quejas y multas). Nunca se publican.

-- ============================================================ Notas internas
create table public.internal_notes (
  id uuid primary key default gen_random_uuid(),
  entity text not null check (entity in ('provider', 'profile')),
  entity_id uuid not null,
  author_id uuid not null references public.profiles,
  body text not null check (length(trim(body)) between 3 and 1000),
  created_at timestamptz not null default now()
);
comment on table public.internal_notes is
  'Notas del equipo sobre un negocio o una persona. Solo el equipo; no se editan ni se borran.';
create index internal_notes_entity on public.internal_notes (entity, entity_id, created_at desc);

-- Sin permisos directos: se leen y se escriben solo con las funciones de abajo.
alter table public.internal_notes enable row level security;

-- Qué permiso pide cada tipo de nota.
create function private.puede_notas(p_entidad text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_entidad
    when 'provider' then private.tiene_permiso('aprobar_negocios') or private.tiene_permiso('ver_dinero')
    when 'profile' then private.tiene_permiso('atender_clientes') or private.tiene_permiso('ver_dinero')
    else false end
$$;

create function public.notas_internas(p_entidad text, p_id uuid)
returns table (id uuid, autor text, roles text[], texto text, creada timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.puede_notas(p_entidad) then
    perform private.exigir('aprobar_negocios');
  end if;
  return query
    select n.id,
           nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           array(select ur.role from public.user_roles ur
                 where ur.profile_id = n.author_id and ur.role in ('dueno', 'soporte', 'finanzas')
                 order by ur.role),
           n.body, n.created_at
    from public.internal_notes n
    left join public.profiles p on p.id = n.author_id
    where n.entity = p_entidad and n.entity_id = p_id
    order by n.created_at desc;
end;
$$;

create function public.agregar_nota(p_entidad text, p_id uuid, p_texto text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  nueva uuid;
begin
  if not private.puede_notas(p_entidad) then
    perform private.exigir('aprobar_negocios');
  end if;
  if length(trim(coalesce(p_texto, ''))) < 3 then
    raise exception 'Escribe la nota' using errcode = '22023';
  end if;
  insert into public.internal_notes (entity, entity_id, author_id, body)
  values (p_entidad, p_id, auth.uid(), trim(p_texto))
  returning id into nueva;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'agregar_nota', case p_entidad when 'provider' then 'providers' else 'profiles' end,
          p_id, jsonb_build_object('nota', trim(p_texto)));
  return nueva;
end;
$$;

-- ============================================================ Salud del negocio
-- Límites con que se marca un negocio (se cambian en Configuración · Límites).
insert into public.app_settings (key, value)
values ('limites', '{"reembolso_dueno": 5000, "multa_dueno": 3000, "cancelacion_proveedor": 0.10, "respuesta_horas": 24}')
on conflict (key) do nothing;

create function public.negocio_salud(p_negocio uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  limites jsonb := coalesce((select value from public.app_settings where key = 'limites'), '{}');
  reservas int;
  canceladas int;
  calif numeric;
  resenas int;
  respuesta numeric;
  quejas int;
  multas int;
  tasa numeric;
begin
  if not (private.tiene_permiso('aprobar_negocios') or private.tiene_permiso('ver_dinero')) then
    perform private.exigir('aprobar_negocios');
  end if;

  select count(*) filter (where b.status <> 'expirada'),
         count(*) filter (where b.status = 'cancelada' and b.cancelled_by = 'proveedor')
  into reservas, canceladas
  from public.bookings b where b.provider_id = p_negocio;

  select round(avg(r.rating)::numeric, 1), count(*) into calif, resenas
  from public.reviews r join public.bookings b on b.id = r.booking_id
  where b.provider_id = p_negocio and r.published_at is not null;

  -- Horas entre un mensaje del cliente y la primera respuesta del proveedor.
  select round(avg(extract(epoch from (resp.created_at - m.created_at)) / 3600)::numeric, 1)
  into respuesta
  from public.conversations c
  join public.providers pr on pr.id = c.provider_id
  join public.messages m on m.conversation_id = c.id and m.sender_id = c.user_id
  cross join lateral (
    select r.created_at from public.messages r
    where r.conversation_id = c.id and r.sender_id = pr.owner_id and r.created_at > m.created_at
    order by r.created_at limit 1) resp
  where c.provider_id = p_negocio;

  select count(*) into quejas
  from public.disputes d join public.bookings b on b.id = d.booking_id
  where b.provider_id = p_negocio;

  select count(*) into multas from public.provider_penalties where provider_id = p_negocio;

  tasa := case when reservas > 0 then round(canceladas::numeric / reservas, 3) end;
  return jsonb_build_object(
    'reservas', reservas, 'canceladas', canceladas, 'tasa_cancelacion', tasa,
    'calificacion', calif, 'resenas', resenas, 'respuesta_horas', respuesta,
    'quejas', quejas, 'multas', multas,
    'limite_cancelacion', (limites ->> 'cancelacion_proveedor')::numeric,
    'limite_respuesta_horas', (limites ->> 'respuesta_horas')::numeric);
end;
$$;

revoke execute on function public.notas_internas(text, uuid), public.agregar_nota(text, uuid, text),
  public.negocio_salud(uuid) from public, anon;
grant execute on function public.notas_internas(text, uuid), public.agregar_nota(text, uuid, text),
  public.negocio_salud(uuid) to authenticated;
revoke execute on function private.puede_notas(text) from public, anon;
grant execute on function private.puede_notas(text) to authenticated;
