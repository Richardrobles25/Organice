-- Bloque B1 · RF-056 y RF-085: aviso "¡Tu negocio fue aprobado!" al aprobarse un negocio.
--
-- Cuando administración pasa un negocio a "aprobado", su dueño recibe una notificación del sistema
-- que lleva a la pantalla de bienvenida (/proveedor/bienvenida). Se inserta directo en
-- `notifications` porque el contrato `notify` (Track B) todavía es simulado; cuando exista, este
-- disparador puede llamarlo. El correo llega cuando haya dominio propio.

create function private.avisar_negocio_aprobado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'aprobado' and old.status is distinct from 'aprobado' then
    insert into public.notifications (user_id, category, type, data)
    values (new.owner_id, 'sistema', 'negocio_aprobado',
            jsonb_build_object('negocio', new.name, 'proveedor', new.id, 'enlace', '/proveedor/bienvenida'));
  end if;
  return new;
end;
$$;

create trigger providers_aviso_aprobado after update of status on public.providers
  for each row execute function private.avisar_negocio_aprobado();
