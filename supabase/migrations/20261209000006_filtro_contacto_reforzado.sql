-- Pieza 1.11 · Filtro de contacto reforzado (auditoría del 08/12/2026). La primera versión se podía
-- burlar escribiendo el teléfono con palabras ("tres once cinco…"), con números de ancho completo,
-- con letras en vez de números ("3l1 555 l234"), separándolo con "_", o escribiendo el correo como
-- "ana [at] gmail [dot] com" o "(arroba)", o las redes como "IG", "face", "wasa" o "guasap".
-- Ahora el texto se normaliza antes de revisarlo y, si después de ocultar los datos todavía queda
-- algo que se reconoce como contacto (por ejemplo, un teléfono dictado con palabras), se oculta el
-- mensaje completo. Precios, fechas, folios y número de invitados siguen pasando.

-- Texto normalizado solo para revisar (nunca se guarda): minúsculas, sin acentos, números de ancho
-- completo a normales, números escritos con palabras a cifras y la "l" o la "o" pegadas a un número.
create function private.normalizar_contacto(p_texto text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  t text := lower(coalesce(p_texto, ''));
  palabra record;
begin
  t := translate(t, 'áéíóúü０１２３４５６７８９', 'aeiouu0123456789');
  for palabra in
    select * from (values
      ('cero', '0'), ('uno', '1'), ('dos', '2'), ('tres', '3'), ('cuatro', '4'), ('cinco', '5'),
      ('seis', '6'), ('siete', '7'), ('ocho', '8'), ('nueve', '9'), ('diez', '10'), ('once', '11'),
      ('doce', '12'), ('trece', '13'), ('catorce', '14'), ('quince', '15'), ('dieciseis', '16'),
      ('diecisiete', '17'), ('dieciocho', '18'), ('diecinueve', '19'), ('veinte', '20'),
      ('veintiuno', '21'), ('veintidos', '22'), ('veintitres', '23'), ('veinticuatro', '24'),
      ('veinticinco', '25'), ('veintiseis', '26'), ('veintisiete', '27'), ('veintiocho', '28'),
      ('veintinueve', '29'), ('treinta', '30'), ('cuarenta', '40'), ('cincuenta', '50'),
      ('sesenta', '60'), ('setenta', '70'), ('ochenta', '80'), ('noventa', '90')) as x(w, n)
  loop
    t := regexp_replace(t, '\m' || palabra.w || '\M', palabra.n, 'g');
  end loop;
  -- "treinta y cuatro" → "30 4": la "y" entre números no separa el teléfono.
  t := regexp_replace(t, '([0-9]) y ([0-9])', '\1 \2', 'g');
  -- Letras que se usan como números cuando van pegadas a uno ("3l1", "55o").
  t := regexp_replace(t, '(?<=[0-9])[li|]|[li|](?=[0-9])', '1', 'g');
  t := regexp_replace(t, '(?<=[0-9])o|o(?=[0-9])', '0', 'g');
  return t;
end;
$$;

create or replace function private.patron_contacto(p_tipo text) returns text
language sql immutable set search_path = '' as $$
  select case p_tipo
    when 'correo' then '[[:alnum:]._%+-]+[[:space:]]*(@|\((at|arroba)\)|\[(at|arroba)\]| arroba | at )[[:space:]]*[[:alnum:].-]+[[:space:]]*(\.|\((dot|punto)\)|\[(dot|punto)\]| punto | dot )[[:space:]]*[[:alpha:]]{2,}'
    when 'enlace' then '(https?://[^[:space:]]+|www\.[^[:space:]]+|\m[[:alnum:]-]+\.(com|mx|net|org|me|ly|link|site|app)(\.mx)?\M[^[:space:]]*)'
    when 'telefono' then '\+?[0-9][0-9 ().\-_]{6,}[0-9]'
    when 'redes' then '(\m(whats ?app|whatsap|watsapp|wasap|wasa|guasap|whats|wa\.me|telegram|instagram|insta|ig|facebook|face|fb|tiktok|messenger|signal|snapchat)\M|(^|[[:space:]])@[[:alnum:]._]{3,})'
  end
$$;

create or replace function private.tipos_de_contacto(p_texto text) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  tipos text[] := array[]::text[];
  t text;
  sin_correos text;
begin
  if p_texto is null then
    return tipos;
  end if;
  t := private.normalizar_contacto(p_texto);
  if t ~* private.patron_contacto('correo') then
    tipos := array_append(tipos, 'correo');
  end if;
  -- Un correo no cuenta además como enlace.
  sin_correos := regexp_replace(t, private.patron_contacto('correo'), ' ', 'gi');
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

create or replace function private.ocultar_contacto(p_texto text) returns text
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
  -- "IG: salonluz", "face = Salón Luz": también el usuario que va después de la red.
  r := regexp_replace(r, '\m(ig|insta|instagram|face|facebook|fb|tiktok|telegram|snapchat)\M[[:space:]]*[:=][[:space:]]*[^[:space:],.;]+',
                      ' [dato oculto]', 'gi');
  r := regexp_replace(r, private.patron_contacto('redes'), ' [dato oculto]', 'gi');
  r := btrim(regexp_replace(r, '  +', ' ', 'g'));
  -- Si aún se reconoce un contacto (dictado con palabras o con letras), se oculta todo el mensaje.
  if cardinality(private.tipos_de_contacto(r)) > 0 then
    r := '[Mensaje oculto: tenía datos de contacto. Se comparten al apartar con el anticipo.]';
  end if;
  return r;
end;
$$;

revoke execute on function private.normalizar_contacto(text) from public, anon, authenticated;
