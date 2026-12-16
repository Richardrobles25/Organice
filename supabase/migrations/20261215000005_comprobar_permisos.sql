-- Bloque B1 · RF-062 y RF-085: datos de cada permiso para comprobarlo sin buscar todo a ojo.
--
-- El proveedor escribe lo que dice su documento (folio, a nombre de quién está y cuándo vence) y el
-- equipo puede completarlo o corregirlo. Con eso la base avisa si ya venció o si otro negocio usó el
-- mismo folio. Nada de esto prueba que el documento sea auténtico: la decisión la toma una persona.
--
-- Los números de la INE y el RFC no se guardan aquí: se comprueban en la pantalla y se olvidan.

alter table public.provider_permits
  add column folio text check (folio is null or length(folio) between 1 and 60),
  add column holder text check (holder is null or length(holder) between 2 and 160),
  add column expires_on date;
comment on column public.provider_permits.folio is 'Folio o número del documento, como viene escrito. Vacío si no trae.';
comment on column public.provider_permits.holder is 'A nombre de quién está. Vacío = todavía no se capturan los datos.';
comment on column public.provider_permits.expires_on is 'Último día de vigencia. Vacío con holder = el documento no vence.';

-- "LF-0123/26" y "lf 0123 26" son el mismo folio.
create function private.folio_limpio(p_folio text) returns text
language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(upper(p_folio), '[^A-Z0-9]', '', 'g'), '');
$$;
create index provider_permits_folio on public.provider_permits (private.folio_limpio(folio))
  where folio is not null;

-- Un archivo nuevo es otro documento: sus datos se vuelven a pedir. Y lo vencido no se aprueba.
create function private.cuidar_permiso() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  zona text;
begin
  if new.file_path is distinct from old.file_path then
    new.folio := null;
    new.holder := null;
    new.expires_on := null;
  end if;
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' and new.expires_on is not null then
    select p.time_zone into zona from public.providers p where p.id = new.provider_id;
    if new.expires_on < (now() at time zone zona)::date then
      raise exception 'Este permiso ya venció. Pide que suban el vigente' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger provider_permits_cuidar before update on public.provider_permits
  for each row execute function private.cuidar_permiso();

