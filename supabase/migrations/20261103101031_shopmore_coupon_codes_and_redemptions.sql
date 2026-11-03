-- Complete coupon support for ShopMore admin and checkout.
-- All coupon writes are performed by trusted server routes using service_role.

alter table public.orders
  add column if not exists coupon_code text,
  add column if not exists discount_amount numeric(12,2) not null default 0;

alter table public.orders
  drop constraint if exists orders_discount_amount_nonnegative;
alter table public.orders
  add constraint orders_discount_amount_nonnegative
  check (discount_amount >= 0);

create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  discount_type text not null,
  discount_value numeric(12,2) not null,
  minimum_subtotal numeric(12,2) not null default 0,
  max_redemptions integer,
  per_user_limit integer not null default 1,
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discount_codes_code_format check (code ~ '^[A-Z0-9_-]{3,32}$'),
  constraint discount_codes_type_check check (discount_type in ('percentage','fixed')),
  constraint discount_codes_value_check check (
    discount_value > 0 and
    (discount_type <> 'percentage' or discount_value <= 100)
  ),
  constraint discount_codes_minimum_check check (minimum_subtotal >= 0),
  constraint discount_codes_max_redemptions_check check (max_redemptions is null or max_redemptions >= 1),
  constraint discount_codes_per_user_limit_check check (per_user_limit between 1 and 100),
  constraint discount_codes_date_range_check check (starts_at is null or ends_at is null or starts_at < ends_at)
);

create unique index if not exists discount_codes_code_upper_uidx
  on public.discount_codes (upper(code));
create index if not exists discount_codes_active_dates_idx
  on public.discount_codes (active, starts_at, ends_at);

create table if not exists public.discount_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.discount_codes(id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  discount_amount numeric(12,2) not null,
  redeemed_at timestamptz not null default now(),
  constraint discount_redemptions_amount_check check (discount_amount > 0),
  constraint discount_redemptions_coupon_order_uidx unique (coupon_id, order_id)
);

create index if not exists discount_redemptions_coupon_idx
  on public.discount_redemptions (coupon_id, redeemed_at desc);
create index if not exists discount_redemptions_user_coupon_idx
  on public.discount_redemptions (user_id, coupon_id);

alter table public.discount_codes enable row level security;
alter table public.discount_redemptions enable row level security;

revoke all on table public.discount_codes from anon, authenticated;
revoke all on table public.discount_redemptions from anon, authenticated;
grant all on table public.discount_codes to service_role;
grant all on table public.discount_redemptions to service_role;
grant all on table public.orders to service_role;

create or replace function public.apply_discount_code(
  p_order_id uuid,
  p_user_id uuid,
  p_code text,
  p_subtotal numeric,
  p_currency text default 'NGN'
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_coupon public.discount_codes%rowtype;
  v_order public.orders%rowtype;
  v_redemption_count integer;
  v_user_redemption_count integer;
  v_discount numeric(12,2);
  v_total numeric(12,2);
  v_code text;
begin
  if p_order_id is null or p_user_id is null then
    raise exception 'Order and customer are required';
  end if;
  v_code := upper(trim(coalesce(p_code, '')));
  if v_code !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'Enter a valid coupon code';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = p_user_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'pending' or v_order.payment_status <> 'pending' then
    raise exception 'Coupon can only be applied to a pending order';
  end if;
  if upper(v_order.currency) <> upper(coalesce(p_currency, 'NGN')) then
    raise exception 'Coupon currency does not match this order';
  end if;
  if abs(v_order.subtotal - p_subtotal) > 0.01 then
    raise exception 'Order subtotal changed; refresh checkout and try again';
  end if;

  select * into v_coupon
  from public.discount_codes
  where upper(code) = v_code
  for update;

  if not found or not v_coupon.active then
    raise exception 'This coupon is invalid or inactive';
  end if;
  if v_coupon.starts_at is not null and v_coupon.starts_at > now() then
    raise exception 'This coupon is not active yet';
  end if;
  if v_coupon.ends_at is not null and v_coupon.ends_at <= now() then
    raise exception 'This coupon has expired';
  end if;
  if v_order.subtotal < v_coupon.minimum_subtotal then
    raise exception 'Order does not meet this coupon minimum subtotal';
  end if;

  select count(*)::integer into v_redemption_count
  from public.discount_redemptions r
  join public.orders o on o.id = r.order_id
  where r.coupon_id = v_coupon.id
    and o.status <> 'cancelled'
    and o.payment_status not in ('failed', 'refunded');

  if v_coupon.max_redemptions is not null and v_redemption_count >= v_coupon.max_redemptions then
    raise exception 'This coupon has reached its redemption limit';
  end if;

  select count(*)::integer into v_user_redemption_count
  from public.discount_redemptions r
  join public.orders o on o.id = r.order_id
  where r.coupon_id = v_coupon.id
    and r.user_id = p_user_id
    and o.status <> 'cancelled'
    and o.payment_status not in ('failed', 'refunded');

  if v_user_redemption_count >= v_coupon.per_user_limit then
    raise exception 'You have reached the usage limit for this coupon';
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round(v_order.subtotal * v_coupon.discount_value / 100, 2);
  else
    v_discount := round(v_coupon.discount_value, 2);
  end if;
  v_discount := least(v_discount, v_order.subtotal);
  if v_discount <= 0 then
    raise exception 'Coupon does not apply a discount to this order';
  end if;

  v_total := greatest(0, v_order.subtotal - v_discount + v_order.shipping);

  insert into public.discount_redemptions (coupon_id, order_id, user_id, discount_amount)
  values (v_coupon.id, v_order.id, p_user_id, v_discount);

  update public.orders
  set coupon_code = v_coupon.code,
      discount_amount = v_discount,
      total = v_total,
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'coupon_code', v_coupon.code,
    'discount_amount', v_discount,
    'total', v_total
  );
end;
$$;

revoke all on function public.apply_discount_code(uuid, uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.apply_discount_code(uuid, uuid, text, numeric, text) to service_role;
