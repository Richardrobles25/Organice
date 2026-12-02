-- Reseñas (RF-043) · Testimonios para las pantallas de acceso (registro).
--
-- Reseñas reales y publicadas (a ciegas ya resuelto: published_at con fecha) de 4 o 5 estrellas,
-- con un comentario que cabe en la tarjeta. De quien la escribió solo sale el nombre y la inicial
-- del apellido ("Andrea M."); nunca el correo, el teléfono, el proveedor ni la reserva.

create function public.testimonios(p_limite int default 6)
returns table (id uuid, rating int, comment text, author text, event_type text, event_date date)
language sql stable security definer set search_path = '' as $$
  select r.id, r.rating, r.comment,
         split_part(trim(p.full_name), ' ', 1)
           || coalesce(' ' || upper(left(nullif(coalesce(nullif(trim(p.last_name), ''),
                                                         split_part(trim(p.full_name), ' ', 2)), ''), 1)) || '.', ''),
         e.type, e.date
  from public.reviews r
  join public.bookings b on b.id = r.booking_id
  join public.events e on e.id = b.event_id
  join public.profiles p on p.id = b.user_id
  where r.published_at is not null
    and r.rating >= 4
    and char_length(r.comment) between 40 and 220
    and p.status = 'activa'
    and coalesce(trim(p.full_name), '') <> ''
  order by r.published_at desc
  limit least(greatest(coalesce(p_limite, 6), 1), 12)
$$;

revoke execute on function public.testimonios(int) from public;
grant execute on function public.testimonios(int) to anon, authenticated;
