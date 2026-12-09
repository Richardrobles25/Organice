-- Bloque B1 · Auditoría del 08/12/2026 (RF-062, RF-085). Un proveedor podía escribir directo en la
-- tabla de servicios (update services set active = true) y publicar un servicio sin que
-- administración aprobara sus permisos obligatorios. La app nunca escribe directo: todo pasa por
-- guardar_servicio y fijar_plazo_saldo, que revisan los permisos. Se quita el permiso de escribir
-- directo y, además, la base rechaza publicar un servicio que no cumple, venga de donde venga.

revoke insert, update, delete on public.services from authenticated;
drop policy if exists services_crear on public.services;
drop policy if exists services_editar on public.services;
drop policy if exists services_borrar on public.services;

create function private.servicio_publicable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.active and old.active is distinct from true and not private.servicio_cumple(new.id) then
    raise exception 'El servicio no se publica hasta que administración apruebe sus permisos obligatorios'
      using errcode = 'ORNAL';
  end if;
  return new;
end;
$$;
revoke execute on function private.servicio_publicable() from public, anon, authenticated;

create trigger services_publicable before update of active on public.services
  for each row execute function private.servicio_publicable();
