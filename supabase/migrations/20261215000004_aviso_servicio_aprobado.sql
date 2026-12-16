-- RF-085 · Al aprobarse el último permiso obligatorio, el servicio se publica solo y ahora también le
-- avisa al proveedor: un aviso por servicio. Con los que no ha leído, al iniciar sesión entra a
-- "Servicios" y ve "¡Tu servicio fue aprobado!".
create or replace function private.publicar_pendientes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' then
    with publicados as (
      update public.services s set active = true, publish_requested = false
       where s.provider_id = new.provider_id and s.publish_requested and private.servicio_cumple(s.id)
      returning s.id, s.name, s.provider_id
    )
    insert into public.notifications (user_id, category, type, data)
    select p.owner_id, 'sistema', 'servicio_aprobado',
           jsonb_build_object('servicio', x.name, 'servicio_id', x.id,
                              'enlace', '/proveedor/servicios?aprobado=' || x.id)
    from publicados x join public.providers p on p.id = x.provider_id;
  end if;
  return new;
end;
$$;
