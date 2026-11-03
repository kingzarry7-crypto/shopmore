-- Add owner-managed discount codes and atomic, auditable order redemptions.
-- Additive only: existing orders retain their original subtotal, shipping and total.

create table if not exists public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  minimum_subtotal numeric(12,2) not null default 0 check (minimum_subtotal >= 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  per_user_limit integer not null default 1 check (per_user_limit between 1 and 100),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discount_codes_code_format_check check (code ~ '^[A-Z0-9_-]{3,32}$'),
  constraint discount_codes_percentage_value_check check (discount_type <> 'percentage' or discount_value <= 100),
  constraint discount_codes_dates_check check (starts_at is null or ends_at is null or starts_at < ends_at)
);

alter table public.orders
  add column if not exists coupon_code text,
  add column if not exists discount_amount numeric(12,2) not null default 0;

alter table public.orders
  drop constraint if exists orders_discount_amount_check;
alter table public.orders
  add constraint orders_discount_amount_check
  check (discount_amount >= 0 and discount_amount <= subtotal);

alter table public.orders
  drop constraint if exists orders_coupon_code_length_check;
alter table public.orders
  add constraint orders_coupon_code_length_check
  check (coupon_code is null or char_length(coupon_code) <= 32);

create table if not exists public.discount_redemptions (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.discount_codes(id) on delete restrict,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  coupon_code text not null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_amount numeric(12,2) not null check (discount_amount > 0),
  redeemed_at timestamptz not null default now()
);

create index if not exists discount_redemptions_coupon_redeemed_idx
  on public.discount_redemptions (coupon_id, redeemed_at desc);
create index if not exists discount_redemptions_user_coupon_idx
  on public.discount_redemptions (user_id, coupon_id);

alter table public.discount_codes enable row level security;
alter table public.discount_redemptions enable row level security;

revoke all on table public.discount_codes from public, anon, authenticated, service_role;
grant select, insert, update on table public.discount_codes to service_role;
revoke all on table public.discount_redemptions from public, anon, authenticated, service_role;
grant select, insert on table public.discount_redemptions to service_role;

create or replace function public.apply_discount_code(
  p_order_id uuid,
  p_user_id uuid,
  p_code text,
  p_subtotal numeric,
  p_currency text
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_coupon public.discount_codes%rowtype;
  v_order public.orders%rowtype;
  v_uses integer;
  v_user_uses integer;
  v_discount numeric(12,2);
  v_code text;
begin
  v_code := upper(trim(coalesce(p_code, '')));
  if v_code !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'Enter a valid coupon code';
  end if;
  if p_user_id is null or p_order_id is null then
    raise exception 'Order and customer are required';
  end if;
  if p_subtotal is null or p_subtotal <= 0 then
    raise exception 'Order subtotal is invalid';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id and user_id = p_user_id
  for update;
  if not found then
    raise exception 'Order not found for this customer';
  end if;
  if v_order.payment_status <> 'pending' or v_order.status <> 'pending' then
    raise exception 'Coupon can only be applied to a new pending order';
  end if;
  if round(v_order.subtotal, 2) <> round(p_subtotal, 2)
     or upper(coalesce(v_order.currency, 'NGN')) <> upper(coalesce(p_currency, ''))) then
    raise exception 'Order subtotal or currency does not match';
  end if;
  if v_order.coupon_code is not null or v_order.discount_amount <> 0 then
    raise exception 'A coupon has already been applied to this order';
  end if;

  select * into v_coupon
  from public.discount_codes
  where code = v_code
  for update;
  if not found or not v_coupon.active then
    raise exception 'Coupon code is invalid or inactive';
  end if;
  if v_coupon.starts_at is not null and now() < v_coupon.starts_at then
    raise exception 'Coupon is not active yet';
  end if;
  if v_coupon.ends_at is not null and now() >= v_coupon.ends_at then
    raise exception 'Coupon has expired';
  end if;
  if p_subtotal < v_coupon.minimum_subtotal then
    raise exception 'Order does not meet the minimum spend for this coupon';
  end if;

  select count(*)::integer into v_uses
  from public.discount_redemptions redemption
  join public.orders existing_order on existing_order.id = redemption.order_id
  where redemption.coupon_id = v_coupon.id
    and existing_order.payment_status not in ('failed', 'refunded')
    and existing_order.status <> 'cancelled';
  if v_coupon.max_redemptions is not null and v_uses >= v_coupon.max_redemptions then
    raise exception 'Coupon usage limit has been reached';
  end if;

  select count(*)::integer into v_user_uses
  from public.discount_redemptions redemption
  join public.orders existing_order on existing_order.id = redemption.order_id
  where redemption.coupon_id = v_coupon.id
    and redemption.user_id = p_user_id
    and existing_order.payment_status not in ('failed', 'refunded')
    and existing_order.status <> 'cancelled';
  if v_user_uses >= v_coupon.per_user_limit then
    raise exception 'You have already used this coupon the maximum number of times';
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round(p_subtotal * v_coupon.discount_value / 100, 2);
  else
    v_discount := v_coupon.discount_value;
  end if;
  v_discount := least(round(p_subtotal, 2), v_discount);
  if v_discount <= 0 then
    raise exception 'Coupon does not produce a valid discount';
  end if;

  insert into public.discount_redemptions (
    coupon_id, order_id, user_id, coupon_code, subtotal, discount_amount
  ) values (
    v_coupon.id, v_order.id, p_user_id, v_coupon.code,
    round(p_subtotal, 2), v_discount
  );

  update public.orders
  set coupon_code = v_coupon.code,
      discount_amount = v_discount,
      total = greatest(0, round(subtotal - v_discount + shipping, 2)),
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object(
    'coupon_code', v_coupon.code,
    'discount_amount', v_discount,
    'subtotal', round(v_order.subtotal, 2),
    'shipping', round(v_order.shipping, 2),
    'total', greatest(0, round(v_order.subtotal - v_discount + v_order.shipping, 2))
  );
end;
$$;

revoke all on function public.apply_discount_code(uuid, uuid, text, numeric, text) from public;
revoke all on function public.apply_discount_code(uuid, uuid, text, numeric, text) from anon;
revoke all on function public.apply_discount_code(uuid, uuid, text, numeric, text) from authenticated;
grant execute on function public.apply_discount_code(uuid, uuid, text, numeric, text) to service_role;
