-- Bloque B1 · RF-057 y RF-085 · Video del rostro del representante: se graba en el registro con
-- movimientos al azar y el equipo lo compara con su identificación. Es un dato personal sensible:
--   - pide un consentimiento aparte, que queda en `consents`;
--   - vive en su propio cubo, que solo lee quien aprueba negocios (ni el proveedor lo vuelve a ver);
--   - se sube solo con una dirección firmada por el servidor (función `video-rostro`);
--   - se borra al aprobar el negocio, o a los 30 días si la solicitud se queda parada.
-- No se guarda ninguna plantilla del rostro ni el resultado de la comparación.

-- ============================================================ Tipos e interruptor
alter table public.provider_documents drop constraint provider_documents_tipo;
alter table public.provider_documents add constraint provider_documents_tipo check (type in (
  'identificacion', 'video_rostro', 'comprobante_domicilio', 'constancia_fiscal',
  'acta_constitutiva', 'poder_representante'));

alter table public.consents drop constraint consents_document_check;
alter table public.consents add constraint consents_document_check
  check (document in ('terminos', 'privacidad', 'cookies', 'video_rostro'));

update public.app_settings set value = '{"video_rostro": true}'::jsonb || value
where key = 'interruptores';

-- ============================================================ Cubo
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('identidad', 'identidad', false, 10485760, array['video/mp4', 'video/webm'])
on conflict (id) do nothing;

create policy identidad_leer on storage.objects for select to authenticated
  using (bucket_id = 'identidad' and (select private.tiene_permiso('aprobar_negocios')));

-- ============================================================ Cada intento de grabación
create table public.face_checks (
  id uuid primary key default gen_random_uuid(),
  -- Sin negocio (solicitud cancelada) la fila se queda hasta que se borre su archivo.
  provider_id uuid references public.providers (id) on delete set null,
  profile_id uuid references public.profiles (id) on delete set null,
  token_hash text not null unique,
  moves text[] not null check (cardinality(moves) = 3),
  consent_version text not null,
  expires_at timestamptz not null,
  opened_at timestamptz,
  completed_at timestamptz,
  file_path text unique,
  file_deleted_at timestamptz,
  created_at timestamptz not null default clock_timestamp()
);
create index face_checks_provider_id_idx on public.face_checks (provider_id, created_at desc);
create index face_checks_profile_id_idx on public.face_checks (profile_id);
alter table public.face_checks enable row level security;
revoke all on public.face_checks from anon, authenticated;

