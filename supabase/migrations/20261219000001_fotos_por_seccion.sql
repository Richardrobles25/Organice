-- Bloque B1 · RF-060 · Fotos por sección: hasta 20 por servicio y de menos de 1 MB.
-- La sección usa la columna `media.section`, que ya existía para el logo y la portada del negocio.

-- El nombre de una sección lo escribe el proveedor y lo ve el cliente: sin enlaces, correos ni teléfonos.
alter table public.media add constraint media_seccion_servicio check (
  service_id is null or section is null or (
    char_length(section) between 2 and 30
    and section !~ '[@:./]'
    and section !~ '([0-9][^0-9]*){4}'
    and section not in ('logo', 'portada')
  )
);

create function private.media_limite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Aparta el servicio: dos fotos subidas al mismo tiempo no pasan el límite.
  perform 1 from public.services where id = new.service_id for update;
  if (select count(*) from public.media m
      where m.service_id = new.service_id and m.type = 'foto' and m.id <> new.id) >= 20 then
    raise exception 'Cada servicio puede tener hasta 20 fotos' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function private.media_limite() from public;

create trigger media_limite_crear before insert on public.media
  for each row when (new.service_id is not null and new.type = 'foto')
  execute function private.media_limite();
create trigger media_limite_mover before update of service_id, type on public.media
  for each row when (new.service_id is not null and new.type = 'foto'
    and (old.service_id is distinct from new.service_id or old.type is distinct from new.type))
  execute function private.media_limite();

-- La app achica cada foto antes de subirla; aquí se rechaza lo que pese más.
update storage.buckets set file_size_limit = 1048576 where id = 'publico';
