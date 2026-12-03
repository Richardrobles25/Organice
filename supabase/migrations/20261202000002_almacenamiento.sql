-- Carga de archivos (compartida, `media`): cubetas de Supabase Storage y quién puede leer y subir.
-- Acordado con Nicolás el 02/12/2026. Primero la usan las fotos del catálogo y los documentos del
-- registro de proveedor (B1); el chat (A5) y las invitaciones (A7) agregan sus carpetas igual.
--
-- Cubetas:
--   publico  · se ve con el enlace, sin sesión. Solo fotos (JPG, PNG, WebP), máximo 10 MB.
--     proveedores/<id del negocio>/…   fotos del negocio y de sus servicios (dueño del negocio)
--     usuarios/<id de la cuenta>/…      foto de perfil (la propia cuenta)
--   privado  · solo con permiso. Fotos y PDF, máximo 10 MB.
--     proveedores/<id del negocio>/documentos/…   INE, comprobante, RFC (dueño y administración)
--
-- Una foto subida a `publico` todavía no aparece en la app: se muestra cuando su fila en
-- `public.media` está aprobada (ver permisos de `media`). El nombre del archivo es un uuid, así que
-- su enlace no se adivina.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('publico', 'publico', true, 10485760, array['image/jpeg', 'image/png', 'image/webp']),
  ('privado', 'privado', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- La carpeta de un negocio solo es del dueño de ese negocio. El id se revisa antes de convertirlo,
-- para que un nombre raro no rompa la consulta.
create function private.carpeta_de_mi_negocio(nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(nombre))[1] = 'proveedores'
     and (storage.foldername(nombre))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     and private.owns_provider(((storage.foldername(nombre))[2])::uuid)
$$;

create function private.carpeta_de_mi_cuenta(nombre text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (storage.foldername(nombre))[1] = 'usuarios'
     and (storage.foldername(nombre))[2] = (select auth.uid())::text
$$;

create function private.es_documento(nombre text) returns boolean
language sql immutable set search_path = '' as $$
  select (storage.foldername(nombre))[3] = 'documentos'
$$;

-- ============================================================ publico
-- Leer: cualquiera (la cubeta es pública; esta política permite listar y descargar por la API).
create policy publico_leer on storage.objects for select to anon, authenticated
  using (bucket_id = 'publico');

create policy publico_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name)));

create policy publico_cambiar on storage.objects for update to authenticated
  using (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name)))
  with check (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name)));

create policy publico_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name)));

-- ============================================================ privado
create policy privado_leer on storage.objects for select to authenticated
  using (bucket_id = 'privado'
    and ((private.carpeta_de_mi_negocio(name) and private.es_documento(name))
         or (select private.is_admin())));

create policy privado_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'privado'
    and private.carpeta_de_mi_negocio(name) and private.es_documento(name));

create policy privado_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'privado'
    and private.carpeta_de_mi_negocio(name) and private.es_documento(name));
