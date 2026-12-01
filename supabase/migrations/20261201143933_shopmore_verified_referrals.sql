-- Verified ShopMore customer referrals and account-bound reward coupons.
alter table public.profiles add column if not exists referral_code text;
alter table public.discount_codes add column if not exists restricted_user_id uuid references auth.users(id) on delete cascade;

create unique index if not exists profiles_referral_code_uidx
  on public.profiles (upper(referral_code))
  where referral_code is not null;

update public.profiles
set referral_code = 'SM' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
where referral_code is null or btrim(referral_code) = '';

create table if not exists public.customer_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null unique references auth.users(id) on delete cascade,
  referral_code text not null,
  reward_coupon_id uuid references public.discount_codes(id) on delete set null,
  reward_coupon_code text,
  created_at timestamptz not null default now(),
  qualified_at timestamptz not null default now(),
  constraint customer_referrals_no_self_referral check (referrer_id <> referred_user_id)
);
create index if not exists customer_referrals_referrer_created_idx
  on public.customer_referrals (referrer_id, created_at desc);

alter table public.customer_referrals enable row level security;
revoke all on table public.customer_referrals from public, anon, authenticated, service_role;
grant select, insert, update on table public.customer_referrals to service_role;
grant select, insert, update on table public.discount_codes to service_role;

create or replace function private.assign_shopmore_referral_code()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.referral_code is null or btrim(new.referral_code) = '' then
    new.referral_code := 'SM' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_assign_shopmore_referral_code on public.profiles;
create trigger profiles_assign_shopmore_referral_code
before insert on public.profiles
for each row execute function private.assign_shopmore_referral_code();

create or replace function private.process_shopmore_verified_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_referrer_id uuid;
  v_referral_id uuid;
  v_coupon_code text;
  v_coupon_id uuid;
begin
  if new.confirmed_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.confirmed_at is not null then
    return new;
  end if;

  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'shopmore_referral_code', '')));
  if v_code !~ '^SM[A-Z0-9]{8}$' then
    return new;
  end if;

  select p.id into v_referrer_id
  from public.profiles p
  where upper(p.referral_code) = v_code
  limit 1;

  if v_referrer_id is null or v_referrer_id = new.id then
    return new;
  end if;

  insert into public.customer_referrals(referrer_id, referred_user_id, referral_code)
  values (v_referrer_id, new.id, v_code)
  on conflict (referred_user_id) do nothing
  returning id into v_referral_id;

  if v_referral_id is null then
    return new;
  end if;

  v_coupon_code := 'FRIEND' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.discount_codes(
    code, discount_type, discount_value, minimum_subtotal,
    max_redemptions, per_user_limit, starts_at, ends_at,
    active, created_by, restricted_user_id
  ) values (
    v_coupon_code, 'percentage', 10, 0,
    1, 1, now(), now() + interval '30 days',
    true, v_referrer_id, v_referrer_id
  )
  returning id into v_coupon_id;

  update public.customer_referrals
  set reward_coupon_id = v_coupon_id,
      reward_coupon_code = v_coupon_code
  where id = v_referral_id;

  return new;
end;
$$;
revoke all on function private.process_shopmore_verified_referral() from public, anon, authenticated;
drop trigger if exists auth_users_shopmore_verified_referral on auth.users;
create trigger auth_users_shopmore_verified_referral
after insert or update of confirmed_at on auth.users
for each row execute function private.process_shopmore_verified_referral();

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

  if not found then raise exception 'Order not found'; end if;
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

  if not found or not v_coupon.active then raise exception 'This coupon is invalid or inactive'; end if;
  if v_coupon.restricted_user_id is not null and v_coupon.restricted_user_id <> p_user_id then
    raise exception 'This referral reward belongs to another ShopMore account';
  end if;
  if v_coupon.starts_at is not null and v_coupon.starts_at > now() then raise exception 'This coupon is not active yet'; end if;
  if v_coupon.ends_at is not null and v_coupon.ends_at <= now() then raise exception 'This coupon has expired'; end if;
  if v_order.subtotal < v_coupon.minimum_subtotal then raise exception 'Order does not meet this coupon minimum subtotal'; end if;

  select count(*)::integer into v_redemption_count
  from public.discount_redemptions r
  join public.orders o on o.id = r.order_id
  where r.coupon_id = v_coupon.id
    and o.status <> 'cancelled'
    and o.payment_status not in ('failed','refunded');

  if v_coupon.max_redemptions is not null and v_redemption_count >= v_coupon.max_redemptions then
    raise exception 'This coupon has reached its redemption limit';
  end if;

  select count(*)::integer into v_user_redemption_count
  from public.discount_redemptions r
  join public.orders o on o.id = r.order_id
  where r.coupon_id = v_coupon.id
    and r.user_id = p_user_id
    and o.status <> 'cancelled'
    and o.payment_status not in ('failed','refunded');

  if v_user_redemption_count >= v_coupon.per_user_limit then
    raise exception 'You have reached the usage limit for this coupon';
  end if;

  if v_coupon.discount_type = 'percentage' then
    v_discount := round(v_order.subtotal * v_coupon.discount_value / 100, 2);
  else
    v_discount := round(v_coupon.discount_value, 2);
  end if;
  v_discount := least(v_discount, v_order.subtotal);
  if v_discount <= 0 then raise exception 'Coupon does not apply a discount to this order'; end if;

  v_total := greatest(0, v_order.subtotal - v_discount + v_order.shipping);
  insert into public.discount_redemptions (coupon_id, order_id, user_id, discount_amount)
  values (v_coupon.id, v_order.id, p_user_id, v_discount);

  update public.orders
  set coupon_code = v_coupon.code,
      discount_amount = v_discount,
      total = v_total,
      updated_at = now()
  where id = v_order.id;

  return jsonb_build_object('coupon_code', v_coupon.code, 'discount_amount', v_discount, 'total', v_total);
end;
$$;
revoke all on function public.apply_discount_code(uuid, uuid, text, numeric, text) from public, anon, authenticated;
grant execute on function public.apply_discount_code(uuid, uuid, text, numeric, text) to service_role;
