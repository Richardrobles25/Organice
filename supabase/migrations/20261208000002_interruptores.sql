-- Pieza 1.11 · Interruptores de funciones. Un dueño apaga una parte de la app sin publicar código
-- (por ejemplo, los pagos con OXXO si la pasarela falla), con su código reciente y un motivo. La app
-- los lee al abrir para esconder o pausar esa parte, y la base rechaza lo nuevo mientras esté apagada;
-- lo que ya existía sigue igual.

insert into public.app_settings (key, value)
values ('interruptores', '{"pagos_oxxo": true, "pagos_spei": true, "registro_proveedores": true,
  "reservas": true, "invitaciones": true, "chat": true}')
on conflict (key) do nothing;

-- ¿Está encendida? Si la clave no existe, se toma como encendida.
create function private.interruptor(p_clave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (value ->> p_clave)::boolean from public.app_settings
                   where key = 'interruptores'), true)
$$;

-- Lo que lee la app al abrir (también sin sesión: solo dice qué está encendido).
create function public.interruptores() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select value from public.app_settings where key = 'interruptores'), '{}')
$$;

-- Para el panel: cada interruptor con su último cambio.
create function public.interruptores_detalle()
returns table (clave text, encendido boolean, cambiado timestamptz, por text, motivo text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('configurar');
  return query
    select k.key, k.value::boolean, u.created_at,
           nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           u.after ->> 'motivo'
    from public.app_settings s
    cross join lateral jsonb_each_text(s.value) k
    left join lateral (
      select a.created_at, a.actor_id, a.after from public.audit_logs a
      where a.action = 'cambiar_interruptor' and a.after ->> 'clave' = k.key
      order by a.created_at desc limit 1) u on true
    left join public.profiles p on p.id = u.actor_id
    where s.key = 'interruptores';
end;
$$;

create function public.cambiar_interruptor(p_clave text, p_encendido boolean, p_motivo text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  perform private.exigir('configurar', true);
  if not exists (select 1 from public.app_settings where key = 'interruptores' and value ? p_clave) then
    raise exception 'Ese interruptor no existe' using errcode = '22023';
  end if;
  if p_encendido is null then
    raise exception 'Elige si se enciende o se apaga' using errcode = '22023';
  end if;
  if motivo is null or length(motivo) < 5 then
    raise exception 'Escribe el motivo del cambio' using errcode = '22023';
  end if;
  update public.app_settings
  set value = jsonb_set(value, array[p_clave], to_jsonb(p_encendido)), updated_by = auth.uid(),
      updated_at = now()
  where key = 'interruptores';
  insert into public.audit_logs (actor_id, action, entity, after)
  values (auth.uid(), 'cambiar_interruptor', 'app_settings',
          jsonb_build_object('clave', p_clave, 'encendido', p_encendido, 'motivo', motivo));
end;
$$;

revoke execute on function public.interruptores_detalle(), public.cambiar_interruptor(text, boolean, text)
  from public, anon;
grant execute on function public.interruptores() to anon, authenticated;
grant execute on function public.interruptores_detalle(), public.cambiar_interruptor(text, boolean, text)
  to authenticated;
revoke execute on function private.interruptor(text) from public, anon, authenticated;

-- ============================================================ Lo que frena cada uno
create function private.frenar_si_apagado() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  clave text := tg_argv[0];
begin
  if tg_table_name = 'payments' then
    clave := case new.method when 'oxxo' then 'pagos_oxxo' when 'spei' then 'pagos_spei' end;
  end if;
  if clave is not null and not private.interruptor(clave) then
    raise exception '%', case clave
      when 'pagos_oxxo' then 'Por ahora no se puede pagar en OXXO. Paga con tarjeta o SPEI.'
      when 'pagos_spei' then 'Por ahora no se puede pagar con SPEI. Paga con tarjeta u OXXO.'
      when 'registro_proveedores' then 'El registro de proveedores está en pausa. Vuelve a intentarlo más tarde.'
      when 'reservas' then 'Por ahora no se pueden apartar servicios. Vuelve a intentarlo más tarde.'
      when 'invitaciones' then 'Por ahora no se pueden crear invitaciones. Vuelve a intentarlo más tarde.'
      else 'Por ahora no se pueden mandar mensajes. Vuelve a intentarlo más tarde.' end
      using errcode = 'P0001', hint = 'interruptor:' || clave;
  end if;
  return new;
end;
$$;

create trigger providers_interruptor before insert on public.providers
  for each row execute function private.frenar_si_apagado('registro_proveedores');
create trigger bookings_interruptor before insert on public.bookings
  for each row execute function private.frenar_si_apagado('reservas');
create trigger invitations_interruptor before insert on public.invitations
  for each row execute function private.frenar_si_apagado('invitaciones');
create trigger messages_interruptor before insert on public.messages
  for each row execute function private.frenar_si_apagado('chat');
create trigger payments_interruptor before insert on public.payments
  for each row execute function private.frenar_si_apagado();
