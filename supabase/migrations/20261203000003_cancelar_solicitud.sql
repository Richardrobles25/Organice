-- Bloque B1 · RF-056: "Cancelar solicitud" del registro de proveedor (pasos 1 a 3).
--
-- Quien todavía no tiene su negocio aprobado puede arrepentirse: se borra el negocio (con sus
-- categorías, contacto y registro de documentos) y la cuenta pierde el rol de proveedor; sigue
-- siendo la misma cuenta para organizar fiestas. Un negocio aprobado o suspendido no se cancela
-- aquí (tiene reservas, pagos y reseñas; eso es la baja de proveedor, otro proceso).
--
-- La app borra antes los archivos del cubo privado (mientras la carpeta todavía es del negocio; después
-- el permiso ya no lo deja). Devuelve las rutas registradas, por si quedara alguna.

create function public.cancelar_solicitud() returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := (select auth.uid());
  negocio uuid;
  estado text;
  rutas text[];
begin
  select id, status into negocio, estado from public.providers where owner_id = yo;
  if negocio is null then
    raise exception 'No tienes una solicitud de proveedor' using errcode = '22023';
  end if;
  if estado in ('aprobado', 'suspendido') then
    raise exception 'Tu negocio ya está aprobado; para darlo de baja escríbenos' using errcode = '42501';
  end if;

  select coalesce(array_agg(file_path), '{}') into rutas
    from public.provider_documents where provider_id = negocio;

  begin
    delete from public.providers where id = negocio;
  exception when foreign_key_violation then
    raise exception 'Tu negocio ya tiene actividad en ORGANICE; para darlo de baja escríbenos'
      using errcode = '42501';
  end;

  delete from public.user_roles where profile_id = yo and role = 'proveedor';
  return rutas;
end;
$$;

revoke execute on function public.cancelar_solicitud() from public;
grant execute on function public.cancelar_solicitud() to authenticated;
