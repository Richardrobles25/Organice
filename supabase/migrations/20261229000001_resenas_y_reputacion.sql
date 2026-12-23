-- Bloque A6 · Reseñas y reputación (RF-043, RF-045, RF-071, RF-120)
--   · El cliente publica su reseña con una función: solo de sus eventos completados, en los 14 días
--     siguientes, sin datos de contacto y con hasta 5 fotos. La puede cambiar mientras no se publique.
--   · El promedio de cada negocio se calcula solo.
--   · El proveedor ve la antigüedad y los eventos del cliente desde que aparta; su promedio, sus temas
--     y los comentarios (sin decir quién los escribió), solo con el anticipo pagado.
--   · El cliente ve su propio promedio, nunca los comentarios.
--   · Reportar una reseña o una calificación: una vez por persona.

-- ============================================================ El promedio del negocio
create function private.recalcular_promedio(p_provider uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  nuevo numeric(3, 2);
begin
  -- Una por una: si se publican dos reseñas al mismo tiempo, la segunda ya cuenta la primera.
  perform 1 from public.providers where id = p_provider for update;
  select round(avg(r.rating), 2) into nuevo
  from public.reviews r join public.bookings b on b.id = r.booking_id
  where b.provider_id = p_provider and r.published_at is not null;
  update public.providers set rating_avg = nuevo where id = p_provider and rating_avg is distinct from nuevo;
end;
$$;

create function private.resena_cambio() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  negocio uuid;
begin
  select provider_id into negocio from public.bookings where id = coalesce(new.booking_id, old.booking_id);
  perform private.recalcular_promedio(negocio);
  return null;
end;
$$;
create trigger reviews_promedio after insert or delete or update of rating, published_at on public.reviews
  for each row execute function private.resena_cambio();

do $$
declare
  n uuid;
begin
  for n in select distinct b.provider_id from public.reviews r join public.bookings b on b.id = r.booking_id loop
    perform private.recalcular_promedio(n);
  end loop;
end;
$$;

-- ============================================================ Fotos de las reseñas
-- `reviews.photos` guarda la ruta en la cubeta `publico` (`usuarios/<cuenta>/resenas/<archivo>`), no
-- el enlace. Una foto de una reseña no se cambia ni se borra desde la cuenta de quien la subió.
create function private.foto_de_resena_en_uso(p_ruta text) returns boolean
language sql stable security definer set search_path = '' as $$
  select split_part(p_ruta, '/', 1) = 'usuarios' and split_part(p_ruta, '/', 3) = 'resenas' and exists (
    select 1 from public.bookings b join public.reviews r on r.booking_id = b.id
    where b.user_id::text = split_part(p_ruta, '/', 2)
      and (p_ruta = any (r.photos) or regexp_replace(p_ruta, '_c(\.[a-z0-9]+)$', '_g\1') = any (r.photos)))
$$;
revoke execute on function private.foto_de_resena_en_uso(text) from public, anon;
grant execute on function private.foto_de_resena_en_uso(text) to authenticated;

alter policy publico_subir on storage.objects
  with check (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name))
    and not private.foto_en_uso(name) and not private.foto_de_resena_en_uso(name));
alter policy publico_cambiar on storage.objects
  using (bucket_id = 'publico' and private.carpeta_de_mi_cuenta(name) and not private.foto_de_resena_en_uso(name))
  with check (bucket_id = 'publico' and private.carpeta_de_mi_cuenta(name) and not private.foto_de_resena_en_uso(name));
alter policy publico_borrar on storage.objects
  using (bucket_id = 'publico'
    and (private.carpeta_de_mi_negocio(name) or private.carpeta_de_mi_cuenta(name))
    and not private.foto_de_resena_en_uso(name));

-- ============================================================ Publicar una reseña (RF-043)
-- Nadie escribe directo en la tabla: todo pasa por la función.
revoke insert on public.reviews from authenticated;
drop policy if exists reviews_crear on public.reviews;

