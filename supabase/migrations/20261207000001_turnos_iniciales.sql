-- RF-067 · Todo negocio aprobado tiene turnos desde el principio.
-- La búsqueda solo enseña proveedores con un turno libre y todavía no hay pantalla para crearlos
-- (calendario del proveedor, bloque B2). Se ponen dos de arranque; el proveedor los cambiará ahí.

create function private.crear_turnos_iniciales(p_negocio uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.shifts (provider_id, name, start_time, end_time)
  select p_negocio, t.name, t.start_time, t.end_time
  from (values
    ('Matutino', time '10:00', time '15:00'),
    ('Vespertino', time '18:00', time '01:00')  -- termina después de medianoche
  ) as t(name, start_time, end_time)
  where not exists (select 1 from public.shifts s where s.provider_id = p_negocio)
$$;
revoke execute on function private.crear_turnos_iniciales(uuid) from public, anon, authenticated;

create function private.turnos_al_aprobar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.crear_turnos_iniciales(new.id);
  return null;
end
$$;
revoke execute on function private.turnos_al_aprobar() from public, anon, authenticated;

create trigger providers_turnos_al_aprobar
  after update of status on public.providers
  for each row
  when (new.status = 'aprobado' and old.status is distinct from 'aprobado')
  execute function private.turnos_al_aprobar();

-- Los que ya estaban aprobados sin ningún turno.
select private.crear_turnos_iniciales(id) from public.providers where status = 'aprobado';
