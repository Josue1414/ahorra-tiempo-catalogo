create table if not exists public.codigos_promocionales_saas (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  dias_prueba integer not null check (dias_prueba between 1 and 90),
  activo boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  used_by uuid references auth.users(id) on delete set null deferrable initially deferred,
  used_at timestamptz,
  constraint codigos_promocionales_used_by_requires_used_at
    check (used_by is null or used_at is not null)
);

alter table public.codigos_promocionales_saas enable row level security;
revoke all on table public.codigos_promocionales_saas from public, anon, authenticated;
grant select, insert, update on table public.codigos_promocionales_saas to service_role;

alter table public.subscription_registrations
  drop constraint if exists subscription_registrations_pkey;

alter table public.subscription_registrations
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists promo_days integer,
  add column if not exists pin_hash text,
  add column if not exists remote_user_id uuid,
  add column if not exists remote_store_id uuid,
  add column if not exists provisioning_error text;

alter table public.subscription_registrations
  alter column id set not null,
  add constraint subscription_registrations_pkey primary key (id),
  drop constraint if exists subscription_registrations_status_check,
  add constraint subscription_registrations_status_check
    check (status in ('payment_pending', 'provisioning', 'failed', 'trial_active')),
  add constraint subscription_registrations_promo_days_check
    check (promo_days is null or promo_days between 1 and 90);

create index if not exists subscription_registrations_user_created_idx
  on public.subscription_registrations (user_id, created_at desc);

alter table public.subscription_registrations enable row level security;
revoke all on table public.subscription_registrations from public, anon, authenticated;
grant select, insert, update on table public.subscription_registrations to service_role;
grant select, insert, update on table public.suscripciones_clientes to service_role;

create or replace function public.stockia_package_amount(
  p_plan_code text,
  p_duration_months integer
)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_amount numeric(10, 2);
begin
  select package.precio_final_mxn
  into v_amount
  from public.vista_paquetes_calculados as package
  where package.producto = 'STOCKIA'
    and package.plan_codigo_remoto = p_plan_code
    and package.meses = p_duration_months
    and package.activo;

  if not found then
    raise exception 'El plan o paquete de MiTienda no está disponible';
  end if;

  return v_amount;
end;
$$;

revoke all on function public.stockia_package_amount(text, integer) from public, anon, authenticated;

create or replace function public.consume_signup_code_and_create_registration()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_metadata jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_promo_code text := upper(btrim(coalesce(v_metadata ->> 'promo_code', '')));
  v_product_id text := lower(btrim(coalesce(v_metadata ->> 'product_id', '')));
  v_plan_code text := upper(btrim(coalesce(v_metadata ->> 'plan_code', '')));
  v_duration_months integer;
  v_amount_due numeric(10, 2);
  v_promo_days integer;
  v_full_name text := btrim(coalesce(v_metadata ->> 'full_name', ''));
  v_store_name text := btrim(coalesce(v_metadata ->> 'store_name', ''));
  v_pin_hash text := coalesce(v_metadata ->> 'pin_hash', '');
  v_registration_id uuid;
begin
  if v_product_id = '' and v_promo_code = '' then
    return new;
  end if;

  if v_product_id <> 'stockia' or v_promo_code = '' then
    raise exception 'Se requiere un código promocional válido para registrar MiTienda';
  end if;

  if v_plan_code not in ('BASICO', 'ESTANDAR', 'PLUS') then
    raise exception 'El plan de MiTienda no es válido';
  end if;

  if coalesce(v_metadata ->> 'duration_months', '') not in ('1', '3', '6', '12') then
    raise exception 'La duración del paquete no es válida';
  end if;
  v_duration_months := (v_metadata ->> 'duration_months')::integer;

  if char_length(v_full_name) not between 2 and 120
    or char_length(v_store_name) not between 2 and 120
    or v_pin_hash !~ '^[A-Za-z0-9+/]{8}$' then
    raise exception 'Los datos del dueño o de la tienda no son válidos';
  end if;

  v_amount_due := public.stockia_package_amount(v_plan_code, v_duration_months);

  update public.codigos_promocionales_saas
  set used_by = new.id,
      used_at = now()
  where code_hash = encode(extensions.digest(v_promo_code, 'sha256'), 'hex')
    and activo
    and used_at is null
    and (expires_at is null or expires_at > now())
  returning dias_prueba into v_promo_days;

  if not found then
    raise exception 'El código promocional no es válido, expiró o ya fue utilizado';
  end if;

  insert into public.subscription_registrations (
    user_id,
    product_id,
    plan_code,
    duration_months,
    amount_due,
    full_name,
    store_name,
    status,
    promo_days,
    pin_hash
  ) values (
    new.id,
    'stockia',
    v_plan_code,
    v_duration_months,
    v_amount_due,
    v_full_name,
    v_store_name,
    'provisioning',
    v_promo_days,
    v_pin_hash
  )
  returning id into v_registration_id;

  new.raw_user_meta_data := v_metadata - 'promo_code' - 'pin_hash' - 'signup_code';
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'registration_status', 'trial_provisioning',
    'pending_registration_id', v_registration_id,
    'product_id', 'stockia',
    'plan_code', v_plan_code,
    'promo_days', v_promo_days
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_consume_signup_code on auth.users;
create trigger on_auth_user_created_consume_signup_code
before insert on auth.users
for each row
execute function public.consume_signup_code_and_create_registration();