create function private.fin_para_calificar(b public.bookings) returns timestamptz
language sql immutable set search_path = '' as $$
  select upper(b.during) + interval '14 days'
$$;

create function private.json_mi_resena(b public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reserva', b.id,
    'hasta', private.fin_para_calificar(b),
    'puede', b.status = 'completada' and private.fin_para_calificar(b) > now()
             and not exists (select 1 from public.reviews r where r.booking_id = b.id and r.published_at is not null),
    'resena', (select jsonb_build_object('id', r.id, 'estrellas', r.rating, 'puntualidad', r.punctuality,
                        'calidad', r.quality, 'atencion', r.service, 'precio', r.value,
                        'comentario', r.comment, 'fotos', to_jsonb(r.photos), 'publicada', r.published_at,
                        'respuesta', r.reply)
               from public.reviews r where r.booking_id = b.id),
    -- Sin decir cuántas estrellas ni qué escribieron: solo que ya lo calificaron.
    'me_calificaron', exists (select 1 from public.client_reviews c
                              where c.booking_id = b.id and c.published_at is not null),
    'reporte', exists (select 1 from public.review_reports x join public.client_reviews c on c.id = x.client_review_id
                       where c.booking_id = b.id and x.reporter_id = b.user_id))
$$;

create function public.publicar_resena(p_booking uuid, p_rating int, p_puntualidad int, p_calidad int,
                                       p_atencion int, p_precio int, p_comentario text,
                                       p_fotos text[] default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  b public.bookings;
  texto text := btrim(coalesce(p_comentario, ''));
  fotos text[] := coalesce(p_fotos, '{}');
  publicada timestamptz;
begin
  select * into b from public.bookings where id = p_booking and user_id = yo for no key update;
  if b.id is null then
    perform private.error_reserva('ORNFD', 'Reserva no encontrada');
  end if;
  if b.status <> 'completada' then
    perform private.error_reserva('ORNAL', 'Solo se califica después de un evento completado');
  end if;
  if private.fin_para_calificar(b) <= now() then
    perform private.error_reserva('ORNAL', 'Ya pasaron los 14 días para calificar');
  end if;
  select r.published_at into publicada from public.reviews r where r.booking_id = b.id;
  if publicada is not null then
    perform private.error_reserva('ORNAL', 'Tu reseña ya se publicó y no se puede cambiar');
  end if;
  if p_rating is null or p_puntualidad is null or p_calidad is null or p_atencion is null or p_precio is null
     or least(p_rating, p_puntualidad, p_calidad, p_atencion, p_precio) < 1
     or greatest(p_rating, p_puntualidad, p_calidad, p_atencion, p_precio) > 5 then
    perform private.error_reserva('ORINV', 'Las calificaciones van de 1 a 5 estrellas');
  end if;
  if char_length(texto) not between 20 and 500 then
    perform private.error_reserva('ORINV', 'Cuenta cómo te fue en 20 a 500 caracteres');
  end if;
  if cardinality(private.contacto_en_perfil(texto)) > 0 then
    perform private.error_reserva('ORINV', 'Tu reseña es pública: quítale teléfonos, correos, enlaces y redes sociales');
  end if;
  if cardinality(fotos) > 5 or cardinality(fotos) <> (select count(distinct f) from unnest(fotos) f) then
    perform private.error_reserva('ORINV', 'Puedes subir hasta 5 fotos distintas');
  end if;
  -- Solo fotos que esta cuenta subió para sus reseñas.
  if exists (select 1 from unnest(fotos) f
             where f is null or f !~ ('^usuarios/' || yo || '/resenas/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$')
                or not exists (select 1 from storage.objects o where o.bucket_id = 'publico' and o.name = f)) then
    perform private.error_reserva('ORINV', 'No encontramos una de tus fotos. Quítala y súbela de nuevo');
  end if;

  insert into public.reviews (booking_id, rating, punctuality, quality, service, value, comment, photos)
  values (b.id, p_rating, p_puntualidad, p_calidad, p_atencion, p_precio, texto, fotos)
  on conflict (booking_id) do update
    set rating = excluded.rating, punctuality = excluded.punctuality, quality = excluded.quality,
        service = excluded.service, value = excluded.value, comment = excluded.comment, photos = excluded.photos
    where reviews.published_at is null;
  return private.json_mi_resena(b);
end;
$$;

-- Los eventos completados de quien pregunta: qué le falta calificar, qué escribió y si ya se publicó.
create function public.mis_resenas() returns setof jsonb
language sql stable security definer set search_path = '' as $$
  select private.json_mi_resena(b) from public.bookings b
  where b.user_id = auth.uid() and b.status = 'completada'
  order by upper(b.during) desc
$$;

-- ============================================================ Las reseñas de un negocio
create function private.resumen_resenas(p_provider uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*), 'promedio', round(avg(r.rating), 1),
    -- De 5 a 1 estrella.
    'estrellas', jsonb_build_array(count(*) filter (where r.rating = 5), count(*) filter (where r.rating = 4),
      count(*) filter (where r.rating = 3), count(*) filter (where r.rating = 2), count(*) filter (where r.rating = 1)),
    'con_fotos', count(*) filter (where cardinality(r.photos) > 0),
    'temas', jsonb_build_object('puntualidad', round(avg(r.punctuality), 1), 'calidad', round(avg(r.quality), 1),
      'atencion', round(avg(r.service), 1), 'precio', round(avg(r.value), 1)))
  from public.reviews r join public.bookings b on b.id = r.booking_id
  where b.provider_id = p_provider and r.published_at is not null
