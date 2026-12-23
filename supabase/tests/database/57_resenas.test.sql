-- Bloque A6 · Reseñas y reputación (RF-043, RF-045, RF-071, RF-120)
begin;
create extension if not exists pgtap with schema extensions;
select plan(75);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', ('a6000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'a6cuenta' || n || '@ejemplo.test', now(), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;

-- Dos negocios de la base de prueba, un cliente con historia y uno nuevo.
create temp table d as
select pg_temp.cuenta(1) as ana, pg_temp.cuenta(2) as nuevo, pg_temp.cuenta(3) as mirona,
  s1.provider_id as negocio, s1.id as servicio, p1.owner_id as dueno, s1.slug,
  s2.provider_id as negocio2, s2.id as servicio2, s2.owner_id as dueno2
from (select s.provider_id, s.id, p.slug from public.services s join public.providers p on p.id = s.provider_id
      where p.status = 'aprobado' and s.active and not exists (
        select 1 from public.reviews r join public.bookings b on b.id = r.booking_id where b.provider_id = p.id)
      order by p.id limit 1) s1
join public.providers p1 on p1.id = s1.provider_id
cross join lateral (select s.provider_id, s.id, p.owner_id from public.services s join public.providers p on p.id = s.provider_id
      where p.status = 'aprobado' and s.active and p.owner_id <> p1.owner_id order by p.id desc limit 1) s2;
insert into public.profiles (id, full_name, last_name) select ana, 'Andrea', 'Medina' from d
  on conflict (id) do update set full_name = 'Andrea', last_name = 'Medina';
update public.profiles set created_at = '2025-03-10' where id = (select ana from d);
insert into public.events (id, user_id, name, type, date) select 'a6000000-0000-4000-8000-0000000000e1', ana, 'Mis XV', 'XV años', current_date from d;
insert into public.events (id, user_id, name, type, date) select 'a6000000-0000-4000-8000-0000000000e2', nuevo, 'Boda', 'Boda', current_date from d;

-- Reservas: `n` identifica cada una; `hace` son los días desde que terminó.
create function pg_temp.reserva(n int, quien uuid, neg uuid, serv uuid, estado text, hace int) returns void language sql as $$
  insert into public.bookings (id, event_id, user_id, provider_id, service_id, resource_id, during, guest_count, status, total,
                               deposit_amount, commission_rate, commission_amount, deposit_paid_at)
  values (('a6000000-0000-4000-8000-0000000000b' || n)::uuid,
    case when quien = (select ana from d) then 'a6000000-0000-4000-8000-0000000000e1'
         else 'a6000000-0000-4000-8000-0000000000e2' end::uuid,
    quien, neg, serv, (select id from public.resources where provider_id = neg limit 1),
    tstzrange(now() - make_interval(days => hace, hours => 6), now() - make_interval(days => hace)),
    50, estado::public.booking_status, 10000, 3000, 0.07, 700, now() - interval '60 days')
$$;
create function pg_temp.r(n int) returns uuid language sql immutable as $$
  select ('a6000000-0000-4000-8000-0000000000b' || n)::uuid
$$;
select pg_temp.reserva(1, ana, negocio, servicio, 'completada', 4) from d;
select pg_temp.reserva(2, ana, negocio2, servicio2, 'completada', 5) from d;
select pg_temp.reserva(3, ana, negocio, servicio, 'completada', 15) from d;
select pg_temp.reserva(4, ana, negocio, servicio, 'pagada', -30) from d;
select pg_temp.reserva(5, nuevo, negocio, servicio, 'confirmada', -40) from d;
update public.bookings set deposit_paid_at = null where id = pg_temp.r(5);
select pg_temp.reserva(6, ana, negocio, servicio, 'completada', 2) from d;
insert into storage.objects (bucket_id, name) select 'publico', 'usuarios/' || ana || '/resenas/foto' || n || '_g.webp' from d, generate_series(1, 6) n;
insert into storage.objects (bucket_id, name) select 'publico', 'usuarios/' || ana || '/resenas/foto1_c.webp' from d;
insert into storage.objects (bucket_id, name) select 'publico', 'usuarios/' || nuevo || '/resenas/ajena.webp' from d;
create function pg_temp.foto(n int) returns text language sql stable as $$
  select 'usuarios/a6000000-0000-4000-8000-000000000001/resenas/foto' || n || '_g.webp'
$$;
grant select on d to anon, authenticated;

-- ============================================================ Quién puede publicar
set local role authenticated;
select pg_temp.como((select ana from d));
select throws_ok($$ insert into public.reviews (booking_id, rating, comment) values (pg_temp.r(1), 5, 'Escribo directo en la tabla.') $$,
  '42501', null, 'Nadie escribe reseñas directo en la tabla');
