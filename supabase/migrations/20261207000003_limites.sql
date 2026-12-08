-- Pieza 1.11 · RF-095 · Límites en Configuración. Arriba de un monto, un reembolso o una multa
-- necesita la aprobación de un dueño; arriba de una tasa de cancelación o de un tiempo de respuesta,
-- el negocio sale en beige en su ficha y baja en la búsqueda. Los ve Finanzas; solo un dueño los
-- cambia, con su código reciente y un motivo. Los usarán Reembolsos y Multas (bloques B6 y B3) con
-- `private.necesita_dueno` y el ranking de la búsqueda con `negocio_salud`.

-- Por si la migración de notas y salud no corrió antes.
insert into public.app_settings (key, value)
values ('limites', '{"reembolso_dueno": 5000, "multa_dueno": 3000, "cancelacion_proveedor": 0.10, "respuesta_horas": 24}')
on conflict (key) do nothing;

-- Rango válido de cada límite.
create function private.limite_valido(p_clave text, p_valor numeric) returns boolean
language sql immutable set search_path = '' as $$
  select case p_clave
    when 'reembolso_dueno' then p_valor between 0 and 1000000
    when 'multa_dueno' then p_valor between 0 and 1000000
    when 'cancelacion_proveedor' then p_valor > 0 and p_valor <= 1
    when 'respuesta_horas' then p_valor between 1 and 168
    else false end
$$;

-- ¿Un reembolso o una multa de este monto necesita a un dueño?
create function private.necesita_dueno(p_clave text, p_monto numeric) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_monto > coalesce((select (value ->> p_clave)::numeric from public.app_settings
                             where key = 'limites'), 0)
$$;

create or replace function public.configuracion_general()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.tiene_permiso('ver_dinero') then
    perform private.exigir('configurar');
  end if;
  return jsonb_build_object(
    'comision_general', (select (value #>> '{}')::numeric from public.app_settings where key = 'comision_gratuito'),
    'tarifa_servicio', (select value from public.app_settings where key = 'tarifa_servicio'),
    'limites', (select value from public.app_settings where key = 'limites'));
end;
$$;

create function public.cambiar_limite(p_clave text, p_valor numeric, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  antes jsonb := (select value from public.app_settings where key = 'limites');
  motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.exigir('configurar', true);
  if p_valor is null or not private.limite_valido(p_clave, p_valor) then
    raise exception 'Ese valor no es válido para este límite' using errcode = '22023';
  end if;
  if motivo is null or length(motivo) < 5 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023';
  end if;
  update public.app_settings set value = jsonb_set(value, array[p_clave], to_jsonb(p_valor))
  where key = 'limites';
  insert into public.audit_logs (actor_id, action, entity, before, after)
  values (auth.uid(), 'cambiar_limite', 'app_settings',
          jsonb_build_object(p_clave, antes -> p_clave),
          jsonb_build_object(p_clave, p_valor, 'motivo', motivo));
end;
$$;

revoke execute on function public.cambiar_limite(text, numeric, text) from public, anon;
grant execute on function public.cambiar_limite(text, numeric, text) to authenticated;
revoke execute on function private.necesita_dueno(text, numeric), private.limite_valido(text, numeric)
  from public, anon, authenticated;