revoke all on function public.consume_signup_code_and_create_registration() from public, anon, authenticated;

create or replace function public.create_customer_promo_registration(
  p_user_id uuid,
  p_promo_code text,
  p_full_name text,
  p_store_name text,
  p_pin_hash text,
  p_plan_code text,
  p_duration_months integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan_code text := upper(btrim(coalesce(p_plan_code, '')));
  v_promo_days integer;
  v_amount_due numeric(10, 2);
  v_registration_id uuid;
begin
  if p_user_id is null or coalesce(btrim(p_promo_code), '') = '' then
    raise exception 'Faltan datos para registrar la promoción';
  end if;

  if v_plan_code not in ('BASICO', 'ESTANDAR', 'PLUS')
    or p_duration_months not in (1, 3, 6, 12)
    or coalesce(btrim(p_full_name), '') !~ '^.{2,120}$'
    or coalesce(btrim(p_store_name), '') !~ '^.{2,120}$'
    or coalesce(p_pin_hash, '') !~ '^[A-Za-z0-9+/]{8}$' then
    raise exception 'Los datos del dueño, la tienda o el paquete no son válidos';
  end if;

  v_amount_due := public.stockia_package_amount(v_plan_code, p_duration_months);

  update public.codigos_promocionales_saas
  set used_by = p_user_id,
      used_at = now()
  where code_hash = encode(extensions.digest(upper(btrim(p_promo_code)), 'sha256'), 'hex')
    and activo
    and used_at is null
    and (expires_at is null or expires_at > now())
  returning dias_prueba into v_promo_days;

  if not found then
    raise exception 'El código promocional no es válido, expiró o ya fue utilizado';
  end if;

  insert into public.subscription_registrations (
    user_id,
    product_id,
    plan_code,
    duration_months,
    amount_due,
    full_name,
    store_name,
    status,
    promo_days,
    pin_hash
  ) values (
    p_user_id,
    'stockia',
    v_plan_code,
    p_duration_months,
    v_amount_due,
    btrim(p_full_name),
    btrim(p_store_name),
    'provisioning',
    v_promo_days,
    p_pin_hash
  )
  returning id into v_registration_id;

  update auth.users
  set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'registration_status', 'trial_provisioning',
    'pending_registration_id', v_registration_id,
    'product_id', 'stockia',
    'plan_code', v_plan_code,
    'promo_days', v_promo_days
  )
  where id = p_user_id;

  return v_registration_id;
end;
$$;

revoke all on function public.create_customer_promo_registration(uuid, text, text, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.create_customer_promo_registration(uuid, text, text, text, text, text, integer)
  to service_role;

create or replace function public.admin_generar_codigo_promocional(p_dias_prueba integer)
returns table (codigo text, dias_prueba integer, creado_en timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_attempt integer;
begin
  if not public.es_super_admin_saas() then
    raise exception 'Se requiere rol de superadministrador';
  end if;

  if p_dias_prueba not between 1 and 90 then
    raise exception 'Los días de prueba deben estar entre 1 y 90';
  end if;

  for v_attempt in 1..5 loop
    v_code := upper(encode(extensions.gen_random_bytes(12), 'hex'));

    insert into public.codigos_promocionales_saas (code_hash, dias_prueba, created_by)
    values (
      encode(extensions.digest(v_code, 'sha256'), 'hex'),
      p_dias_prueba,
      auth.uid()
    )
    on conflict (code_hash) do nothing;

    if found then
      return query select v_code, p_dias_prueba, now();
      return;
    end if;
  end loop;

  raise exception 'No se pudo generar un código promocional único';
end;
$$;

revoke all on function public.admin_generar_codigo_promocional(integer) from public, anon;
grant execute on function public.admin_generar_codigo_promocional(integer) to authenticated;
