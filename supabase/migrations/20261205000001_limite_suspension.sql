-- Pieza 1.11 · RF-084 y RF-122 · Límites a las sanciones de usuarios según el rol del equipo.
-- Soporte suspende por un tiempo, como mucho 30 días, y nunca bloquea para siempre. Solo quien tiene
-- el permiso `bloquear` (un dueño) pone suspensiones más largas o un bloqueo. Se revisa en la base,
-- así que la pantalla de suspensiones (bloque B6) no puede saltárselo.

create function private.limite_sancion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Un bloqueo que puso un dueño tampoco se cambia ni se quita sin el permiso.
  if tg_op in ('UPDATE', 'DELETE') and old.type = 'bloqueo' and (select auth.uid()) is not null
     and not private.tiene_permiso('bloquear') then
    raise exception 'Solo un dueño puede quitar un bloqueo' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;

  -- Quien la pone siempre es la cuenta de la sesión (no se firma a nombre de otro).
  if (select auth.uid()) is not null then
    new.admin_id := (select auth.uid());
  end if;

  if private.tiene_permiso('bloquear') or (select auth.uid()) is null then
    return new;
  end if;

  if new.type = 'bloqueo' then
    raise exception 'Solo un dueño puede bloquear una cuenta para siempre' using errcode = '42501';
  end if;
  if new.type = 'suspension' then
    if new.ends_at is null then
      raise exception 'La suspensión necesita fecha de fin' using errcode = '22023';
    end if;
    if new.ends_at <= now() then
      raise exception 'La suspensión debe terminar después de hoy' using errcode = '22023';
    end if;
    if new.ends_at > now() + interval '30 days' then
      raise exception 'Soporte puede suspender como máximo 30 días' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

create trigger user_sanctions_limite before insert or update or delete on public.user_sanctions
  for each row execute function private.limite_sancion();
