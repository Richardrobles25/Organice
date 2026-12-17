-- RF-020 · Solo los salones publicados enseñan su dirección completa.
begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (instance_id, id, aud, role, email, created_at, updated_at) values
  ('00000000-0000-0000-0000-000000000000', 'b4000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'dir49@ejemplo.test', now(), now());
insert into public.providers (id, owner_id, name, slug, colonia, status) values
  ('b3000000-0000-4000-8000-000000000001', 'b4000000-0000-4000-8000-000000000001', 'Zyxdir', 'zyx-dir', 'Centro', 'aprobado');
insert into public.services (id, provider_id, category_id, name, active, address_street, address_number,
  address_interior, address_colonia, address_postal_code, address_municipality, address_state)
select v.id::uuid, 'b3000000-0000-4000-8000-000000000001', c.id, v.nombre, v.activo, v.calle, '120', 'B',
       'Bellavista', '63000', 'Tepic', 'Nayarit'
  from (values
    ('b2000000-0000-4000-8000-000000000001', 'Salón Zyxdir', 'salones', true, 'Insurgentes'),
    ('b2000000-0000-4000-8000-000000000002', 'Zyxdir borrador', 'salones', false, 'Insurgentes'),
    ('b2000000-0000-4000-8000-000000000003', 'DJ Zyxdir', 'espectaculos', true, 'Mi casa'),
    ('b2000000-0000-4000-8000-000000000004', 'Salón sin dirección', 'salones', true, null)) v(id, nombre, cat, activo, calle)
  join public.categories c on c.slug = v.cat;

set local role anon;
select is(public.direccion_salon('b2000000-0000-4000-8000-000000000001'),
  'Insurgentes 120, int. B, Col. Bellavista, C.P. 63000, Tepic, Nayarit', 'un salón publicado la enseña completa');
select is(public.direccion_salon('b2000000-0000-4000-8000-000000000002'), null, 'un borrador no');
select is(public.direccion_salon('b2000000-0000-4000-8000-000000000003'), null, 'la de un DJ puede ser su casa: no se enseña');
select is(public.direccion_salon('b2000000-0000-4000-8000-000000000004'), null, 'sin dirección no devuelve nada');
select throws_ok($$ select address_street from public.services $$, '42501', null, 'la calle no se lee de la tabla');
select throws_ok($$ select place from public.services $$, '42501', null, 'ni la dirección en texto');
select results_eq($$ select name, colonia from public.search_services_text('salon zyxdir') $$,
  $$ values ('Salón Zyxdir', 'Bellavista') $$, 'la zona de la búsqueda es la del salón, no la del negocio');
select * from finish();
rollback;