select throws_ok($$ select public.publicar_resena(pg_temp.r(4), 5, 5, 5, 5, 5, 'Todavía no pasa mi evento.') $$, 'ORNAL', null,
  'Antes del evento no se califica');
select throws_ok($$ select public.publicar_resena(pg_temp.r(3), 5, 5, 5, 5, 5, 'Ya pasó más de dos semanas.') $$, 'ORNAL', null,
  'Después de 14 días tampoco');
select throws_ok($$ select public.publicar_resena(null, 5, 5, 5, 5, 5, 'Sin decir de qué reserva.') $$, 'ORNFD', null, 'Sin reserva no');
select pg_temp.como((select nuevo from d));
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 1, 1, 1, 1, 1, 'Esta reserva no es mía, pero opino.') $$, 'ORNFD', null,
  'Nadie opina con la reserva de otra persona');
select pg_temp.como((select dueno from d));
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Me pongo cinco estrellas yo solo.') $$, 'ORNFD', null,
  'El proveedor no se reseña a sí mismo');

-- ============================================================ Qué se puede escribir
select pg_temp.como((select ana from d));
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 6, 5, 5, 5, 5, 'Todo salió como lo acordamos.') $$, 'ORINV', null, 'Máximo 5 estrellas');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 0, 5, 5, 'Todo salió como lo acordamos.') $$, 'ORINV', null, 'Mínimo 1 en cada tema');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, null, 5, 5, 5, 'Todo salió como lo acordamos.') $$, 'ORINV', null, 'Se califican todos los temas');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, '       Muy bien        ') $$, 'ORINV', null, 'Los espacios no cuentan para los 20 caracteres');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, null) $$, 'ORINV', null, 'Sin comentario no');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, repeat('x', 501)) $$, 'ORINV', null, 'Más de 500 no');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Contrátenlos directo al 311 123 4567, muy buenos') $$, 'ORINV', null, 'Sin teléfonos');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Escríbanles a salon@correo.com, contestan rápido') $$, 'ORINV', null, 'Sin correos');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Con fotos ajenas a mi cuenta.', array['usuarios/' || (select nuevo from d) || '/resenas/ajena.webp']) $$,
  'ORINV', null, 'No se usan fotos de otra cuenta');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Con una foto de otro sitio web.', array['https://otro.test/foto.webp']) $$,
  'ORINV', null, 'Ni enlaces de otro sitio');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Con una foto que nunca se subió.', array[pg_temp.foto(9)]) $$,
  'ORINV', null, 'Ni una que no existe');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Con seis fotos de mi evento.',
  (select array_agg(pg_temp.foto(n)) from generate_series(1, 6) n)) $$, 'ORINV', null, 'Máximo 5 fotos');
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 5, 5, 5, 5, 5, 'Con la misma foto dos veces.', array[pg_temp.foto(1), pg_temp.foto(1)]) $$,
  'ORINV', null, 'Ni la misma dos veces');

-- ============================================================ Publicar a ciegas y editar
select is(public.publicar_resena(pg_temp.r(1), 5, 4, 5, 5, 3, 'Todo salió como lo acordamos el 14/02/2027 de 18:00 a 02:00.', array[pg_temp.foto(1)]) #>> '{resena,publicada}',
  null, 'Se guarda sin publicarse');
select is(public.publicar_resena(pg_temp.r(1), 4, 4, 5, 5, 3, 'Cambié de opinión: estuvo bien, no excelente.', array[pg_temp.foto(1)]) #>> '{resena,estrellas}',
  '4', 'Mientras no se publique se puede cambiar');
