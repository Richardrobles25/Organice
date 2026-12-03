-- Bloque B1 · RF-085: administración revisa negocios y permisos.
--
-- Negocio: aprobar (todos sus documentos quedan aprobados), pedir correcciones (se marcan los
-- documentos por corregir y se deja una nota) o rechazar (con nota). Permiso de un servicio:
-- aprobar o pedir corrección (con nota); al aprobar el último obligatorio, el servicio se publica
-- solo (disparador `provider_permits_publicar`). Cada decisión queda en `audit_logs` y le llega un
-- aviso al dueño. El aviso de "aprobado" ya lo manda `providers_aviso_aprobado`.

alter table public.providers add column review_note text;
comment on column public.providers.review_note is
  'Nota de administración al pedir correcciones o rechazar la solicitud; la ve el dueño en su solicitud.';
-- Sin grant: el dueño la lee con mi_negocio().

-- mi_negocio devuelve también la nota de la revisión.
drop function public.mi_negocio();
create function public.mi_negocio()
returns table (id uuid, name text, slug text, description text, state text, municipality text,
  colonia text, time_zone text, status text, submitted_at timestamptz, categorias text[],
  whatsapp text, person_type text, review_note text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name, p.slug, p.description, p.state, p.municipality, p.colonia, p.time_zone,
         p.status, p.submitted_at,
         coalesce((select array_agg(c.slug order by c.slug) from public.provider_categories pc
                   join public.categories c on c.id = pc.category_id
                   where pc.provider_id = p.id), '{}'),
         pc.whatsapp, p.person_type,
         case when p.status in ('falta_info', 'rechazado') then p.review_note end
  from public.providers p
  left join public.provider_contacts pc on pc.provider_id = p.id
  where p.owner_id = (select auth.uid())
  order by p.created_at
  limit 1
$$;
revoke execute on function public.mi_negocio() from public, anon;
grant execute on function public.mi_negocio() to authenticated;

-- Solicitudes de negocio: las enviadas que esperan revisión y las que esperan correcciones.
create function public.admin_solicitudes()
returns table (id uuid, nombre text, tipo_persona text, municipio text, estado text, status text,
  enviado timestamptz, dueno text, correo text, documentos int, categorias text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  return query
    select p.id, p.name, p.person_type, p.municipality, p.state, p.status, p.submitted_at,
           trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')), u.email::text,
           (select count(*)::int from public.provider_documents d where d.provider_id = p.id),
           coalesce((select array_agg(c.slug order by c.slug) from public.provider_categories pc
                     join public.categories c on c.id = pc.category_id
                     where pc.provider_id = p.id), '{}')
    from public.providers p
    left join public.profiles pr on pr.id = p.owner_id
    left join auth.users u on u.id = p.owner_id
    where p.submitted_at is not null and p.status in ('pendiente', 'falta_info')
    order by (p.status = 'pendiente') desc, p.submitted_at;
end;
$$;

-- Todo lo que administración necesita para revisar un negocio: datos, documentos y servicios con
-- sus permisos.
create function public.admin_negocio(p_negocio uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'id', p.id, 'nombre', p.name, 'descripcion', p.description, 'tipo_persona', p.person_type,
    'municipio', p.municipality, 'estado', p.state, 'status', p.status, 'enviado', p.submitted_at,
    'nota', p.review_note, 'creado', p.created_at,
    'dueno', trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')),
    'correo', u.email, 'whatsapp', pc.whatsapp,
    'categorias', coalesce((select jsonb_agg(c.slug order by c.slug) from public.provider_categories x
                             join public.categories c on c.id = x.category_id
                             where x.provider_id = p.id), '[]'::jsonb),
    'documentos', coalesce((select jsonb_agg(jsonb_build_object(
                     'id', d.id, 'tipo', d.type, 'ruta', d.file_path, 'nombre', d.file_name,
                     'tamano', d.size_bytes, 'status', d.status, 'subido', d.updated_at)
                     order by d.created_at)
                   from public.provider_documents d where d.provider_id = p.id), '[]'::jsonb),
    'servicios', coalesce((select jsonb_agg(jsonb_build_object(
                     'id', s.id, 'nombre', s.name, 'categoria', c.slug, 'lugar', s.place,
                     'estado', case when s.active then 'publicado'
                                    when s.publish_requested then 'en_revision' else 'borrador' end)
                     order by s.created_at)
                   from public.services s join public.categories c on c.id = s.category_id
                   where s.provider_id = p.id), '[]'::jsonb),
    'permisos', coalesce((select jsonb_agg(jsonb_build_object(
                     'id', pp.id, 'requisito', rq.name, 'emisor', rq.issuer, 'obligatorio', rq.required,
                     'lugar', nullif(pp.place, ''), 'ruta', pp.file_path, 'nombre', pp.file_name,
                     'status', pp.status, 'nota', pp.notes, 'subido', pp.updated_at)
                     order by pp.created_at)
                   from public.provider_permits pp
                   join public.permit_requirements rq on rq.id = pp.requirement_id
                   where pp.provider_id = p.id), '[]'::jsonb))
  into r
  from public.providers p
  left join public.profiles pr on pr.id = p.owner_id
  left join auth.users u on u.id = p.owner_id
  left join public.provider_contacts pc on pc.provider_id = p.id
  where p.id = p_negocio;
  if r is null then
    raise exception 'No existe ese negocio' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

-- Decide una solicitud de negocio.
--   p_decision: 'aprobado' | 'falta_info' | 'rechazado'
--   p_documentos (para 'falta_info'): { "<id del documento>": "aprobado" | "rechazado" }
create function public.admin_revisar_negocio(p_negocio uuid, p_decision text, p_nota text,
  p_documentos jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  antes public.providers;
  nota text := nullif(trim(coalesce(p_nota, '')), '');
  doc record;
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  if p_decision not in ('aprobado', 'falta_info', 'rechazado') then
    raise exception 'Decisión no válida' using errcode = '22023';
  end if;
  select * into antes from public.providers where id = p_negocio for update;
  if not found then
    raise exception 'No existe ese negocio' using errcode = 'P0002';
  end if;
  if antes.submitted_at is null then
    raise exception 'Este negocio todavía no envía su solicitud' using errcode = '22023';
  end if;
  if p_decision <> 'aprobado' and (nota is null or length(nota) < 5) then
    raise exception 'Escribe qué tiene que corregir (o por qué se rechaza)' using errcode = '22023';
  end if;

  if p_decision = 'aprobado' then
    update public.provider_documents set status = 'aprobado', reviewed_by = yo
    where provider_id = p_negocio;
    update public.providers
    set status = 'aprobado', verified_at = now(), review_note = null
    where id = p_negocio;
  elsif p_decision = 'falta_info' then
    for doc in select d.id from public.provider_documents d where d.provider_id = p_negocio loop
      update public.provider_documents
      set status = case when p_documentos ->> doc.id::text = 'rechazado' then 'rechazado' else 'aprobado' end,
          reviewed_by = yo
      where id = doc.id;
    end loop;
    if not exists (select 1 from public.provider_documents
                   where provider_id = p_negocio and status = 'rechazado')
       and nota is null then
      raise exception 'Marca qué documento corregir o explica qué falta' using errcode = '22023';
    end if;
    update public.providers set status = 'falta_info', review_note = nota where id = p_negocio;
    insert into public.notifications (user_id, category, type, data)
    values (antes.owner_id, 'sistema', 'negocio_correcciones',
            jsonb_build_object('negocio', antes.name, 'proveedor', p_negocio, 'nota', nota,
                               'enlace', '/proveedor/registro/revision'));
  else
    update public.providers set status = 'rechazado', review_note = nota where id = p_negocio;
    insert into public.notifications (user_id, category, type, data)
    values (antes.owner_id, 'sistema', 'negocio_rechazado',
            jsonb_build_object('negocio', antes.name, 'proveedor', p_negocio, 'nota', nota,
                               'enlace', '/proveedor/registro/revision'));
  end if;

  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (yo, 'revisar_negocio', 'providers', p_negocio,
          jsonb_build_object('status', antes.status),
          jsonb_build_object('status', p_decision, 'nota', nota, 'documentos', p_documentos));
end;
$$;

-- Permisos de servicios que esperan revisión (o todos los de un estado).
create function public.admin_permisos(p_estado text default 'en_revision')
returns table (id uuid, negocio uuid, nombre_negocio text, requisito text, emisor text,
  obligatorio boolean, categoria text, lugar text, ruta text, archivo text, status text,
  nota text, subido timestamptz, servicios text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  return query
    select pp.id, p.id, p.name, rq.name, rq.issuer, rq.required, c.slug, nullif(pp.place, ''),
           pp.file_path, pp.file_name, pp.status, pp.notes, pp.updated_at,
           (select string_agg(s.name, ', ' order by s.name) from public.services s
            where s.provider_id = p.id and s.category_id = rq.category_id
              and (not rq.per_location or s.place = pp.place))
    from public.provider_permits pp
    join public.providers p on p.id = pp.provider_id
    join public.permit_requirements rq on rq.id = pp.requirement_id
    join public.categories c on c.id = rq.category_id
    where p_estado is null or pp.status = p_estado
    order by pp.updated_at;
end;
$$;

-- Decide un permiso: 'aprobado' o 'correcciones' (con nota).
create function public.admin_revisar_permiso(p_permiso uuid, p_decision text, p_nota text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  antes public.provider_permits;
  dueno uuid;
  requisito text;
  nota text := nullif(trim(coalesce(p_nota, '')), '');
begin
  if not private.is_admin() then
    raise exception 'Solo administración' using errcode = '42501';
  end if;
  if p_decision not in ('aprobado', 'correcciones') then
    raise exception 'Decisión no válida' using errcode = '22023';
  end if;
  if p_decision = 'correcciones' and (nota is null or length(nota) < 5) then
    raise exception 'Escribe qué tiene que corregir' using errcode = '22023';
  end if;
  select * into antes from public.provider_permits where id = p_permiso for update;
  if not found then
    raise exception 'No existe ese permiso' using errcode = 'P0002';
  end if;
  select p.owner_id into dueno from public.providers p where p.id = antes.provider_id;
  select rq.name into requisito from public.permit_requirements rq where rq.id = antes.requirement_id;

  -- Al aprobar el último obligatorio, `provider_permits_publicar` publica los servicios que lo esperaban.
  update public.provider_permits
  set status = p_decision, notes = case when p_decision = 'aprobado' then null else nota end,
      reviewed_by = yo, reviewed_at = now()
  where id = p_permiso;

  insert into public.notifications (user_id, category, type, data)
  values (dueno, 'sistema',
          case when p_decision = 'aprobado' then 'permiso_aprobado' else 'permiso_correcciones' end,
          jsonb_build_object('permiso', requisito, 'nota', nota, 'enlace', '/proveedor/servicios'));

  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values (yo, 'revisar_permiso', 'provider_permits', p_permiso,
          jsonb_build_object('status', antes.status),
          jsonb_build_object('status', p_decision, 'nota', nota));
end;
$$;

revoke execute on function public.admin_solicitudes(), public.admin_negocio(uuid),
  public.admin_revisar_negocio(uuid, text, text, jsonb), public.admin_permisos(text),
  public.admin_revisar_permiso(uuid, text, text) from public, anon;
grant execute on function public.admin_solicitudes(), public.admin_negocio(uuid),
  public.admin_revisar_negocio(uuid, text, text, jsonb), public.admin_permisos(text),
  public.admin_revisar_permiso(uuid, text, text) to authenticated;