$$;

create function private.json_resena(r public.reviews, b public.bookings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', r.id, 'estrellas', r.rating, 'comentario', r.comment, 'fotos', to_jsonb(r.photos),
    'respuesta', r.reply, 'publicada', r.published_at, 'autor', private.nombre_corto(b.user_id),
    'servicio', (select s.name from public.services s where s.id = b.service_id),
    'evento', (select e.type from public.events e where e.id = b.event_id),
    'fecha', lower(b.during),
    'mia', b.user_id is not distinct from auth.uid(),
    'reportada', auth.uid() is not null and exists (
      select 1 from public.review_reports x where x.review_id = r.id and x.reporter_id = auth.uid()))
$$;

-- El resumen y 10 reseñas, las más recientes primero. `null` si el negocio no es público (su dueño sí las ve).
create function public.resenas_negocio(p_provider uuid, p_estrellas int default null,
                                       p_con_fotos boolean default false, p_desde int default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select private.resumen_resenas(p.id) || jsonb_build_object('resenas', coalesce((
      select jsonb_agg(x.j order by x.published_at desc, x.id) from (
        select r.id, r.published_at, private.json_resena(r, b) as j
        from public.reviews r join public.bookings b on b.id = r.booking_id
        where b.provider_id = p.id and r.published_at is not null
          and (p_estrellas is null or r.rating = p_estrellas)
          and (not coalesce(p_con_fotos, false) or cardinality(r.photos) > 0)
        order by r.published_at desc, r.id
        limit 10 offset least(greatest(coalesce(p_desde, 0), 0), 10000)) x), '[]'::jsonb))
  from public.providers p
  where p.id = p_provider and (p.status = 'aprobado' or p.owner_id = auth.uid())
$$;

-- Para el proveedor: todas las de sus negocios, con la reserva de cada una.
create function public.resenas_recibidas() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.resumen_resenas(p.id) || jsonb_build_object('resenas', coalesce((
      select jsonb_agg(x.j order by x.published_at desc, x.id) from (
        select r.id, r.published_at, private.json_resena(r, b)
          || jsonb_build_object('reserva', b.id, 'respondida', r.replied_at) as j
        from public.reviews r join public.bookings b on b.id = r.booking_id
        where b.provider_id = p.id and r.published_at is not null
        order by r.published_at desc, r.id
        limit 200) x), '[]'::jsonb))
  from public.providers p
  where p.owner_id = auth.uid()
  order by p.created_at
  limit 1
$$;

-- ============================================================ Reputación del cliente (RF-071, RF-120)
create function private.reputacion_cliente(p_cliente uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'desde', (select pr.created_at from public.profiles pr where pr.id = p_cliente),
    -- Una fiesta con tres servicios es un solo evento.
    'eventos', (select count(distinct b.event_id) from public.bookings b
                where b.user_id = p_cliente and b.status = 'completada'),
    'promedio', round(avg(c.rating), 1), 'calificaciones', count(c.id),
    'temas', jsonb_build_object('pagos', round(avg(c.payment_punctuality), 1), 'trato', round(avg(c.respect), 1),
                                'acuerdos', round(avg(c.agreements), 1)))
  from public.client_reviews c join public.bookings b on b.id = c.booking_id
  where b.user_id = p_cliente and c.published_at is not null
$$;

-- Lo que el cliente ve de sí mismo: nunca los comentarios.
create function public.mi_reputacion() returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.reputacion_cliente(auth.uid()) where auth.uid() is not null
$$;

-- La tabla solo se lee para las calificaciones del propio negocio: las de otros proveedores llegan por
-- `reserva_proveedor`, sin la reserva, para no decir quién las escribió.
alter policy client_reviews_ver on public.client_reviews
  using (private.booking_is_for_my_business(booking_id)
         or (select private.tiene_permiso('moderar')));

-- ============================================================ Publicar a ciegas
-- Si los dos califican en el mismo instante, uno espera al otro: así siempre se publican juntas.
create or replace function private.publicar_a_ciegas(p_booking uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.bookings where id = p_booking for no key update;
  if exists (select 1 from public.reviews where booking_id = p_booking)
     and exists (select 1 from public.client_reviews where booking_id = p_booking) then
    update public.reviews set published_at = now() where booking_id = p_booking and published_at is null;
    update public.client_reviews set published_at = now() where booking_id = p_booking and published_at is null;
  end if;
end;
$$;

-- ============================================================ Avisos
-- Al proveedor cuando ya puede leer la reseña; al cliente cuando ya cuenta una calificación nueva.
create function private.avisar_publicada() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  b public.bookings;
  p public.providers;
begin
  select * into b from public.bookings where id = new.booking_id;
  select * into p from public.providers where id = b.provider_id;
  if tg_table_name = 'reviews' then
    perform private.avisar(p.owner_id, 'resena_nueva',
      jsonb_build_object('reserva', b.id, 'cliente', private.nombre_corto(b.user_id)));
  else
    perform private.avisar(b.user_id, 'te_calificaron', jsonb_build_object('reserva', b.id, 'negocio', p.name));
  end if;
  return null;
end;
$$;
create trigger reviews_avisar after update of published_at on public.reviews
  for each row when (old.published_at is null and new.published_at is not null)
  execute function private.avisar_publicada();
create trigger client_reviews_avisar after update of published_at on public.client_reviews
  for each row when (old.published_at is null and new.published_at is not null)
  execute function private.avisar_publicada();

-- Pide calificar: al proveedor 1 día después del evento y al cliente 3 días después, una sola vez.
create function private.pedir_calificaciones() returns int
language plpgsql security definer set search_path = '' as $$
declare
  n int;
  m int;
begin
  perform private.avisar(p.owner_id, 'califica_cliente',
      jsonb_build_object('reserva', b.id, 'cliente', private.nombre_corto(b.user_id)))
  from public.bookings b join public.providers p on p.id = b.provider_id
  where b.status = 'completada' and upper(b.during) between now() - interval '14 days' and now() - interval '1 day'
    and not exists (select 1 from public.client_reviews c where c.booking_id = b.id)
    and not exists (select 1 from public.notifications x where x.user_id = p.owner_id
                    and x.type = 'califica_cliente' and x.data ->> 'reserva' = b.id::text);
  get diagnostics n = row_count;
  perform private.avisar(b.user_id, 'califica_proveedor',
      jsonb_build_object('reserva', b.id, 'negocio', p.name))
  from public.bookings b join public.providers p on p.id = b.provider_id
  where b.status = 'completada' and upper(b.during) between now() - interval '14 days' and now() - interval '3 days'
    and not exists (select 1 from public.reviews r where r.booking_id = b.id)
    and not exists (select 1 from public.notifications x where x.user_id = b.user_id
                    and x.type = 'califica_proveedor' and x.data ->> 'reserva' = b.id::text);
  get diagnostics m = row_count;
  return n + m;
end;
$$;

-- ============================================================ Reportar (RF-045, RF-120)
alter table public.review_reports add column note text check (char_length(note) <= 300);
create unique index review_reports_una_por_persona on public.review_reports (reporter_id, review_id)
  where review_id is not null;
create unique index review_reports_una_por_cliente on public.review_reports (reporter_id, client_review_id)
  where client_review_id is not null;
revoke insert on public.review_reports from authenticated;
drop policy if exists review_reports_crear on public.review_reports;

create function private.crear_reporte(p_review uuid, p_calificacion uuid, p_motivo text, p_nota text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  yo uuid := auth.uid();
  nota text := nullif(btrim(coalesce(p_nota, '')), '');
begin
  if p_motivo is null or p_motivo not in ('ofensivo', 'falso', 'spam', 'competencia_desleal') then
    perform private.error_reserva('ORINV', 'Elige por qué la reportas');
  end if;
  if char_length(nota) > 300 then
    perform private.error_reserva('ORINV', 'El detalle puede tener hasta 300 caracteres');
  end if;
  if (select count(*) from public.review_reports
      where reporter_id = yo and created_at > now() - interval '1 day') >= 20 then
    perform private.error_reserva('ORNAL', 'Ya mandaste muchos reportes hoy. Inténtalo mañana');
  end if;
  insert into public.review_reports (review_id, client_review_id, reporter_id, reason, note)
  values (p_review, p_calificacion, yo, p_motivo, nota);
exception when unique_violation then
  perform private.error_reserva('ORNAL', 'Ya la reportaste. La estamos revisando');
end;
$$;

-- Una reseña publicada, cualquiera con cuenta menos quien la escribió.
create function public.reportar_resena(p_review uuid, p_motivo text, p_nota text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  autor uuid;
begin
  select b.user_id into autor from public.reviews r join public.bookings b on b.id = r.booking_id
  where r.id = p_review and r.published_at is not null;
  if autor is null then
    perform private.error_reserva('ORNFD', 'Reseña no encontrada');
  end if;
  if autor = auth.uid() then
    perform private.error_reserva('ORNAL', 'No puedes reportar tu propia reseña');
  end if;
  perform private.crear_reporte(p_review, null, p_motivo, p_nota);
end;
$$;

-- La calificación que un proveedor le puso al cliente en esa reserva: la reporta sin leerla.
create function public.reportar_calificacion(p_booking uuid, p_motivo text, p_nota text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  calificacion uuid;
begin
  select c.id into calificacion from public.client_reviews c join public.bookings b on b.id = c.booking_id
  where b.id = p_booking and b.user_id = auth.uid() and c.published_at is not null;
  if calificacion is null then
    perform private.error_reserva('ORNFD', 'Calificación no encontrada');
  end if;
  perform private.crear_reporte(null, calificacion, p_motivo, p_nota);
end;
$$;

-- ============================================================ El cliente en la reserva del proveedor
CREATE OR REPLACE FUNCTION public.reserva_proveedor(p_booking uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  b public.bookings;
  p public.providers;
  pagado_conmigo boolean;
  reputacion jsonb;
  salida jsonb;
begin
  b := private.reserva_de_mi_negocio(p_booking);
  select * into p from public.providers where id = b.provider_id;
  -- Contacto y calificación del cliente: solo con el anticipo pagado (anti-fuga, RF-071 y RF-120).
  pagado_conmigo := private.client_has_paid_me(b.user_id);
  reputacion := private.reputacion_cliente(b.user_id);
  select jsonb_build_object(
    'id', b.id, 'folio', b.folio, 'status', b.status,
    'servicio', private.nombre_con_paquete(b.id, s.name), 'servicioId', s.id, 'tipoEvento', coalesce(e.type, e.name), 'evento', e.name,
    'dia', (lower(b.during) at time zone p.time_zone)::date, 'dias', b.days, 'turno', sh.name,
    'inicio', lower(b.during), 'fin', upper(b.during), 'zona', p.time_zone,
    'invitados', b.guest_count, 'capacidadMin', s.capacity_min, 'capacidadMax', s.capacity_max,
    'notas', case when pagado_conmigo then b.notes else private.ocultar_contacto(b.notes) end,
    'total', b.total, 'anticipo', b.deposit_amount,
    'pagado', case b.status when 'pagada' then b.total when 'completada' then b.total
                            when 'anticipo_pagado' then b.deposit_amount else 0 end,
    'paquete', private.json_paquete(b.id),
    'extras', private.json_extras(b.id),
    'comisionTasa', b.commission_rate, 'comision', b.commission_amount,
    'recibes', b.total - b.commission_amount,
    'anticipoVence', b.deposit_due_at, 'anticipoPagadoEl', b.deposit_paid_at, 'saldoVence', b.balance_due_at,
    'sinMultaHasta', b.provider_free_cancel_until, 'creada', b.created_at, 'confirmada', b.confirmed_at,
    'canceladaEl', b.cancelled_at, 'cancelo', b.cancelled_by, 'motivoCancelacion', b.cancel_reason,
    'multaPct', private.multa_proveedor(),
    'multa', (select jsonb_build_object('monto', pp.amount, 'estado', pp.status)
              from public.provider_penalties pp where pp.booking_id = b.id),
    'cliente', jsonb_build_object(
      'nombre', private.nombre_corto(b.user_id),
      'nombreCompleto', case when pagado_conmigo then nullif(btrim(concat_ws(' ', pr.full_name, pr.last_name)), '') end,
      'reservas', (select count(*) from public.bookings x where x.user_id = b.user_id
                   and x.status in ('anticipo_pagado', 'pagada', 'completada')),
      -- Antigüedad y eventos: desde que aparta. Lo demás, con el anticipo pagado.
      'desde', reputacion -> 'desde', 'eventos', reputacion -> 'eventos',
      'promedio', case when pagado_conmigo then reputacion -> 'promedio' end,
      'calificaciones', case when pagado_conmigo then reputacion -> 'calificaciones' end,
      'temas', case when pagado_conmigo then reputacion -> 'temas' end,
      -- Los de otros negocios, sin decir cuál los escribió ni de qué evento.
      'comentarios', case when pagado_conmigo then coalesce((
          select jsonb_agg(jsonb_build_object('estrellas', c.rating, 'texto', c.comment,
                   'cuando', to_char(c.published_at at time zone p.time_zone, 'YYYY-MM')) order by c.published_at desc, c.id)
          from (select cr.* from public.client_reviews cr
                join public.bookings x on x.id = cr.booking_id
                join public.providers otro on otro.id = x.provider_id
                where x.user_id = b.user_id and otro.owner_id <> p.owner_id
                  and cr.published_at is not null and cr.comment is not null
                order by cr.published_at desc, cr.id limit 20) c), '[]'::jsonb) end,
      'telefono', case when pagado_conmigo then pr.phone end,
      'correo', case when pagado_conmigo then u.email::text end),
    'cambioPendiente', (select jsonb_build_object('id', c.id, 'antes', c.before, 'despues', c.after,
                              'pedidoPor', case when c.requested_by = b.user_id then 'cliente' else 'proveedor' end,
                              'creado', c.created_at)
                        from public.booking_changes c where c.booking_id = b.id and c.status = 'solicitado' limit 1),
    'historial', coalesce((select jsonb_agg(h order by h ->> 'fecha') from (
        select jsonb_build_object('fecha', b.created_at, 'texto', 'Apartó la fecha') h
        union all select jsonb_build_object('fecha', b.confirmed_at, 'texto', 'Se confirmó al instante') where b.confirmed_at is not null
        union all select jsonb_build_object('fecha', b.deposit_paid_at, 'texto', 'Llegó el anticipo') where b.deposit_paid_at is not null
        union all select jsonb_build_object('fecha', c.created_at, 'texto',
                    case when c.after ? 'notas' then 'Cambiaste las notas'
                         when c.after ? 'invitados' then 'Cambio de invitados: ' || (c.before ->> 'invitados') || ' a ' || (c.after ->> 'invitados')
                         else 'Cambio de fecha' end
                    || case c.status when 'solicitado' then ' (espera respuesta)' when 'rechazado' then ' (rechazado)' else '' end)
          from public.booking_changes c where c.booking_id = b.id
        union all select jsonb_build_object('fecha', b.cancelled_at, 'texto',
                    'Cancelada por ' || case b.cancelled_by when 'proveedor' then 'ti' else 'el cliente' end)
          where b.cancelled_at is not null) x), '[]'::jsonb),
    'miCalificacion', (select jsonb_build_object('rating', cr.rating, 'pagos', cr.payment_punctuality,
                              'trato', cr.respect, 'acuerdos', cr.agreements, 'comentario', cr.comment,
                              'publicada', cr.published_at)
                       from public.client_reviews cr where cr.booking_id = b.id),
    'puedeCalificar', b.status = 'completada' and upper(b.during) > now() - interval '14 days'
                      and not exists (select 1 from public.client_reviews cr where cr.booking_id = b.id),
    'resena', (select private.json_resena(r, b)
                      || jsonb_build_object('rating', r.rating, 'respondida', r.replied_at)
               from public.reviews r where r.booking_id = b.id and r.published_at is not null)
  ) into salida
  from public.services s
  join public.events e on e.id = b.event_id
  left join public.shifts sh on sh.id = b.shift_id
  left join public.profiles pr on pr.id = b.user_id
  left join auth.users u on u.id = b.user_id
  where s.id = b.service_id;
  return salida;
end;
$function$;

-- ============================================================ Permisos
revoke execute on function private.recalcular_promedio(uuid), private.resena_cambio(),
  private.fin_para_calificar(public.bookings), private.json_mi_resena(public.bookings),
  private.resumen_resenas(uuid), private.json_resena(public.reviews, public.bookings),
  private.reputacion_cliente(uuid), private.avisar_publicada(), private.pedir_calificaciones(),
  private.crear_reporte(uuid, uuid, text, text) from public, anon, authenticated;
revoke execute on function
  public.publicar_resena(uuid, int, int, int, int, int, text, text[]), public.mis_resenas(),
  public.resenas_negocio(uuid, int, boolean, int), public.resenas_recibidas(), public.mi_reputacion(),
  public.reportar_resena(uuid, text, text), public.reportar_calificacion(uuid, text, text)
  from public, anon;
grant execute on function public.resenas_negocio(uuid, int, boolean, int) to anon, authenticated;
grant execute on function
  public.publicar_resena(uuid, int, int, int, int, int, text, text[]), public.mis_resenas(),
  public.resenas_recibidas(), public.mi_reputacion(),
  public.reportar_resena(uuid, text, text), public.reportar_calificacion(uuid, text, text)
  to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('pedir-calificaciones', '37 * * * *', 'select private.pedir_calificaciones()');
  end if;
end;
$$;
