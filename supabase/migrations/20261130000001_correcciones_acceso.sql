-- Cimiento 1.6 · Correcciones de la revisión de Nicolás.

-- ============================================================ RF-006 · Bloqueo tras 5 intentos
-- Después de 5 intentos fallidos consecutivos, el inicio de sesión de ese correo se bloquea
-- 15 minutos. Lo usa la función de borde `iniciar-sesion` con la llave de servidor; la app no
-- puede leer ni cambiar estos datos.
-- Se cuenta por correo aunque no tenga cuenta, para no revelar qué correos están registrados.

create table private.login_attempts (
  email text primary key,
  failures int not null default 0 check (failures >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);
alter table private.login_attempts enable row level security;

/** Hasta cuándo está bloqueado el correo, o null si puede intentar. */
create function public.login_bloqueado_hasta(p_email text) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select locked_until from private.login_attempts
  where email = lower(btrim(p_email)) and locked_until > now()
$$;

/**
 * Anota el resultado de un intento. Con éxito borra el contador; con fallo lo suma y, al llegar a
 * 5 fallos seguidos, bloquea 15 minutos. Devuelve hasta cuándo queda bloqueado (o null).
 */
create function public.registrar_intento_login(p_email text, p_exito boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  correo text := lower(btrim(p_email));
  fila private.login_attempts;
begin
  if p_exito then
    delete from private.login_attempts where email = correo;
    return null;
  end if;

  insert into private.login_attempts as a (email, failures)
  values (correo, 1)
  on conflict (email) do update set
    -- Si ya pasó un bloqueo, se empieza a contar de nuevo.
    failures = case when a.locked_until is not null and a.locked_until <= now() then 1
                    else a.failures + 1 end,
    locked_until = case when a.locked_until > now() then a.locked_until end,
    updated_at = now()
  returning * into fila;

  if fila.failures >= 5 then
    update private.login_attempts
      set locked_until = now() + interval '15 minutes', failures = 0, updated_at = now()
      where email = correo
      returning * into fila;
  end if;
  return fila.locked_until;
end $$;

revoke execute on function public.login_bloqueado_hasta(text) from public, anon, authenticated;
revoke execute on function public.registrar_intento_login(text, boolean) from public, anon, authenticated;
grant execute on function public.login_bloqueado_hasta(text) to service_role;
grant execute on function public.registrar_intento_login(text, boolean) to service_role;

-- ============================================================ RF-005 · Teléfono verificado
-- Si cambia el teléfono, deja de estar verificado.

create function private.reiniciar_telefono_verificado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.phone is distinct from old.phone then
    new.phone_verified_at := null;
  end if;
  return new;
end $$;

revoke execute on function private.reiniciar_telefono_verificado() from public, anon, authenticated;

create trigger profiles_telefono_cambiado
  before update of phone on public.profiles
  for each row execute function private.reiniciar_telefono_verificado();
