-- Bloque B1 · RF-056 y RF-057: paso 2 del registro de proveedor (documentos) y envío de la solicitud.
--
-- - Los archivos van al cubo privado `privado/proveedores/<negocio>/documentos/…` (migración
--   20261202000002_almacenamiento.sql); aquí solo se registra cuál es cuál.
-- - Documentos que se piden: INE o pasaporte del representante, comprobante de domicilio del
--   negocio, constancia de situación fiscal (con el RFC) y, solo para salones y catering, la licencia
--   municipal o de Protección Civil. Uno por tipo: subir otro lo reemplaza.
-- - La CLABE no se pide aquí: se pide al conectar la pasarela de pagos (decisión de Ricardo,
--   03/12/2026), porque se guarda cifrada y la pasarela suele pedir la cuenta en su propio alta.
-- - Se cambian mientras la solicitud no se ha enviado, o cuando administración pidió correcciones.

alter table public.provider_documents
  add column file_name text,
  add column size_bytes integer check (size_bytes is null or size_bytes between 0 and 10485760),
  add constraint provider_documents_tipo
    check (type in ('identificacion', 'comprobante_domicilio', 'constancia_fiscal', 'licencia'));

create unique index provider_documents_uno_por_tipo on public.provider_documents (provider_id, type);

comment on column public.provider_documents.type is
  'identificacion (INE o pasaporte), comprobante_domicilio, constancia_fiscal (RFC) o licencia (salones y catering)';

-- Tipos que le tocan a un negocio según sus categorías.
create function private.documentos_requeridos(p_negocio uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array['identificacion', 'comprobante_domicilio', 'constancia_fiscal']
    || case when exists (
         select 1 from public.provider_categories pc
         join public.categories c on c.id = pc.category_id
         where pc.provider_id = p_negocio and c.slug in ('salones', 'catering'))
       then array['licencia'] else array[]::text[] end;
$$;

-- El negocio de quien llama, si todavía puede cambiar sus documentos (borrador o con correcciones).
create function private.negocio_editable() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  negocio uuid;
  enviado timestamptz;
  estado text;
begin
  select id, submitted_at, status into negocio, enviado, estado
    from public.providers where owner_id = (select auth.uid());
  if negocio is null then
    raise exception 'Primero guarda los datos de tu negocio' using errcode = '42501';
  end if;
  if not (estado in ('falta_info', 'rechazado') or (estado = 'pendiente' and enviado is null)) then
    raise exception 'Tu solicitud ya se envió' using errcode = '42501';
  end if;
  return negocio;
end;
$$;

-- Registra un archivo ya subido. Devuelve la ruta del que reemplazó, para borrarlo del cubo.
create function public.guardar_documento(p_tipo text, p_ruta text, p_nombre text, p_tamano integer)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid := private.negocio_editable();
  anterior text;
begin
  if not p_tipo = any (private.documentos_requeridos(negocio)) then
    raise exception 'Ese documento no se pide para tu negocio' using errcode = '22023';
  end if;
  if p_ruta is null or p_ruta not like 'proveedores/' || negocio || '/documentos/%' then
    raise exception 'El archivo no está en la carpeta de tu negocio' using errcode = '42501';
  end if;
  select file_path into anterior from public.provider_documents
   where provider_id = negocio and type = p_tipo;
  insert into public.provider_documents (provider_id, type, file_path, file_name, size_bytes)
  values (negocio, p_tipo, p_ruta, left(coalesce(p_nombre, ''), 200), p_tamano)
  on conflict (provider_id, type) do update
    set file_path = excluded.file_path, file_name = excluded.file_name,
        size_bytes = excluded.size_bytes, status = 'pendiente', reviewed_by = null;
  return anterior;
end;
$$;

-- Quita un documento. Devuelve su ruta, para borrarlo del cubo.
create function public.quitar_documento(p_tipo text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid := private.negocio_editable();
  ruta text;
begin
  delete from public.provider_documents where provider_id = negocio and type = p_tipo
  returning file_path into ruta;
  return ruta;
end;
$$;

-- Los documentos que le tocan al negocio de quien llama, subidos o no.
create function public.mis_documentos()
returns table (tipo text, requerido boolean, ruta text, nombre text, tamano integer, status text,
               subido timestamptz)
language sql stable security definer set search_path = '' as $$
  with negocio as (select id from public.providers where owner_id = (select auth.uid()))
  select t.tipo, true, d.file_path, d.file_name, d.size_bytes, d.status, d.updated_at
  from negocio n
  cross join lateral unnest(private.documentos_requeridos(n.id)) with ordinality as t(tipo, orden)
  left join public.provider_documents d on d.provider_id = n.id and d.type = t.tipo
  order by t.orden;
$$;

-- Envía la solicitud: pide el paso 1 completo y todos los documentos. Devuelve la hora de envío.
create function public.enviar_solicitud() returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid := private.negocio_editable();
  faltan int;
  ahora timestamptz := now();
begin
  if exists (select 1 from public.providers p
              where p.id = negocio and (p.state is null or p.municipality is null)) then
    raise exception 'Completa los datos de tu negocio' using errcode = '22023';
  end if;
  select count(*) into faltan from unnest(private.documentos_requeridos(negocio)) t(tipo)
   where not exists (select 1 from public.provider_documents d
                      where d.provider_id = negocio and d.type = t.tipo);
  if faltan > 0 then
    raise exception 'Faltan % documentos', faltan using errcode = '22023';
  end if;
  update public.providers set submitted_at = ahora, status = 'pendiente' where id = negocio;
  return ahora;
end;
$$;

revoke execute on function private.documentos_requeridos(uuid), private.negocio_editable() from public;
revoke execute on function public.guardar_documento(text, text, text, integer),
  public.quitar_documento(text), public.mis_documentos(), public.enviar_solicitud() from public;
grant execute on function public.guardar_documento(text, text, text, integer),
  public.quitar_documento(text), public.mis_documentos(), public.enviar_solicitud() to authenticated;
