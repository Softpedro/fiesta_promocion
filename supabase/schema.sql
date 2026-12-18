-- Votación Promoción 2027 · ejecutar en Supabase → SQL Editor
-- Se puede volver a ejecutar sin perder datos.
--
-- Cómo funciona: la familia elige al estudiante de la lista, escribe su DNI y los datos
-- de quien vota (nombre, apellidos, celular). Si el DNI coincide, se registra el voto. Si vuelven a votar con el DNI correcto,
-- el voto se CAMBIA (cuenta el último). Tras 5 DNI incorrectos para un mismo
-- estudiante, se bloquea 15 minutos. Después de la hora de cierre (tabla "ajustes")
-- no se aceptan más votos.

-- ---------- Paso único: quitar la versión demo anterior ----------
-- La primera versión de "votos" tenía la columna "intento" (votos de prueba). Si la tabla
-- todavía tiene esa forma, se elimina. En la versión actual no hace nada y no borra votos.
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'votos' and column_name = 'intento') then
    drop table public.votos cascade;
  end if;
end $$;
drop function if exists public.registrar_voto(text, text, text, text, text);
drop function if exists public.votar(text, text, text);
drop function if exists public.votar(text, text, text, text, text, text);   -- versión sin local

-- ---------- Estudiantes ----------
create table if not exists public.estudiantes (
  id      bigserial primary key,
  nombre  text not null unique check (nombre = btrim(regexp_replace(nombre, '\s+', ' ', 'g')) and nombre <> ''),
  activo  boolean not null default true   -- false = no aparece en la lista ni cuenta en el total
);
-- DNI del estudiante (8 dígitos). Nunca sale de la base: solo se compara.
alter table public.estudiantes add column if not exists dni text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'estudiantes_dni_formato') then
    alter table public.estudiantes add constraint estudiantes_dni_formato check (dni ~ '^[0-9]{8}$');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'estudiantes_dni_unico') then
    alter table public.estudiantes add constraint estudiantes_dni_unico unique (dni);
  end if;
end $$;

-- ---------- Votos ----------
-- Un registro por cada vez que una familia vota. "vigente" marca el voto que cuenta
-- (el último); los anteriores quedan como historial de cambios.
create table if not exists public.votos (
  id          bigserial primary key,
  creado_en   timestamptz not null default now(),
  estudiante  text not null references public.estudiantes (nombre) on update cascade on delete restrict,
  proveedor   text not null,
  vigente     boolean not null
);
-- Quién votó: el apoderado(a). Su nombre sale en los resultados; el celular solo lo ve el comité.
alter table public.votos add column if not exists nombre    text;
alter table public.votos add column if not exists apellidos text;
alter table public.votos add column if not exists telefono  text;
-- Local elegido, solo para propuestas que ofrecen más de un local (si no, queda vacío)
alter table public.votos add column if not exists local     text;
create index if not exists votos_estudiante_idx on public.votos (estudiante);
create unique index if not exists votos_un_vigente_por_estudiante on public.votos (estudiante) where vigente;

-- ---------- Intentos con DNI incorrecto ----------
create table if not exists public.intentos_fallidos (
  id          bigserial primary key,
  creado_en   timestamptz not null default now(),
  estudiante  text not null references public.estudiantes (nombre) on update cascade on delete cascade
);
create index if not exists intentos_fallidos_idx on public.intentos_fallidos (estudiante, creado_en);

-- ---------- Ajustes: fecha y hora de cierre ----------
-- Una sola fila. Después de "cierre" la base rechaza cualquier voto.
-- Para extender el plazo (ejemplo):
--   update public.ajustes set cierre = '2026-12-20 20:00:00-05';
create table if not exists public.ajustes (
  id      boolean primary key default true check (id),
  cierre  timestamptz not null
);
insert into public.ajustes (cierre) values ('2026-12-19 10:00:00-05')   -- sábado 19/12, 10:00 a.m. hora de Perú
on conflict (id) do nothing;

-- Nadie lee ni escribe las tablas desde el navegador: solo la API de Vercel
-- (con la secret key). Sin políticas = acceso público cerrado.
alter table public.estudiantes enable row level security;
alter table public.votos enable row level security;
alter table public.intentos_fallidos enable row level security;
alter table public.ajustes enable row level security;

-- ---------- Funciones ----------

-- Lista de nombres (buscador de la boleta y página de resultados)
create or replace function public.listar_estudiantes()
returns json
language sql
security definer
set search_path = public
as $$
  select coalesce(json_agg(nombre order by nombre), '[]'::json)
  from public.estudiantes
  where activo;
$$;

-- Lista para la boleta: nombre y si tiene DNI registrado (el DNI en sí nunca sale)
create or replace function public.listar_boleta()
returns json
language sql
security definer
set search_path = public
as $$
  select coalesce(json_agg(json_build_object('nombre', nombre, 'con_dni', dni is not null) order by nombre), '[]'::json)
  from public.estudiantes
  where activo;
