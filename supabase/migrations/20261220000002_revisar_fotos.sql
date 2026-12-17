-- RF-094 · El equipo revisa las fotos que suben los proveedores. El cliente solo ve las aprobadas
-- (reglas de acceso de `media`), y hasta ahora no había cómo aprobarlas.

alter table public.media add column moderation_note text;
comment on column public.media.moderation_note is 'Por qué no se aprobó la foto; lo lee el proveedor.';

-- Una foto aprobada no se puede cambiar por otra: la app nunca cambia la dirección de una foto
-- (quita una y sube otra), así que se retira ese permiso…
revoke update (url, type) on public.media from authenticated;

-- …ni el archivo que ya está en uso en una foto.
create function private.foto_en_uso(p_ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.media m
    where m.provider_id::text = split_part(p_ruta, '/', 2)
      and right(m.url, length(p_ruta) + 1) = '/' || p_ruta
  )
$$;
revoke execute on function private.foto_en_uso(text) from public, anon;
grant execute on function private.foto_en_uso(text) to authenticated;

alter policy publico_subir on storage.objects
  with check (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name))
    and not private.foto_en_uso(name));
alter policy publico_cambiar on storage.objects
  using (bucket_id = 'publico' and private.carpeta_de_mi_cuenta(name))
  with check (bucket_id = 'publico' and private.carpeta_de_mi_cuenta(name));

-- Las que esperan revisión, de negocios aprobados: las de servicios publicados o por publicar y el
-- logo y la portada del negocio. La más antigua primero.
create function public.admin_fotos()
returns table (id uuid, url text, seccion text, principal boolean, subida timestamptz,
               negocio uuid, nombre_negocio text, servicio uuid, nombre_servicio text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('moderar');
  return query
    select m.id, m.url, m.section, m.is_main, m.created_at, p.id, p.name, s.id, s.name
    from public.media m
    join public.providers p on p.id = m.provider_id and p.status = 'aprobado'
    left join public.services s on s.id = m.service_id
    where m.type = 'foto' and m.moderation_status = 'pendiente'
      and (m.service_id is null or s.active or s.publish_requested)
    order by m.created_at, m.id;
end;
$$;

-- Aprueba o rechaza varias fotos de un mismo negocio. Al proveedor le llega un solo aviso.
create function public.admin_revisar_fotos(p_fotos uuid[], p_decision text, p_nota text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
  cuantas int;
  negocio uuid;
  dueno uuid;
  servicio uuid;
  lugar text;
begin
  perform private.exigir('moderar');
  if p_decision is null or p_decision not in ('aprobado', 'rechazado') then
    raise exception 'Decisión no válida' using errcode = '22023';
  end if;
  if p_decision = 'rechazado' and (nota is null or length(nota) < 5) then
    raise exception 'Escribe por qué no se aprueba' using errcode = '22023';
  end if;
  perform 1 from public.media where id = any(p_fotos) order by id for update;
  select count(*), min(m.provider_id::text)::uuid, min(m.service_id::text)::uuid
    into cuantas, negocio, servicio
    from public.media m where m.id = any(p_fotos);
  if cuantas = 0 or cuantas <> cardinality(p_fotos) then
    raise exception 'El proveedor quitó alguna de esas fotos. Recarga la página.' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.media m where m.id = any(p_fotos)
             and (m.provider_id <> negocio or m.service_id is distinct from servicio)) then
    raise exception 'Revisa las fotos de un servicio a la vez' using errcode = '22023';
  end if;

  update public.media set moderation_status = p_decision,
         moderation_note = case when p_decision = 'rechazado' then nota end
   where id = any(p_fotos);

  select p.owner_id, coalesce(s.name, p.name) into dueno, lugar
    from public.providers p left join public.services s on s.id = servicio
   where p.id = negocio;
  insert into public.notifications (user_id, category, type, data)
  values (dueno, 'sistema',
    case when p_decision = 'aprobado' then 'fotos_aprobadas' else 'fotos_rechazadas' end,
    jsonb_build_object('cuantas', cuantas, 'servicio', lugar,
      'nota', case when p_decision = 'rechazado' then nota end,
      'enlace', case when servicio is null then '/proveedor/negocio'
                     else '/proveedor/servicios/' || servicio end));
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'revisar_fotos', case when servicio is null then 'providers' else 'services' end,
          coalesce(servicio, negocio),
          jsonb_build_object('decision', p_decision, 'fotos', cuantas, 'motivo', nota));
end;
$$;

revoke execute on function public.admin_fotos(), public.admin_revisar_fotos(uuid[], text, text)
  from public, anon;
grant execute on function public.admin_fotos(), public.admin_revisar_fotos(uuid[], text, text)
  to authenticated;
