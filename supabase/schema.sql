-- Votación Promoción 2027 · ejecutar en Supabase → SQL Editor
-- Se puede volver a ejecutar sin perder datos.

-- ---------- Estudiantes ----------
create table if not exists public.estudiantes (
  id      bigserial primary key,
  nombre  text not null unique check (nombre = btrim(regexp_replace(nombre, '\s+', ' ', 'g')) and nombre <> ''),
  activo  boolean not null default true   -- false = no aparece en la lista ni cuenta en el total
);

-- ---------- Votos ----------
create table if not exists public.votos (
  id          bigserial primary key,
  creado_en   timestamptz not null default now(),
  estudiante  text not null,
  nombre      text not null,
  apellidos   text not null,
  telefono    text not null,
  proveedor   text not null,
  intento     int  not null,          -- 1 = primer voto de ese estudiante
  valido      boolean not null        -- solo cuenta uno por estudiante (el primero que llega)
);

create index if not exists votos_estudiante_idx on public.votos (estudiante);

-- Cada voto apunta a un estudiante de la tabla. Si corriges un nombre en "estudiantes",
-- sus votos se actualizan solos (on update cascade).
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'votos_estudiante_fk') then
    alter table public.votos
      add constraint votos_estudiante_fk foreign key (estudiante)
      references public.estudiantes (nombre) on update cascade on delete restrict;
  end if;
end $$;

-- Nadie lee ni escribe las tablas desde el navegador: solo la API de Vercel
-- (con la service role key). Sin políticas = acceso público cerrado.
alter table public.estudiantes enable row level security;
alter table public.votos enable row level security;

-- ---------- Funciones ----------

-- Lista de nombres para el buscador de la página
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

-- Registra un voto. Si el estudiante ya tenía voto, guarda el nuevo como
-- repetido (valido = false). Si el estudiante no existe, no guarda nada.
create or replace function public.registrar_voto(
  p_estudiante text,
  p_nombre     text,
  p_apellidos  text,
  p_telefono   text,
  p_proveedor  text
) returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_intento int;
  v_valido  boolean;
begin
  if not exists (select 1 from public.estudiantes where nombre = p_estudiante and activo) then
    return json_build_object('ok', false, 'motivo', 'estudiante');
  end if;

  -- Evita que dos votos simultáneos del mismo estudiante salgan ambos "válidos"
  perform pg_advisory_xact_lock(hashtext(p_estudiante));

  select count(*) + 1, not coalesce(bool_or(valido), false)
    into v_intento, v_valido
  from public.votos
  where estudiante = p_estudiante;

  -- Vale si el estudiante aún no tiene un voto válido (aunque se haya borrado uno antes).
  insert into public.votos (estudiante, nombre, apellidos, telefono, proveedor, intento, valido)
  values (p_estudiante, p_nombre, p_apellidos, p_telefono, p_proveedor, v_intento, v_valido);

  return json_build_object('ok', true, 'intento', v_intento, 'valido', v_valido);
end;
$$;

-- Resumen para la página pública de resultados.
-- Por alumno: la propuesta de su voto válido y cuántos intentos repetidos tiene.
-- Nunca incluye datos de los padres (nombre, celular) ni la elección de los votos repetidos.
create or replace function public.resumen_votacion()
returns json
language sql
security definer
set search_path = public
as $$
  select json_build_object(
    'total',     (select count(*) from public.estudiantes where activo),
    'validos',   count(*) filter (where valido),
    'repetidos', count(*) filter (where not valido),
    'votaron',   coalesce(
      (select json_agg(json_build_object(
                'estudiante', estudiante,
                'proveedor',  proveedor,
                'repetidos',  repetidos) order by estudiante)
         from (select estudiante,
                      max(proveedor) filter (where valido) as proveedor,
                      count(*) filter (where not valido)  as repetidos
                 from public.votos
                group by estudiante) t),
      '[]'::json),
    'por_proveedor', coalesce(
      (select json_object_agg(proveedor, n)
         from (select proveedor, count(*) as n
                 from public.votos where valido
                group by proveedor) t),
      '{}'::json)
  )
  from public.votos;
$$;

revoke all on function public.listar_estudiantes() from public, anon, authenticated;
revoke all on function public.registrar_voto(text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.resumen_votacion() from public, anon, authenticated;
grant execute on function public.listar_estudiantes() to service_role;
grant execute on function public.registrar_voto(text, text, text, text, text) to service_role;
grant execute on function public.resumen_votacion() to service_role;