select is((select count(*)::int from public.reviews where booking_id = pg_temp.r(1)), 1, 'Y sigue siendo una sola');
select is((select x ->> 'puede' from public.mis_resenas() x where x ->> 'reserva' = pg_temp.r(1)::text), 'true', 'El cliente sabe que aún la puede cambiar');
select is((select count(*)::int from public.mis_resenas()), 4, 'Solo salen sus eventos completados');
select is((select x ->> 'puede' from public.mis_resenas() x where x ->> 'reserva' = pg_temp.r(3)::text), 'false', 'La de hace 15 días ya no se puede');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select is(public.resenas_negocio((select negocio from d)) ->> 'total', '0', 'Nadie la ve antes de publicarse');
select is((select rating_avg from public.providers where id = (select negocio from d)), null, 'Ni cuenta en el promedio');
set local role authenticated;
select pg_temp.como((select dueno from d));
select is(public.reserva_proveedor(pg_temp.r(1)) -> 'resena', 'null'::jsonb, 'El proveedor tampoco sabe que existe');
select is(jsonb_array_length(public.resenas_recibidas() -> 'resenas'), 0, 'Ni sale en sus reseñas');
select lives_ok($$ select public.calificar_cliente(pg_temp.r(1), 4, 5, 4, 3, 'Pagó a tiempo y fue muy amable.') $$, 'El proveedor califica');
select is(jsonb_array_length(public.resenas_recibidas() -> 'resenas'), 1, 'Y se publican las dos juntas');
select is(public.resenas_recibidas() #>> '{resenas,0,reserva}', pg_temp.r(1)::text, 'Con la reserva a la que pertenece');
select pg_temp.como((select ana from d));
select throws_ok($$ select public.publicar_resena(pg_temp.r(1), 1, 1, 1, 1, 1, 'Ahora que vi la suya la cambio.') $$, 'ORNAL', null,
  'Ya publicada no se cambia');
reset role;
select is((select rating_avg from public.providers where id = (select negocio from d)), 4.00, 'El promedio del negocio se calcula solo');
select is((select count(*)::int from public.notifications n, d where n.user_id = d.dueno and n.type = 'resena_nueva' and n.data ->> 'reserva' = pg_temp.r(1)::text), 1,
  'El proveedor recibe un aviso');
select is((select count(*)::int from public.notifications n, d where n.user_id = d.ana and n.type = 'te_calificaron'), 1, 'Y el cliente otro');
select ok(not exists (select 1 from public.notifications n, d where n.user_id = d.ana and n.type = 'te_calificaron' and n.data::text ~ 'amable|estrella'),
  'El aviso del cliente no dice qué le pusieron');

-- A los 14 días se publica sola; el promedio la cuenta y, si se borra, deja de contarla.
insert into public.reviews (booking_id, rating, comment) values (pg_temp.r(3), 1, 'Llegaron dos horas tarde y no avisaron.');
select private.publicar_vencidas();
select is((select rating_avg from public.providers where id = (select negocio from d)), 2.50, 'A los 14 días se publica y cuenta');

-- ============================================================ Lo que ve cualquiera
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
create temp table publico as select public.resenas_negocio((select negocio from d)) as j;
grant select on publico to authenticated;
select is((select j ->> 'total' from publico), '2', 'Cuántas son');
select is((select j -> 'estrellas' from publico), '[0, 1, 0, 0, 1]'::jsonb, 'Cuántas de cada una, de 5 a 1');
select is((select j #>> '{temas,puntualidad}' from publico), '4.0', 'El promedio por tema solo cuenta las que lo calificaron');
select is((select x ->> 'autor' from publico, jsonb_array_elements(j -> 'resenas') x where x ->> 'estrellas' = '4'), 'Andrea M.', 'Quién la escribió, nombre e inicial');
select ok((select not (j -> 'resenas' -> 0 ?| array['reserva', 'user_id', 'booking_id', 'folio']) from publico), 'Sin su reserva ni su cuenta');
select is(jsonb_array_length(public.resenas_negocio((select negocio from d), 4) -> 'resenas'), 1, 'Se filtran por estrellas');
select is(jsonb_array_length(public.resenas_negocio((select negocio from d), null, true) -> 'resenas'), 1, 'Y por las que tienen fotos');
select is(jsonb_array_length(public.resenas_negocio((select negocio from d), null, false, 10) -> 'resenas'), 0, 'Se piden de 10 en 10');
select is(jsonb_array_length(public.resenas_negocio((select negocio from d), null, false, -5) -> 'resenas'), 2, 'Un inicio negativo no truena');
select throws_ok($$ select public.mis_resenas() $$, '42501', null, 'Sin cuenta no hay "mis reseñas"');
select throws_ok($$ select public.mi_reputacion() $$, '42501', null, 'Ni reputación');
reset role;
update public.providers set status = 'suspendido' where id = (select negocio from d);
set local role anon;
select is(public.resenas_negocio((select negocio from d)), null, 'Un negocio suspendido no enseña reseñas');
reset role;
update public.providers set status = 'aprobado' where id = (select negocio from d);

-- ============================================================ Las fotos publicadas no se cambian
set local role authenticated;
select pg_temp.como((select ana from d));
select is(private.foto_de_resena_en_uso(pg_temp.foto(1)), true, 'La foto de una reseña está en uso');
select is(private.foto_de_resena_en_uso(replace(pg_temp.foto(1), '_g', '_c')), true, 'Y su versión chica');
select is(private.foto_de_resena_en_uso(pg_temp.foto(2)), false, 'La que no se usó no');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('publico', replace(pg_temp.foto(1), '_g', '_c')) $$,
  '42501', null, 'No se sube otra en su lugar');

-- ============================================================ La reputación del cliente
select is(public.mi_reputacion() ->> 'promedio', '4.0', 'El cliente ve su promedio');
select is(public.mi_reputacion() ->> 'eventos', '1', 'Varios servicios de la misma fiesta son un solo evento');
select is((public.mi_reputacion() ->> 'desde')::timestamptz, '2025-03-10'::timestamptz, 'Y desde cuándo tiene cuenta');
select ok(public.mi_reputacion()::text !~ 'amable', 'Pero nunca los comentarios');
select is((select count(*)::int from public.client_reviews), 0, 'Tampoco leyendo la tabla');

-- El otro negocio ya tiene su anticipo: ve lo que escribió el primero, sin saber quién fue.
select pg_temp.como((select dueno2 from d));
create temp table cliente as select public.reserva_proveedor(pg_temp.r(2)) -> 'cliente' as c;
select is((select c ->> 'promedio' from cliente), '4.0', 'Otro proveedor con el anticipo pagado ve su promedio');
select is((select c #>> '{temas,acuerdos}' from cliente), '3.0', 'Y cada tema');
select is((select c #>> '{comentarios,0,texto}' from cliente), 'Pagó a tiempo y fue muy amable.', 'Y los comentarios');
select is((select array_agg(k order by k) from cliente, jsonb_object_keys(c -> 'comentarios' -> 0) k), array['cuando', 'estrellas', 'texto'],
  'Sin decir qué negocio lo escribió ni de qué reserva');
select is((select count(*)::int from public.client_reviews where booking_id = pg_temp.r(1)), 0, 'Ni leyendo la tabla');
select pg_temp.como((select dueno from d));
select is(public.reserva_proveedor(pg_temp.r(1)) #> '{cliente,comentarios}', '[]'::jsonb, 'Quien lo escribió no lo ve repetido como si fuera de otro');
select is(public.reserva_proveedor(pg_temp.r(5)) #>> '{cliente,eventos}', '0', 'De un cliente nuevo ve que no tiene eventos');
select isnt(public.reserva_proveedor(pg_temp.r(5)) #>> '{cliente,desde}', null, 'Y desde cuándo está, aunque no haya pagado');
select ok((select c -> 'promedio' = 'null' and c -> 'temas' = 'null' and c -> 'comentarios' = 'null'
           from (select public.reserva_proveedor(pg_temp.r(5)) -> 'cliente' as c) x), 'Pero no su calificación hasta que pague el anticipo');

-- ============================================================ Reportar
create function pg_temp.resena() returns uuid language sql stable as $$ select (j #>> '{resenas,0,id}')::uuid from publico $$;
select pg_temp.como((select dueno from d));
select lives_ok($$ select public.reportar_resena(pg_temp.resena(), 'falso', 'Ese día no trabajamos.') $$, 'El proveedor reporta una reseña');
select throws_ok($$ select public.reportar_resena(pg_temp.resena(), 'spam') $$, 'ORNAL', null, 'Una sola vez');
select throws_ok($$ select public.reportar_resena(pg_temp.resena(), 'no me gusta') $$, 'ORINV', null, 'Con un motivo de la lista');
select throws_ok($$ insert into public.review_reports (review_id, reporter_id, reason) values (pg_temp.resena(), (select dueno from d), 'spam') $$,
  '42501', null, 'Nadie reporta escribiendo directo en la tabla');
select pg_temp.como((select ana from d));
select throws_ok($$ select public.reportar_resena(pg_temp.resena(), 'spam') $$, 'ORNAL', null, 'Nadie reporta la suya');
select lives_ok($$ select public.reportar_calificacion(pg_temp.r(1), 'falso', 'Sí pagué a tiempo.') $$, 'El cliente reporta la que le pusieron');

-- ============================================================ Pedir que califiquen
reset role;
delete from public.notifications where type in ('califica_cliente', 'califica_proveedor');
select private.pedir_calificaciones();
select private.pedir_calificaciones();
select results_eq($$ select type, data ->> 'reserva' from public.notifications
    where type in ('califica_cliente', 'califica_proveedor') and data ->> 'reserva' like 'a6%' order by 1, 2 $$,
  $$ values ('califica_cliente', pg_temp.r(2)::text), ('califica_cliente', pg_temp.r(6)::text), ('califica_proveedor', pg_temp.r(2)::text) $$,
  'Al proveedor al día siguiente y al cliente a los 3 días, una sola vez y solo a quien le falta');

select * from finish();
rollback;
