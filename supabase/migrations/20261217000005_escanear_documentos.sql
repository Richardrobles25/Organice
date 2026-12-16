-- Bloque B1 · RF-056, RF-057 y RF-062 · Escanear documentos con la cámara y seguir en el teléfono
-- con un código QR. El código vale 20 minutos y una sola vez, y solo deja subir ese documento: el
-- teléfono no inicia sesión ni ve nada más. El archivo lo sube con una dirección firmada por el
-- servidor (función `escanear-documento`) y queda igual que uno subido a mano.

create table public.document_scans (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.providers (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  token_hash text not null unique,
  -- Un documento del negocio (`type`) o un permiso de un servicio.
  type text,
  service_id uuid references public.services (id) on delete cascade,
  requirement_id uuid references public.permit_requirements (id) on delete cascade,
  expires_at timestamptz not null,
  opened_at timestamptz,
  completed_at timestamptz,
  file_path text unique,
  created_at timestamptz not null default clock_timestamp(),
  constraint document_scans_que check (
    (type is not null and service_id is null and requirement_id is null)
    or (type is null and service_id is not null and requirement_id is not null))
);
create index document_scans_provider_id_idx on public.document_scans (provider_id, created_at desc);
create index document_scans_profile_id_idx on public.document_scans (profile_id);
create index document_scans_service_id_idx on public.document_scans (service_id);
create index document_scans_requirement_id_idx on public.document_scans (requirement_id);
alter table public.document_scans enable row level security;
revoke all on public.document_scans from anon, authenticated;

-- ============================================================ Registrar un archivo ya subido
-- Lo mismo para quien sube desde su cuenta y para el teléfono que llega con un código.
create function private.registrar_documento(p_negocio uuid, p_tipo text, p_ruta text, p_nombre text,
  p_tamano integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  anterior text;
begin
  if p_tipo is null or not p_tipo = any (private.documentos_requeridos(p_negocio)) then
    raise exception 'Ese documento no se pide para tu negocio' using errcode = '22023';
  end if;
  if p_ruta is null or p_ruta not like 'proveedores/' || p_negocio || '/documentos/%' then
    raise exception 'El archivo no está en la carpeta de tu negocio' using errcode = '42501';
  end if;
  select file_path into anterior from public.provider_documents
   where provider_id = p_negocio and type = p_tipo;
  insert into public.provider_documents (provider_id, type, file_path, file_name, size_bytes)
  values (p_negocio, p_tipo, p_ruta, left(coalesce(p_nombre, ''), 200), p_tamano)
  on conflict (provider_id, type) do update
    set file_path = excluded.file_path, file_name = excluded.file_name,
        size_bytes = excluded.size_bytes, status = 'pendiente', reviewed_by = null;
  return anterior;
end;
$$;

create function private.registrar_permiso(p_negocio uuid, p_servicio uuid, p_requisito uuid, p_ruta text,
  p_nombre text, p_tamano integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  lugar text;
  anterior text;
begin
  select a.lugar into lugar from private.requisitos_aplicables(p_servicio) a where a.requisito = p_requisito;
  if lugar is null then
    raise exception 'Ese documento no se pide para este servicio' using errcode = '22023';
  end if;
  if p_ruta is null or p_ruta not like 'proveedores/' || p_negocio || '/documentos/permisos/%' then
    raise exception 'El archivo no está en la carpeta de tu negocio' using errcode = '42501';
  end if;
  select file_path into anterior from public.provider_permits
   where provider_id = p_negocio and requirement_id = p_requisito and place = lugar;
  insert into public.provider_permits (provider_id, requirement_id, place, file_path, file_name, size_bytes)
  values (p_negocio, p_requisito, lugar, p_ruta, left(coalesce(p_nombre, ''), 200), p_tamano)
  on conflict (provider_id, requirement_id, place) do update
    set file_path = excluded.file_path, file_name = excluded.file_name, size_bytes = excluded.size_bytes,
        status = 'en_revision', notes = null, reviewed_by = null, reviewed_at = null;
  return anterior;
end;
$$;

create or replace function public.guardar_documento(p_tipo text, p_ruta text, p_nombre text, p_tamano integer)
returns text
language sql security definer set search_path = '' as $$
  select private.registrar_documento(private.negocio_editable(), p_tipo, p_ruta, p_nombre, p_tamano)
$$;

create or replace function public.guardar_permiso(p_servicio uuid, p_requisito uuid, p_ruta text,
  p_nombre text, p_tamano integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid;
begin
  select s.provider_id into negocio from public.services s where s.id = p_servicio;
  if negocio is null or not private.owns_provider(negocio) then
    raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
  end if;
  return private.registrar_permiso(negocio, p_servicio, p_requisito, p_ruta, p_nombre, p_tamano);
end;
$$;

-- ============================================================ El código
-- El escaneo de un código que todavía sirve; con error si venció, ya se usó o la solicitud se envió.
create function private.escaneo_vigente(p_token text) returns public.document_scans
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.document_scans;
begin
  select e.* into r from public.document_scans e join public.providers p on p.id = e.provider_id
  where e.token_hash = private.codigo_rostro(p_token) and e.completed_at is null and e.expires_at > now()
    and (e.service_id is not null or p.status in ('falta_info', 'rechazado')
         or (p.status = 'pendiente' and p.submitted_at is null));
  if r.id is null then
    raise exception 'Este código ya no sirve. Pide otro desde tu computadora' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

-- El proveedor pide un código para un documento de su negocio o para un permiso de un servicio.
create function public.escaneo_iniciar(p_tipo text default null, p_servicio uuid default null,
  p_requisito uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  negocio uuid;
  token text := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  vence timestamptz := now() + interval '20 minutes';
begin
  if p_tipo is not null then
    negocio := private.negocio_editable();
    if p_tipo = 'video_rostro' or not p_tipo = any (private.documentos_requeridos(negocio)) then
      raise exception 'Ese documento no se pide para tu negocio' using errcode = '22023';
    end if;
  else
    select s.provider_id into negocio from public.services s where s.id = p_servicio;
    if negocio is null or not private.owns_provider(negocio) then
      raise exception 'Ese servicio no es de tu negocio' using errcode = '42501';
    end if;
    if not exists (select 1 from private.requisitos_aplicables(p_servicio) a
                   where a.requisito = p_requisito and a.lugar is not null) then
      raise exception 'Ese documento no se pide para este servicio' using errcode = '22023';
    end if;
  end if;
  if (select count(*) from public.document_scans
      where provider_id = negocio and created_at > now() - interval '1 day') >= 60 then
    raise exception 'Ya pediste muchos códigos hoy. Sube el archivo desde tu equipo' using errcode = 'P0001';
  end if;
  -- Solo sirve el último código.
  update public.document_scans set expires_at = now()
  where provider_id = negocio and completed_at is null and expires_at > now();
  insert into public.document_scans (provider_id, profile_id, token_hash, type, service_id, requirement_id, expires_at)
  values (negocio, yo, private.codigo_rostro(token), p_tipo,
          case when p_tipo is null then p_servicio end, case when p_tipo is null then p_requisito end, vence);
  return jsonb_build_object('token', token, 'vence', vence);
end;
$$;

-- El teléfono abre el código sin iniciar sesión: solo recibe qué documento es y de qué negocio.
create function public.escaneo_abrir(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_scans := private.escaneo_vigente(p_token);
begin
  update public.document_scans set opened_at = coalesce(opened_at, now()) where id = r.id;
  return jsonb_build_object('tipo', r.type, 'vence', r.expires_at,
    'permiso', (select name from public.permit_requirements where id = r.requirement_id),
    'negocio', (select name from public.providers where id = r.provider_id));
end;
$$;

-- La computadora pregunta cómo va ese código.
create function public.escaneo_estado(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('abierto', e.opened_at is not null, 'terminado', e.completed_at is not null,
                            'vencido', e.completed_at is null and e.expires_at <= now())
  from public.document_scans e
  where e.token_hash = private.codigo_rostro(p_token) and e.profile_id = (select auth.uid())
$$;

-- ============================================================ Solo el servidor
-- Ruta nueva en cada intento de subida; regresa también la del intento anterior, para borrarla.
create function public.escaneo_ruta(p_token text, p_ext text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_scans := private.escaneo_vigente(p_token);
  ruta text;
begin
  if p_ext is null or p_ext not in ('jpg', 'webp', 'pdf') then
    raise exception 'Formato de archivo no permitido' using errcode = '22023';
  end if;
  ruta := 'proveedores/' || r.provider_id || '/documentos/'
    || case when r.service_id is null then '' else 'permisos/' end || gen_random_uuid() || '.' || p_ext;
  update public.document_scans set file_path = ruta where id = r.id;
  return jsonb_build_object('ruta', ruta, 'anterior', r.file_path);
end;
$$;

create function public.escaneo_archivo(p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select (private.escaneo_vigente(p_token)).file_path
$$;

-- Registra el archivo. Devuelve la ruta del que reemplazó, para borrarlo del cubo.
create function public.escaneo_terminar(p_token text, p_tamano integer) returns text
language plpgsql security definer set search_path = '' as $$
declare
  r public.document_scans := private.escaneo_vigente(p_token);
  nombre text;
begin
  if r.file_path is null or coalesce(p_tamano, 0) < 1000 then
    raise exception 'El archivo no se subió completo' using errcode = '22023';
  end if;
  nombre := 'Escaneado con el teléfono.' || substring(r.file_path from '[a-z]+$');
  update public.document_scans set completed_at = now() where id = r.id;
  if r.service_id is null then
    return private.registrar_documento(r.provider_id, r.type, r.file_path, nombre, p_tamano);
  end if;
  return private.registrar_permiso(r.provider_id, r.service_id, r.requirement_id, r.file_path, nombre, p_tamano);
end;
$$;

revoke execute on function private.registrar_documento(uuid, text, text, text, integer),
  private.registrar_permiso(uuid, uuid, uuid, text, text, integer), private.escaneo_vigente(text)
  from public, anon, authenticated;
revoke execute on function public.escaneo_iniciar(text, uuid, uuid), public.escaneo_abrir(text),
  public.escaneo_estado(text), public.escaneo_ruta(text, text), public.escaneo_archivo(text),
  public.escaneo_terminar(text, integer) from public, anon, authenticated;
grant execute on function public.escaneo_abrir(text) to anon, authenticated;
grant execute on function public.escaneo_iniciar(text, uuid, uuid), public.escaneo_estado(text) to authenticated;
grant execute on function public.escaneo_ruta(text, text), public.escaneo_archivo(text),
  public.escaneo_terminar(text, integer) to service_role;
