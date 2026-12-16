-- Bloque B1 · RF-062 y RF-085: datos de los permisos, folios repetidos y vencidos.
begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

create function pg_temp.cuenta(n int) returns uuid language sql as $$
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000',
          ('9d000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
          'authenticated', 'authenticated', 'comprobar' || n || '@ejemplo.test',
          jsonb_build_object('full_name', 'Prueba'), now(), now())
  returning id
$$;
create function pg_temp.como(quien uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated', 'aal', 'aal2',
    'amr', json_build_array(json_build_object('method', 'totp', 'timestamp', extract(epoch from now())::bigint)))::text, true)
$$;
create temp table c as select pg_temp.cuenta(1) as uno, pg_temp.cuenta(2) as dos, pg_temp.cuenta(3) as soporte,
  pg_temp.cuenta(4) as finanzas;
update public.user_roles set role = 'soporte' where profile_id = (select soporte from c);
update public.user_roles set role = 'finanzas' where profile_id = (select finanzas from c);
insert into public.staff_members (profile_id) select soporte from c union all select finanzas from c;

-- Dos negocios de catering, cada uno con su aviso sanitario.
create temp table p (quien text, id uuid, servicio uuid, requisito uuid);
grant select on c to authenticated;
grant select, insert on p to authenticated;
create function pg_temp.alta(q text, cuenta uuid) returns void language plpgsql as $$
declare neg uuid; ser uuid; req uuid;
begin
  perform pg_temp.como(cuenta);
  neg := public.guardar_negocio('Banquetes ' || q, array['catering'], 'Nayarit', 'Tepic', null,
    'America/Mazatlan', '3115550111', null);
  ser := public.guardar_servicio(null, '{"nombre": "Banquete", "categoria": "catering", "publicar": false,
    "tarifas": [{"unidad": "persona", "monto": 200}]}'::jsonb);
  select r.id into req from public.requisitos_servicio(ser) r where r.codigo = 'aviso_sanitario';
  perform public.guardar_permiso(ser, req, 'proveedores/' || neg || '/documentos/permisos/a.pdf', 'a.pdf', 10);
  insert into p select q, r.permiso, ser, req from public.requisitos_servicio(ser) r where r.id = req;
end $$;
set local role authenticated;
select pg_temp.alta('uno', (select uno from c));
select pg_temp.alta('dos', (select dos from c));

-- El proveedor.
select pg_temp.como((select uno from c));
select throws_ok(format($$ select public.datos_permiso(%L, 'A-1', 'Uno', current_date - 5) $$,
  (select id from p where quien = 'uno')), '22023', 'Este permiso ya venció. Sube el vigente',
  'el proveedor no manda un permiso vencido');
select throws_ok(format($$ select public.datos_permiso(%L, 'A-1', ' ', null) $$,
  (select id from p where quien = 'uno')), '22023', null, 'el nombre es obligatorio');
select throws_ok(format($$ select public.datos_permiso(%L, 'A-1', 'Uno', null) $$,
  (select id from p where quien = 'dos')), '42501', null, 'no captura datos de otro negocio');
select lives_ok(format($$ select public.datos_permiso(%L, 'COF-0123/26', 'Banquetes uno', current_date + 90) $$,
  (select id from p where quien = 'uno')), 'guarda los datos de su permiso');
select is((select folio || ' ' || titular || ' ' || (vence = current_date + 90)
  from public.requisitos_servicio((select servicio from p where quien = 'uno')) where permiso is not null),
  'COF-0123/26 Banquetes uno true', 'y los vuelve a ver');
select throws_ok(format($$ select public.admin_comprobar_permiso(%L) $$, (select id from p where quien = 'uno')),
  '42501', null, 'el proveedor no usa la comprobación del equipo');
select throws_ok(format($$ select public.admin_datos_permiso(%L, 'X', 'Uno', null) $$,
  (select id from p where quien = 'uno')), '42501', null, 'ni sus funciones de captura');

-- El equipo.
select pg_temp.como((select finanzas from c));
select throws_ok(format($$ select public.admin_comprobar_permiso(%L) $$, (select id from p where quien = 'uno')),
  '42501', null, 'finanzas no comprueba permisos');
select pg_temp.como((select soporte from c));
select is(public.admin_comprobar_permiso((select id from p where quien = 'uno')) -> 'repetido', '[]'::jsonb,
  'folio sin repetir');
select is(public.admin_datos_permiso((select id from p where quien = 'dos'), 'cof 0123 26', 'Otro', null) -> 'repetido',
  '["Banquetes uno"]'::jsonb, 'avisa que otro negocio usó el folio, aunque esté escrito distinto');
select is(public.admin_datos_permiso((select id from p where quien = 'dos'), null, 'Otro', null) -> 'repetido',
  '[]'::jsonb, 'sin folio no hay repetidos');
select is(public.admin_datos_permiso((select id from p where quien = 'dos'), 'Z', 'Otro', current_date - 30) -> 'vencido',
  'true'::jsonb, 'el equipo sí puede anotar que ya venció');
select throws_ok(format($$ select public.admin_revisar_permiso(%L, 'aprobado', null) $$,
  (select id from p where quien = 'dos')), '22023', 'Este permiso ya venció. Pide que suban el vigente',
  'un permiso vencido no se aprueba');
select lives_ok(format($$ select public.admin_revisar_permiso(%L, 'correcciones', 'Está vencido') $$,
  (select id from p where quien = 'dos')), 'pero sí se puede pedir corrección');
select lives_ok(format($$ select public.admin_revisar_permiso(%L, 'aprobado', null) $$,
  (select id from p where quien = 'uno')), 'el vigente se aprueba');

-- Con lo aprobado no se juega, y un archivo nuevo empieza sin datos.
select pg_temp.como((select uno from c));
select throws_ok(format($$ select public.datos_permiso(%L, 'B', 'Uno', null) $$,
  (select id from p where quien = 'uno')), '22023', null, 'lo aprobado ya no se cambia');
select pg_temp.como((select dos from c));
select public.guardar_permiso(servicio, requisito, replace((select file_path from public.provider_permits x where x.id = p.id), 'a.pdf', 'b.pdf'), 'b.pdf', 10)
  from p where quien = 'dos';
select is((select titular from public.requisitos_servicio((select servicio from p where quien = 'dos')) where permiso is not null),
  null, 'al subir otro archivo se piden sus datos otra vez');
select * from finish();
rollback;
