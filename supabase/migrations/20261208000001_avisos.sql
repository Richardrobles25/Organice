-- Pieza 1.11 · Avisos masivos. El equipo manda un aviso a todos, a los proveedores, a los de una
-- categoría o a los clientes. Le llega a cada persona en Notificaciones (tipo `aviso`) y queda en la
-- bitácora con el texto y a cuántas personas les llegó. No les llega a las cuentas del equipo ni a
-- las cuentas suspendidas, bloqueadas o eliminadas.

-- ============================================================ Permiso
insert into public.role_permissions (role, permission, escritura)
values ('dueno', 'mandar_avisos', true), ('soporte', 'mandar_avisos', true);

-- ============================================================ Tabla
create table public.broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 3 and 80),
  body text not null check (length(trim(body)) between 10 and 500),
  link text check (link ~ '^/[^/]'),
  audience text not null check (audience in ('todos', 'proveedores', 'clientes', 'categoria')),
  category_id uuid references public.categories,
  sent_by uuid not null references public.profiles,
  recipients int not null default 0,
  created_at timestamptz not null default now(),
  check ((audience = 'categoria') = (category_id is not null))
);
comment on table public.broadcasts is
  'Avisos masivos del equipo. Cada uno crea una notificación `aviso` por persona.';

-- Sin permisos directos: se leen y se mandan solo con las funciones de abajo.
alter table public.broadcasts enable row level security;

-- ============================================================ A quién le llega
create function private.destinatarios_aviso(p_audiencia text, p_categoria uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select p.id
  from public.profiles p
  where p.status = 'activa'
    and not exists (select 1 from public.staff_members m where m.profile_id = p.id)
    and case p_audiencia
      when 'todos' then true
      when 'proveedores' then exists (
        select 1 from public.providers pr where pr.owner_id = p.id and pr.status = 'aprobado')
      when 'categoria' then exists (
        select 1 from public.providers pr join public.services s on s.provider_id = pr.id
        where pr.owner_id = p.id and pr.status = 'aprobado' and s.category_id = p_categoria)
      when 'clientes' then not exists (
        select 1 from public.providers pr where pr.owner_id = p.id)
      else false end
$$;

create function public.avisos_destinatarios(p_audiencia text, p_categoria uuid default null)
returns int language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('mandar_avisos');
  return (select count(*) from private.destinatarios_aviso(p_audiencia, p_categoria));
end;
$$;

create function public.mandar_aviso(
  p_titulo text, p_texto text, p_audiencia text, p_categoria uuid default null, p_enlace text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  nuevo uuid;
  personas int;
  enlace text := nullif(btrim(coalesce(p_enlace, '')), '');
begin
  perform private.exigir('mandar_avisos', true);
  if p_audiencia not in ('todos', 'proveedores', 'clientes', 'categoria') then
    raise exception 'Elige a quién le llega el aviso' using errcode = '22023';
  end if;
  if p_audiencia = 'categoria' and p_categoria is null then
    raise exception 'Elige la categoría' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_titulo, ''))) < 3 then
    raise exception 'Escribe el título del aviso' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_texto, ''))) < 10 then
    raise exception 'Escribe el texto del aviso' using errcode = '22023';
  end if;
  if enlace is not null and enlace !~ '^/[^/]' then
    raise exception 'El enlace debe ser una página de ORGANICE, como /proveedor/servicios'
      using errcode = '22023';
  end if;

  insert into public.broadcasts (title, body, link, audience, category_id, sent_by)
  values (btrim(p_titulo), btrim(p_texto), enlace, p_audiencia,
          case when p_audiencia = 'categoria' then p_categoria end, auth.uid())
  returning id into nuevo;

  insert into public.notifications (user_id, category, type, data)
  select d, 'sistema', 'aviso',
         jsonb_build_object('aviso', nuevo, 'titulo', btrim(p_titulo), 'texto', btrim(p_texto),
                            'enlace', enlace)
  from private.destinatarios_aviso(p_audiencia, p_categoria) d;
  get diagnostics personas = row_count;

  update public.broadcasts set recipients = personas where id = nuevo;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'mandar_aviso', 'broadcasts', nuevo,
          jsonb_build_object('titulo', btrim(p_titulo), 'para', p_audiencia, 'personas', personas));
  return jsonb_build_object('id', nuevo, 'personas', personas);
end;
$$;

create function public.avisos_lista()
returns table (id uuid, titulo text, texto text, enlace text, audiencia text, categoria text,
               mando text, personas int, creado timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('mandar_avisos');
  return query
    select b.id, b.title, b.body, b.link, b.audience, c.name,
           nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           b.recipients, b.created_at
    from public.broadcasts b
    left join public.categories c on c.id = b.category_id
    left join public.profiles p on p.id = b.sent_by
    order by b.created_at desc;
end;
$$;

revoke execute on function public.avisos_destinatarios(text, uuid),
  public.mandar_aviso(text, text, text, uuid, text), public.avisos_lista() from public, anon;
grant execute on function public.avisos_destinatarios(text, uuid),
  public.mandar_aviso(text, text, text, uuid, text), public.avisos_lista() to authenticated;
revoke execute on function private.destinatarios_aviso(text, uuid) from public, anon, authenticated;
