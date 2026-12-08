-- Pieza 1.11 · Filtro de contacto en el chat (anti-fuga de comisión). Mientras el cliente no haya
-- apartado con el anticipo pagado, los teléfonos, correos, enlaces y menciones de WhatsApp u otras
-- redes se ocultan al guardar el mensaje. El mensaje se manda igual, con "[dato oculto]" en su lugar,
-- y queda registrado el intento (solo qué tipo de dato, nunca el texto) para que Soporte vea a quien
-- lo intenta varias veces. Con el anticipo pagado ya no se filtra, porque el contacto se muestra.

-- ============================================================ Detectar y ocultar
-- Patrones (sin distinguir mayúsculas). El teléfono son 8 o más dígitos, aunque vengan separados por
-- espacios, guiones, puntos o paréntesis.
create function private.patron_contacto(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case p_tipo
    when 'correo' then '[[:alnum:]._%+-]+[[:space:]]*(@|\(at\)|\[at\]| arroba )[[:space:]]*[[:alnum:].-]+[[:space:]]*(\.|punto)[[:space:]]*[[:alpha:]]{2,}'
    when 'enlace' then '(https?://[^[:space:]]+|www\.[^[:space:]]+|\m[[:alnum:]-]+\.(com|mx|net|org|me|ly|link|site|app)(\.mx)?\M[^[:space:]]*)'
    when 'telefono' then '\+?[0-9][0-9 ().-]{6,}[0-9]'
    when 'redes' then '(\m(whats ?app|wasap|whats|wa\.me|telegram|instagram|insta|facebook|fb|tiktok|messenger|signal)\M|(^|[[:space:]])@[[:alnum:]._]{3,})'
  end
$$;

create function private.tipos_de_contacto(p_texto text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  tipos text[] := array[]::text[];
  sin_correos text;
begin
  if p_texto is null then
    return tipos;
  end if;
  if p_texto ~* private.patron_contacto('correo') then
    tipos := array_append(tipos, 'correo');
  end if;
  -- Un correo no cuenta además como enlace.
  sin_correos := regexp_replace(p_texto, private.patron_contacto('correo'), ' ', 'gi');
  if sin_correos ~* private.patron_contacto('enlace') then
    tipos := array_append(tipos, 'enlace');
  end if;
  -- Solo cuenta como teléfono si de verdad hay 8 dígitos o más (no "3 a 5 personas" ni una fecha).
  if exists (select 1 from regexp_matches(sin_correos, '(' || private.patron_contacto('telefono') || ')', 'g') m
             where length(regexp_replace(m[1], '[^0-9]', '', 'g')) >= 8) then
    tipos := array_append(tipos, 'telefono');
  end if;
  if sin_correos ~* private.patron_contacto('redes') then
    tipos := array_append(tipos, 'redes');
  end if;
  return tipos;
end;
$$;

create function private.ocultar_contacto(p_texto text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  r text := p_texto;
  m text[];
begin
  r := regexp_replace(r, private.patron_contacto('correo'), '[dato oculto]', 'gi');
  r := regexp_replace(r, private.patron_contacto('enlace'), '[dato oculto]', 'gi');
  -- Solo los números con 8 dígitos o más; los precios y las fechas se quedan.
  for m in select regexp_matches(r, '(' || private.patron_contacto('telefono') || ')', 'g') loop
    if length(regexp_replace(m[1], '[^0-9]', '', 'g')) >= 8 then
      r := replace(r, m[1], '[dato oculto]');
    end if;
  end loop;
  r := regexp_replace(r, private.patron_contacto('redes'), ' [dato oculto]', 'gi');
  return btrim(regexp_replace(r, '  +', ' ', 'g'));
end;
$$;

-- ¿Ya apartó con anticipo? Entonces el contacto se muestra y no se filtra.
create function private.contacto_liberado(p_conversacion uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.conversations c
    join public.bookings b on b.user_id = c.user_id and b.provider_id = c.provider_id
    where c.id = p_conversacion and b.status in ('anticipo_pagado', 'pagada', 'completada'))
$$;

-- ============================================================ Intentos
create table public.contact_attempts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles,
  conversation_id uuid not null references public.conversations on delete cascade,
  message_id uuid,
  kinds text[] not null,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles,
  action text check (action in ('revisado', 'advertido')),
  created_at timestamptz not null default now()
);
comment on table public.contact_attempts is
  'Mensajes del chat en los que alguien quiso pasar su contacto antes de apartar. Solo el tipo, nunca el texto.';
create index contact_attempts_persona on public.contact_attempts (sender_id, created_at desc);
alter table public.contact_attempts enable row level security;

create function private.filtrar_contacto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  tipos text[];
begin
  if new.body is null or private.contacto_liberado(new.conversation_id) then
    return new;
  end if;
  tipos := private.tipos_de_contacto(new.body);
  if cardinality(tipos) > 0 then
    new.body := private.ocultar_contacto(new.body);
    new.contact_filtered := true;
    insert into public.contact_attempts (sender_id, conversation_id, message_id, kinds)
    values (new.sender_id, new.conversation_id, new.id, tipos);
  end if;
  return new;
end;
$$;

create trigger messages_filtro_contacto before insert on public.messages
  for each row execute function private.filtrar_contacto();

-- ============================================================ Panel (Moderación)
create function public.intentos_contacto()
returns table (persona uuid, nombre text, es_proveedor boolean, tipos text[], ultimo timestamptz,
               intentos_30 int, sin_revisar int, advertido timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.exigir('moderar');
  return query
    select a.sender_id,
           coalesce((select pr.name from public.providers pr where pr.owner_id = a.sender_id limit 1),
                    nullif(trim(coalesce(p.full_name, '') || ' ' || coalesce(p.last_name, '')), '')),
           exists (select 1 from public.providers pr where pr.owner_id = a.sender_id),
           array(select distinct k from public.contact_attempts x, unnest(x.kinds) k
                 where x.sender_id = a.sender_id order by k),
           max(a.created_at),
           (count(*) filter (where a.created_at > now() - interval '30 days'))::int,
           (count(*) filter (where a.reviewed_at is null))::int,
           max(a.reviewed_at) filter (where a.action = 'advertido')
    from public.contact_attempts a
    left join public.profiles p on p.id = a.sender_id
    group by a.sender_id, p.full_name, p.last_name
    order by (count(*) filter (where a.reviewed_at is null)) > 0 desc, max(a.created_at) desc;
end;
$$;

create function public.revisar_intentos(p_persona uuid, p_accion text, p_nota text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  perform private.exigir('moderar');
  if p_accion not in ('revisado', 'advertido') then
    raise exception 'Elige qué hacer' using errcode = '22023';
  end if;
  if p_accion = 'advertido' and (nota is null or length(nota) < 5) then
    raise exception 'Escribe el motivo de la advertencia' using errcode = '22023';
  end if;
  update public.contact_attempts
  set reviewed_at = now(), reviewed_by = auth.uid(), action = p_accion
  where sender_id = p_persona and reviewed_at is null;
  if not found then
    raise exception 'No hay intentos sin revisar de esa persona' using errcode = '22023';
  end if;
  if p_accion = 'advertido' then
    insert into public.notifications (user_id, category, type, data)
    values (p_persona, 'sistema', 'aviso', jsonb_build_object(
      'titulo', 'Los datos de contacto se comparten al apartar',
      'texto', 'Vimos que intentaste compartir tu teléfono, correo o redes en el chat antes de apartar. En ORGANICE el contacto se muestra cuando se paga el anticipo, así los dos quedan protegidos. Si se repite, podemos suspender tu cuenta.',
      'enlace', '/terminos'));
  end if;
  insert into public.audit_logs (actor_id, action, entity, entity_id, after)
  values (auth.uid(), 'revisar_intentos_contacto', 'profiles', p_persona,
          jsonb_build_object('accion', p_accion, 'motivo', nota));
end;
$$;

revoke execute on function public.intentos_contacto(), public.revisar_intentos(uuid, text, text)
  from public, anon;
grant execute on function public.intentos_contacto(), public.revisar_intentos(uuid, text, text)
  to authenticated;
revoke execute on function private.tipos_de_contacto(text), private.ocultar_contacto(text),
  private.contacto_liberado(uuid), private.patron_contacto(text) from public, anon, authenticated;