-- Limpia y guarda los datos. `p_vencido`: el equipo sí puede anotar una fecha pasada (es lo que
-- descubrió al revisar); el proveedor no puede mandar un documento vencido.
create function private.poner_datos_permiso(p_permiso uuid, p_folio text, p_titular text, p_vence date,
  p_vencido boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  titular text := nullif(regexp_replace(trim(coalesce(p_titular, '')), '\s+', ' ', 'g'), '');
  folio_nuevo text := nullif(trim(coalesce(p_folio, '')), '');
  zona text;
begin
  if titular is null or length(titular) < 2 then
    raise exception 'Escribe a nombre de quién está el permiso' using errcode = '22023';
  end if;
  if length(titular) > 160 or length(folio_nuevo) > 60 then
    raise exception 'El nombre o el folio es demasiado largo' using errcode = '22023';
  end if;
  select p.time_zone into zona from public.provider_permits pp
    join public.providers p on p.id = pp.provider_id where pp.id = p_permiso;
  if not p_vencido and p_vence < (now() at time zone zona)::date then
    raise exception 'Este permiso ya venció. Sube el vigente' using errcode = '22023';
  end if;
  update public.provider_permits set folio = folio_nuevo, holder = titular, expires_on = p_vence
   where id = p_permiso;
end;
$$;

-- El proveedor captura los datos de un permiso que está en revisión.
create function public.datos_permiso(p_permiso uuid, p_folio text, p_titular text, p_vence date)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  antes public.provider_permits;
begin
  select * into antes from public.provider_permits where id = p_permiso for update;
  if not found or not private.owns_provider(antes.provider_id) then
    raise exception 'Ese permiso no es de tu negocio' using errcode = '42501';
  end if;
  if antes.status <> 'en_revision' then
    raise exception 'Este permiso ya se revisó' using errcode = '22023';
  end if;
  perform private.poner_datos_permiso(p_permiso, p_folio, p_titular, p_vence, false);
end;
$$;

-- Lo que el equipo necesita para comprobar un permiso: sus datos, contra qué nombres compararlos y
-- qué otros negocios usaron el mismo folio para el mismo tipo de documento.
create function public.admin_comprobar_permiso(p_permiso uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
begin
  perform private.exigir('aprobar_negocios');
  select jsonb_build_object(
    'folio', pp.folio, 'titular', pp.holder, 'vence', pp.expires_on,
    'vencido', coalesce(pp.expires_on < (now() at time zone p.time_zone)::date, false),
    'negocio', p.name,
    'dueno', trim(coalesce(pr.full_name, '') || ' ' || coalesce(pr.last_name, '')),
    'repetido', coalesce((
      select jsonb_agg(distinct o.name)
      from public.provider_permits x
      join public.permit_requirements xr on xr.id = x.requirement_id
      join public.providers o on o.id = x.provider_id
      where private.folio_limpio(x.folio) = private.folio_limpio(pp.folio)
        and x.folio is not null and x.provider_id <> pp.provider_id and xr.code = rq.code), '[]'::jsonb))
  into r
  from public.provider_permits pp
  join public.providers p on p.id = pp.provider_id
  join public.permit_requirements rq on rq.id = pp.requirement_id
  left join public.profiles pr on pr.id = p.owner_id
  where pp.id = p_permiso;
  if r is null then
    raise exception 'No existe ese permiso' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

-- El equipo completa o corrige los datos leyendo el documento. Queda en la bitácora.
create function public.admin_datos_permiso(p_permiso uuid, p_folio text, p_titular text, p_vence date)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  antes public.provider_permits;
  ahora public.provider_permits;
begin
  perform private.exigir('aprobar_negocios');
  select * into antes from public.provider_permits where id = p_permiso for update;
  if not found then
    raise exception 'No existe ese permiso' using errcode = 'P0002';
  end if;
  if antes.status <> 'en_revision' then
    raise exception 'Este permiso ya se revisó' using errcode = '22023';
  end if;
  perform private.poner_datos_permiso(p_permiso, p_folio, p_titular, p_vence, true);
  select * into ahora from public.provider_permits where id = p_permiso;
  insert into public.audit_logs (actor_id, action, entity, entity_id, before, after)
  values ((select auth.uid()), 'datos_permiso', 'provider_permits', p_permiso,
          jsonb_build_object('folio', antes.folio, 'titular', antes.holder, 'vence', antes.expires_on),
          jsonb_build_object('folio', ahora.folio, 'titular', ahora.holder, 'vence', ahora.expires_on));
  return public.admin_comprobar_permiso(p_permiso);
end;
$$;

-- requisitos_servicio: igual que en 20261203000005, más los datos capturados.
drop function public.requisitos_servicio(uuid);
create function public.requisitos_servicio(p_servicio uuid)
returns table (id uuid, codigo text, nombre text, emisor text, obligatorio boolean,
  por_lugar boolean, pregunta_clave text, permiso uuid, ruta text, archivo text, estado text, nota text,
  folio text, titular text, vence date)
language sql stable security definer set search_path = '' as $$
  select r.id, r.code, r.name, r.issuer, r.required, r.per_location, r.question_key,
         pp.id, pp.file_path, pp.file_name, pp.status, pp.notes, pp.folio, pp.holder, pp.expires_on
  from public.services s
  join private.requisitos_aplicables(s.id) a on true
  join public.permit_requirements r on r.id = a.requisito
  left join public.provider_permits pp
    on pp.provider_id = s.provider_id and pp.requirement_id = r.id and pp.place = a.lugar
  where s.id = p_servicio and private.owns_provider(s.provider_id)
  order by r.required desc, r.position, r.name;
$$;

revoke execute on function private.folio_limpio(text), private.cuidar_permiso(),
  private.poner_datos_permiso(uuid, text, text, date, boolean) from public, anon, authenticated;
revoke execute on function public.requisitos_servicio(uuid), public.datos_permiso(uuid, text, text, date),
  public.admin_comprobar_permiso(uuid), public.admin_datos_permiso(uuid, text, text, date) from public, anon;
grant execute on function public.requisitos_servicio(uuid), public.datos_permiso(uuid, text, text, date),
  public.admin_comprobar_permiso(uuid), public.admin_datos_permiso(uuid, text, text, date) to authenticated;