create function private.codigo_rostro(p_token text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
$$;

-- El intento de un código que todavía sirve; con error si venció, ya se usó o la solicitud se envió.
create function private.rostro_vigente(p_token text) returns public.face_checks
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.face_checks;
begin
  select f.* into r from public.face_checks f join public.providers p on p.id = f.provider_id
  where f.token_hash = private.codigo_rostro(p_token) and f.completed_at is null
    and f.expires_at > now()
    and (p.status in ('falta_info', 'rechazado') or (p.status = 'pendiente' and p.submitted_at is null));
  if r.id is null then
    raise exception 'Este código ya no sirve. Pide otro desde tu registro' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

-- El proveedor da su permiso y recibe un código de 20 minutos con 3 movimientos al azar.
create function public.rostro_iniciar(p_version text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  negocio uuid := private.negocio_editable();
  token text := translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_');
  pasos text[];
  vence timestamptz := now() + interval '20 minutes';
begin
  if not private.interruptor('video_rostro') then
    raise exception 'El video del rostro está en pausa. Vuelve a intentarlo más tarde' using errcode = 'P0001';
  end if;
  if coalesce(btrim(p_version), '') = '' then
    raise exception 'Falta tu permiso para grabar el video' using errcode = '22023';
  end if;
  if (select count(*) from public.face_checks
      where provider_id = negocio and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Ya lo intentaste muchas veces hoy. Vuelve a intentarlo mañana' using errcode = 'P0001';
  end if;
  select array_agg(m) into pasos from (
    select m from unnest(array['izquierda', 'derecha', 'boca', 'acercate']) m
    order by extensions.gen_random_bytes(8) limit 3) x;
  -- Solo sirve el último código.
  update public.face_checks set expires_at = now()
  where provider_id = negocio and completed_at is null and expires_at > now();
  insert into public.consents (profile_id, document, version) values (yo, 'video_rostro', p_version);
  insert into public.face_checks (provider_id, profile_id, token_hash, moves, consent_version, expires_at)
  values (negocio, yo, private.codigo_rostro(token), pasos, p_version, vence);
  return jsonb_build_object('token', token, 'movimientos', pasos, 'vence', vence);
end;
$$;

-- El teléfono abre el código sin iniciar sesión: solo recibe los movimientos y el nombre del negocio.
create function public.rostro_abrir(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.face_checks := private.rostro_vigente(p_token);
begin
  update public.face_checks set opened_at = coalesce(opened_at, now()) where id = r.id;
  return jsonb_build_object('movimientos', r.moves, 'vence', r.expires_at,
    'negocio', (select name from public.providers where id = r.provider_id));
end;
$$;

-- La computadora pregunta cómo va el último código.
create function public.rostro_estado() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('abierto', f.opened_at is not null, 'terminado', f.completed_at is not null,
                            'vencido', f.completed_at is null and f.expires_at <= now())
  from public.face_checks f join public.providers p on p.id = f.provider_id
  where p.owner_id = (select auth.uid())
  order by f.created_at desc limit 1
$$;

-- ============================================================ Solo el servidor
create function public.rostro_ruta(p_token text, p_ext text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  r public.face_checks := private.rostro_vigente(p_token);
  ruta text;
begin
  if p_ext is null or p_ext not in ('mp4', 'webm') then
    raise exception 'Formato de video no permitido' using errcode = '22023';
  end if;
  ruta := r.provider_id || '/' || r.id || '.' || p_ext;
  update public.face_checks set file_path = ruta where id = r.id;
  return ruta;
end;
$$;

create function public.rostro_terminar(p_token text, p_tamano integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.face_checks := private.rostro_vigente(p_token);
begin
  if r.file_path is null or coalesce(p_tamano, 0) < 20000 then
    raise exception 'El video no se subió completo' using errcode = '22023';
  end if;
  update public.face_checks set completed_at = now() where id = r.id;
  insert into public.provider_documents (provider_id, type, file_path, file_name, size_bytes)
  values (r.provider_id, 'video_rostro', r.file_path, 'Video del rostro', p_tamano)
  on conflict (provider_id, type) do update
    set file_path = excluded.file_path, file_name = excluded.file_name,
        size_bytes = excluded.size_bytes, status = 'pendiente', reviewed_by = null;
end;
$$;

-- Los videos que ya no deben estar: negocio aprobado o cancelado, intento reemplazado o sin
-- terminar, o solicitud parada 30 días (ahí también se quita el documento, para pedirlo de nuevo).
create function public.rostro_por_borrar() returns table (id uuid, ruta text)
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.provider_documents d using public.providers p
  where d.provider_id = p.id and d.type = 'video_rostro' and d.updated_at < now() - interval '30 days'
    and p.verified_at is null and (p.status in ('falta_info', 'rechazado') or (p.status = 'pendiente' and p.submitted_at is null));
  return query
    select f.id, f.file_path from public.face_checks f
    left join public.providers p on p.id = f.provider_id
    where f.file_path is not null and f.file_deleted_at is null
      and (p.id is null or p.status in ('aprobado', 'suspendido')
           or ((f.completed_at is not null or f.expires_at < now() - interval '3 hours')
               and not exists (select 1 from public.provider_documents d
                               where d.provider_id = f.provider_id and d.file_path = f.file_path)))
    order by f.created_at limit 100;
end;
$$;

create function public.rostro_borrado(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.face_checks set file_deleted_at = now() where id = any (p_ids)
$$;

-- ============================================================ El equipo
create function public.admin_video_rostro(p_documento uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  r jsonb;
begin
  perform private.exigir('aprobar_negocios');
  select jsonb_build_object('movimientos', f.moves, 'grabado', f.completed_at,
                            'borrado', f.file_deleted_at is not null)
  into r
  from public.provider_documents d
  join public.face_checks f on f.provider_id = d.provider_id and f.file_path = d.file_path
  where d.id = p_documento and d.type = 'video_rostro';
  if r is null then
    raise exception 'No existe ese video' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

revoke execute on function private.codigo_rostro(text), private.rostro_vigente(text)
  from public, anon, authenticated;
revoke execute on function public.rostro_iniciar(text), public.rostro_abrir(text), public.rostro_estado(),
  public.rostro_ruta(text, text), public.rostro_terminar(text, integer), public.rostro_por_borrar(),
  public.rostro_borrado(uuid[]), public.admin_video_rostro(uuid) from public, anon, authenticated;
grant execute on function public.rostro_abrir(text) to anon, authenticated;
grant execute on function public.rostro_iniciar(text), public.rostro_estado(),
  public.admin_video_rostro(uuid) to authenticated;
grant execute on function public.rostro_ruta(text, text), public.rostro_terminar(text, integer),
  public.rostro_por_borrar(), public.rostro_borrado(uuid[]) to service_role;

-- ============================================================ Registro
create or replace function private.documentos_requeridos(p_negocio uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array['identificacion']
    || case when private.interruptor('video_rostro') then array['video_rostro'] else array[]::text[] end
    || array['comprobante_domicilio', 'constancia_fiscal']
    || case when (select person_type from public.providers where id = p_negocio) = 'moral'
       then array['acta_constitutiva', 'poder_representante'] else array[]::text[] end;
$$;

-- El video solo entra por `rostro_terminar`: nadie puede registrar otro archivo en su lugar.
create function private.cuidar_video_rostro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.type = 'video_rostro' and not exists (
    select 1 from public.face_checks f
    where f.provider_id = new.provider_id and f.file_path = new.file_path and f.completed_at is not null) then
    raise exception 'El video del rostro se graba desde tu registro' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke execute on function private.cuidar_video_rostro() from public, anon, authenticated;
create trigger provider_documents_video before insert or update of type, file_path, provider_id
  on public.provider_documents for each row execute function private.cuidar_video_rostro();
