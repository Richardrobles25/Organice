-- Anti-fuga · El contacto no se comparte nunca, ni con el anticipo pagado: lo que se escribe en una
-- reserva también se guarda sin teléfonos ni correos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create temp table d as
select b.id as reserva, b.user_id as cliente, p.owner_id as dueno, b.provider_id as proveedor
from public.bookings b join public.providers p on p.id = b.provider_id
where b.status = 'anticipo_pagado' and p.owner_id <> b.user_id limit 1;
grant select on d to authenticated;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true)
$$;
insert into public.provider_contacts (provider_id, phone, whatsapp, email)
values ((select proveedor from d), '3111112233', '+523111112233', 'negocio@ejemplo.test')
on conflict (provider_id) do update set phone = excluded.phone;
update public.profiles set phone = '3114445566' where id = (select cliente from d);
update public.bookings set notes = 'Llámame al 311 444 5566, somos 120', cancel_reason = 'Mejor escríbeme a ana@gmail.com'
where id = (select reserva from d);

select is((select count(*)::int from d), 1, 'Hay una reserva con el anticipo pagado para probar');
select is((select notes from public.bookings where id = (select reserva from d)),
  'Llámame al [dato oculto], somos 120', 'Las notas se guardan sin el teléfono');
select is((select cancel_reason from public.bookings where id = (select reserva from d)),
  'Mejor escríbeme a [dato oculto]', 'El motivo de cancelar, sin el correo');

set local role authenticated;
select pg_temp.como((select cliente from d));
select is((select count(*)::int from public.provider_contacts), 0, 'El cliente que ya pagó no lee el contacto del proveedor');
select ok((select to_jsonb(m)::text !~ '3111112233|negocio@' from public.mis_reservas() m where m.id = (select reserva from d)),
  'Ni le llega en Mis reservas');
select pg_temp.como((select dueno from d));
select is((select count(*)::int from public.provider_contacts where provider_id = (select proveedor from d)), 1,
  'El proveedor sí ve y edita el suyo');
select ok(public.reserva_proveedor((select reserva from d))::text !~ '3114445566|@',
  'Al proveedor no le llega el teléfono ni el correo del cliente');
select isnt(public.reserva_proveedor((select reserva from d)) -> 'cliente' ->> 'nombreCompleto', null,
  'Pero sí su nombre completo');
reset role;

select * from finish();
rollback;
