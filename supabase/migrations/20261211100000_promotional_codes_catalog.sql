alter table public.codigos_promocionales_saas
  add column if not exists producto text not null default 'STOCKIA',
  add column if not exists plan_codigo text,
  add column if not exists dias_prueba integer,
  add column if not exists max_usos integer not null default 1,
  add column if not exists usos_actuales integer not null default 0,
  add column if not exists nota text;

alter table public.codigos_promocionales_saas
  alter column dias_prueba set default 7,
  add constraint codigos_promocionales_saas_dias_check
    check (dias_prueba is null or dias_prueba between 1 and 90),
  add constraint codigos_promocionales_saas_usos_check
    check (usos_actuales >= 0 and usos_actuales <= max_usos);

update public.codigos_promocionales_saas
set usos_actuales = greatest(usos_actuales, 1)
where used_at is not null;

update public.codigos_promocionales_saas
set dias_prueba = 7
where dias_prueba is null;

alter table public.codigos_promocionales_saas
  alter column dias_prueba set not null;

create table if not exists public.codigos_promocionales_usos (
  id uuid primary key default gen_random_uuid(),
  codigo_id uuid not null references public.codigos_promocionales_saas(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  email text,
  plan_elegido text,
  plan_efectivo text,
  dias_prueba integer not null,
  estado text not null default 'RESERVADO',
  tienda_remota_id uuid,
  created_at timestamptz not null default now()
);

create unique index if not exists codigos_promocionales_usos_codigo_user_uidx
  on public.codigos_promocionales_usos (codigo_id, user_id)
  where user_id is not null;

alter table public.codigos_promocionales_usos enable row level security;
revoke all on table public.codigos_promocionales_usos from public, anon, authenticated;
grant select, insert, update, delete on table public.codigos_promocionales_usos to service_role;

create or replace function public.reservar_codigo_promocional(
  p_codigo text,
  p_producto text,
  p_plan_elegido text,
  p_user_id uuid,
  p_email text
)
returns table (uso_id uuid, codigo_id uuid, plan_efectivo text, dias_prueba integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo public.codigos_promocionales_saas%rowtype;
  v_uso_id uuid;
  v_plan text;
begin
  select *
  into v_codigo
  from public.codigos_promocionales_saas
  where code_hash = encode(extensions.digest(upper(btrim(p_codigo)), 'sha256'), 'hex')
    and upper(btrim(producto)) = upper(btrim(p_producto))
  for update;

  if not found then raise exception 'El codigo promocional no existe'; end if;
  if not v_codigo.activo then raise exception 'El codigo promocional esta desactivado'; end if;
  if v_codigo.expires_at is not null and v_codigo.expires_at <= now() then
    raise exception 'El codigo promocional ya expiro';
  end if;
  if v_codigo.usos_actuales >= v_codigo.max_usos then
    raise exception 'El codigo promocional alcanzo su limite de usos';
  end if;
  if exists (
    select 1 from public.codigos_promocionales_usos
    where codigo_id = v_codigo.id and user_id = p_user_id
  ) then raise exception 'Ya utilizaste este codigo promocional'; end if;

  v_plan := upper(btrim(coalesce(
    nullif(btrim(p_plan_elegido), ''),
    nullif(btrim(v_codigo.plan_codigo), ''),
    'BASICO'
  )));
  if v_plan not in ('BASICO', 'ESTANDAR', 'PLUS') then
    raise exception 'El plan seleccionado no es valido';
  end if;

  update public.codigos_promocionales_saas
  set usos_actuales = usos_actuales + 1
  where id = v_codigo.id;

  insert into public.codigos_promocionales_usos (
    codigo_id, user_id, email, plan_elegido, plan_efectivo, dias_prueba, estado
  ) values (
    v_codigo.id, p_user_id, p_email, p_plan_elegido, v_plan, v_codigo.dias_prueba, 'RESERVADO'
  ) returning id into v_uso_id;

  return query select v_uso_id, v_codigo.id, v_plan, v_codigo.dias_prueba;
end;
$$;

revoke all on function public.reservar_codigo_promocional(text, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.reservar_codigo_promocional(text, text, text, uuid, text) to service_role;

create or replace function public.liberar_uso_codigo_promocional(p_uso_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_codigo_id uuid;
begin
  select codigo_id into v_codigo_id
  from public.codigos_promocionales_usos
  where id = p_uso_id and estado = 'RESERVADO'
  for update;

  if found then
    delete from public.codigos_promocionales_usos where id = p_uso_id;
    update public.codigos_promocionales_saas
    set usos_actuales = greatest(usos_actuales - 1, 0)
    where id = v_codigo_id;
  end if;
end;
$$;

revoke all on function public.liberar_uso_codigo_promocional(uuid) from public, anon, authenticated;
grant execute on function public.liberar_uso_codigo_promocional(uuid) to service_role;
