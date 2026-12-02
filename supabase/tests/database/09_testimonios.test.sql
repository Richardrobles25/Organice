-- Testimonios de la pantalla de registro: solo reseñas publicadas, buenas y sin datos de contacto.
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

set local role anon;

select ok((select count(*) from public.testimonios()) > 0,
  'Sin cuenta se ven testimonios (el seed tiene reseñas publicadas)');
select is((select count(*) from public.testimonios() t
            join public.reviews r on r.id = t.id where r.published_at is null), 0::bigint,
  'Nunca sale una reseña sin publicar');
select is((select count(*) from public.testimonios() where rating < 4), 0::bigint,
  'Solo reseñas de 4 o 5 estrellas');
select is((select count(*) from public.testimonios() where author !~ '^\S+( \S\.)?$'), 0::bigint,
  'De la autora solo sale el nombre y la inicial del apellido');
select is((select count(*) from public.testimonios(50)), least(12, (select count(*) from public.testimonios(12))),
  'Nunca devuelve más de 12');
select is((select count(*) from public.testimonios(2)), 2::bigint, 'Respeta el límite pedido');

reset role;
select * from finish();
rollback;