$$;

-- Vota (o cambia el voto) si el DNI coincide con el del estudiante.
-- Estudiantes SIN DNI registrado: se vota sin DNI, pero solo una vez (el primer voto
-- queda fijo; si hay que corregirlo, lo hace el comité en Supabase).
create or replace function public.votar(
  p_estudiante text,
  p_dni        text,
  p_proveedor  text,
  p_nombre     text,
  p_apellidos  text,
  p_telefono   text,
  p_local      text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dni       text;
  v_fallos    int;
  v_anterior  text;
  c_max       constant int := 5;
  c_ventana   constant interval := interval '15 minutes';
begin
  -- Pasada la hora de cierre ya no se aceptan votos (la hora la pone la base, no el celular)
  if exists (select 1 from public.ajustes where now() >= cierre) then
    return json_build_object('ok', false, 'motivo', 'cerrada');
  end if;

  select dni into v_dni
  from public.estudiantes
  where nombre = p_estudiante and activo;
  if not found then
    return json_build_object('ok', false, 'motivo', 'estudiante');
  end if;
  -- Evita que dos envíos simultáneos del mismo estudiante se pisen
  perform pg_advisory_xact_lock(hashtext(p_estudiante));

  if v_dni is null then
    if exists (select 1 from public.votos where estudiante = p_estudiante and vigente) then
      return json_build_object('ok', false, 'motivo', 'ya_voto');
    end if;
    insert into public.votos (estudiante, proveedor, vigente, nombre, apellidos, telefono, local)
    values (p_estudiante, p_proveedor, true, p_nombre, p_apellidos, p_telefono, nullif(btrim(p_local), ''));
    return json_build_object('ok', true, 'anterior', null, 'proveedor', p_proveedor);
  end if;

  if coalesce(btrim(p_dni), '') = '' then
    return json_build_object('ok', false, 'motivo', 'falta_dni');
  end if;

  select count(*) into v_fallos
  from public.intentos_fallidos
  where estudiante = p_estudiante and creado_en > now() - c_ventana;
  if v_fallos >= c_max then
    return json_build_object('ok', false, 'motivo', 'bloqueado');
  end if;

  if v_dni is distinct from btrim(p_dni) then
    insert into public.intentos_fallidos (estudiante) values (p_estudiante);
    return json_build_object('ok', false, 'motivo', 'dni', 'restantes', c_max - v_fallos - 1);
  end if;

  -- Elección anterior como texto: "Proveedor" o "Proveedor · Local"
  select concat_ws(' · ', proveedor, local) into v_anterior
  from public.votos
  where estudiante = p_estudiante and vigente;

  if v_anterior is distinct from concat_ws(' · ', p_proveedor, nullif(btrim(p_local), '')) then
    update public.votos set vigente = false where estudiante = p_estudiante and vigente;
    insert into public.votos (estudiante, proveedor, vigente, nombre, apellidos, telefono, local)
    values (p_estudiante, p_proveedor, true, p_nombre, p_apellidos, p_telefono, nullif(btrim(p_local), ''));
  end if;

  return json_build_object('ok', true, 'anterior', v_anterior, 'proveedor', p_proveedor);
end;
$$;

-- Resumen público: totales y, por estudiante, su elección, quién votó y cuándo.
-- Nunca incluye el DNI ni el celular.
create or replace function public.resumen_votacion()
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'cierre',   (select cierre from public.ajustes),
    'total',    (select count(*) from public.estudiantes where activo),
    'validos',  count(*) filter (where vigente),
    'cambios',  count(*) filter (where not vigente),
    'votaron',  coalesce(
      (select json_agg(json_build_object(
                'estudiante', estudiante,
                'proveedor',  proveedor,
                'local',      local,
                'apoderado',  nullif(btrim(concat_ws(' ', nombre, apellidos)), ''),
                'hora',       creado_en) order by estudiante)
         from public.votos where vigente),
      '[]'::json),
    'por_proveedor', coalesce(
      (select json_object_agg(proveedor, n)
         from (select proveedor, count(*) as n
                 from public.votos where vigente
                group by proveedor) t),
      '{}'::json)
  )
  from public.votos;
$$;

-- Hora de cierre y hora actual del servidor (para el contador de la página)
create or replace function public.estado_votacion()
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object('cierre', (select cierre from public.ajustes), 'ahora', now());
$$;

revoke all on function public.estado_votacion() from public, anon, authenticated;
grant execute on function public.estado_votacion() to service_role;
revoke all on function public.listar_boleta() from public, anon, authenticated;
grant execute on function public.listar_boleta() to service_role;
revoke all on function public.listar_estudiantes() from public, anon, authenticated;
revoke all on function public.votar(text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.resumen_votacion() from public, anon, authenticated;
grant execute on function public.listar_estudiantes() to service_role;
grant execute on function public.votar(text, text, text, text, text, text, text) to service_role;
grant execute on function public.resumen_votacion() to service_role;
