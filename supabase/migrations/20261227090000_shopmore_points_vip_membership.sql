-- ShopMore points, earned VIP membership, and customer reward redemptions.
-- All balances, reward issuance, VIP qualification and stock changes are server-authoritative.

alter table public.orders
  add column if not exists vip_discount_amount numeric(12,2) not null default 0;
alter table public.orders
  drop constraint if exists orders_vip_discount_amount_check;
alter table public.orders
  add constraint orders_vip_discount_amount_check
  check (vip_discount_amount >= 0 and vip_discount_amount <= subtotal);

create table if not exists public.shopmore_points_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  points_delta integer not null check (points_delta <> 0),
  source_type text not null check (source_type in (
    'signup','daily_checkin','purchase','purchase_refund',
    'verified_review','review_photo_bonus','redemption','redemption_refund'
  )),
  source_key text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, source_key)
);
create index if not exists shopmore_points_ledger_user_created_idx
  on public.shopmore_points_ledger(user_id, created_at desc);

create table if not exists public.shopmore_vip_memberships (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  unlocked_at timestamptz not null default now(),
  lifetime_points_at_unlock integer not null default 5000
    check (lifetime_points_at_unlock >= 5000)
);

create table if not exists public.shopmore_point_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id text not null references public.products(id) on delete restrict,
  product_title text not null,
  product_image_url text not null default '',
  points_spent integer not null check (points_spent > 0),
  status text not null default 'pending'
    check (status in ('pending','processing','shipped','delivered','cancelled')),
  address_id uuid references public.customer_addresses(id) on delete set null,
  recipient_name text not null,
  phone text not null,
  delivery_address text not null,
  city text not null,
  state text not null,
  tracking_reference text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shopmore_point_redemptions_user_created_idx
  on public.shopmore_point_redemptions(user_id, created_at desc);
create index if not exists shopmore_point_redemptions_status_created_idx
  on public.shopmore_point_redemptions(status, created_at desc);

alter table public.shopmore_points_ledger enable row level security;
alter table public.shopmore_vip_memberships enable row level security;
alter table public.shopmore_point_redemptions enable row level security;
revoke all on public.shopmore_points_ledger from public, anon, authenticated, service_role;
revoke all on public.shopmore_vip_memberships from public, anon, authenticated, service_role;
revoke all on public.shopmore_point_redemptions from public, anon, authenticated, service_role;
grant all on public.shopmore_points_ledger to service_role;
grant all on public.shopmore_vip_memberships to service_role;
grant all on public.shopmore_point_redemptions to service_role;

create or replace function public.shopmore_maybe_unlock_vip(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lifetime integer;
begin
  if p_user_id is null then return false; end if;
  select coalesce(sum(l.points_delta), 0)::integer
    into v_lifetime
  from public.shopmore_points_ledger l
  where l.user_id = p_user_id
    and l.points_delta > 0
    and l.source_type in ('signup','daily_checkin','purchase','verified_review','review_photo_bonus');

  if v_lifetime < 5000 then return false; end if;
  insert into public.shopmore_vip_memberships(user_id, lifetime_points_at_unlock)
  values (p_user_id, v_lifetime)
  on conflict (user_id) do nothing;
  return found;
end;
$$;
revoke all on function public.shopmore_maybe_unlock_vip(uuid) from public, anon, authenticated;
grant execute on function public.shopmore_maybe_unlock_vip(uuid) to service_role;

create or replace function public.shopmore_award_signup_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Profiles include customers, sellers and staff. Welcome points are a
  -- customer benefit and must never be issued to non-customer accounts.
  if new.role = 'customer' then
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    values (new.id, 100, 'signup', 'signup:welcome', 'Welcome to ShopMore')
    on conflict (user_id, source_key) do nothing;
    perform public.shopmore_maybe_unlock_vip(new.id);
  end if;
  return new;
end;
$$;
revoke all on function public.shopmore_award_signup_points() from public, anon, authenticated;
drop trigger if exists shopmore_award_signup_points on public.profiles;
create trigger shopmore_award_signup_points
after insert on public.profiles
for each row execute function public.shopmore_award_signup_points();

-- Existing customers receive the same one-time welcome points as new customers.
insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
select p.id, 100, 'signup', 'signup:welcome', 'Welcome to ShopMore'
from public.profiles p
where p.role = 'customer'
on conflict (user_id, source_key) do nothing;

create or replace function public.shopmore_award_verified_purchase_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_points integer;
begin
  if new.payment_status = 'paid' and old.payment_status is distinct from 'paid'
     and new.user_id is not null then
    v_points := greatest(0, floor(coalesce(new.subtotal, 0) * 0.04)::integer);
    if exists (
      select 1 from public.shopmore_vip_memberships m where m.user_id = new.user_id
    ) then
      v_points := floor(v_points * 1.5)::integer;
    end if;
    if v_points > 0 then
      insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
      values (new.user_id, v_points, 'purchase', 'purchase:' || new.id::text, 'Points earned on order ' || left(new.id::text, 8))
      on conflict (user_id, source_key) do nothing;
      perform public.shopmore_maybe_unlock_vip(new.user_id);
    end if;
  elsif new.payment_status = 'refunded' and old.payment_status = 'paid'
        and new.user_id is not null then
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    select new.user_id, -l.points_delta, 'purchase_refund', 'purchase-refund:' || new.id::text,
      'Points reversed for refunded order ' || left(new.id::text, 8)
    from public.shopmore_points_ledger l
    where l.user_id = new.user_id
      and l.source_key = 'purchase:' || new.id::text
      and l.points_delta > 0
    on conflict (user_id, source_key) do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.shopmore_award_verified_purchase_points() from public, anon, authenticated;
drop trigger if exists shopmore_order_points_award on public.orders;
create trigger shopmore_order_points_award
after update of payment_status on public.orders
for each row execute function public.shopmore_award_verified_purchase_points();

create or replace function public.shopmore_award_verified_review_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'approved' and new.verified_purchase is true then
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    values (new.user_id, 200, 'verified_review', 'review:' || new.id::text, 'Approved product review')
    on conflict (user_id, source_key) do nothing;
    if coalesce(array_length(new.photos, 1), 0) > 0 then
      insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
      values (new.user_id, 200, 'review_photo_bonus', 'review-photo:' || new.id::text, 'Photo added to an approved product review')
      on conflict (user_id, source_key) do nothing;
    end if;
    perform public.shopmore_maybe_unlock_vip(new.user_id);
  end if;
  return new;
end;
$$;
revoke all on function public.shopmore_award_verified_review_points() from public, anon, authenticated;
drop trigger if exists shopmore_review_points_award on public.product_reviews;
create trigger shopmore_review_points_award
after insert or update of status, photos on public.product_reviews
for each row execute function public.shopmore_award_verified_review_points();

create or replace function public.shopmore_daily_checkin(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day text := to_char((now() at time zone 'Africa/Lagos')::date, 'YYYY-MM-DD');
  v_key text;
  v_awarded integer := 0;
  v_first integer := 0;
begin
  if p_user_id is null then raise exception 'Customer is required'; end if;
  perform 1 from public.profiles p where p.id = p_user_id for update;
  if not found then raise exception 'Customer account was not found'; end if;

  v_key := 'checkin:' || v_day;
  if exists (
    select 1 from public.shopmore_points_ledger l
    where l.user_id = p_user_id and l.source_key = v_key
  ) then
    return jsonb_build_object('alreadyCheckedIn', true, 'awardedPoints', 0);
  end if;

  insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
  values (p_user_id, 10, 'daily_checkin', v_key, 'Daily ShopMore check-in')
  on conflict (user_id, source_key) do nothing;
  if found then v_awarded := 10; end if;

  if not exists (
    select 1 from public.shopmore_points_ledger l
    where l.user_id = p_user_id and l.source_key = 'checkin:first'
  ) then
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    values (p_user_id, 100, 'daily_checkin', 'checkin:first', 'First check-in bonus')
    on conflict (user_id, source_key) do nothing;
    if found then v_first := 100; end if;
  end if;

  perform public.shopmore_maybe_unlock_vip(p_user_id);
  return jsonb_build_object('alreadyCheckedIn', false, 'awardedPoints', v_awarded + v_first);
end;
$$;
revoke all on function public.shopmore_daily_checkin(uuid) from public, anon, authenticated;
grant execute on function public.shopmore_daily_checkin(uuid) to service_role;

create or replace function public.shopmore_loyalty_summary(p_user_id uuid)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'balance', coalesce((select sum(l.points_delta)::integer from public.shopmore_points_ledger l where l.user_id = p_user_id), 0),
    'lifetimePoints', coalesce((select sum(l.points_delta)::integer from public.shopmore_points_ledger l where l.user_id = p_user_id and l.points_delta > 0 and l.source_type in ('signup','daily_checkin','purchase','verified_review','review_photo_bonus')), 0),
    'vipUnlocked', exists(select 1 from public.shopmore_vip_memberships m where m.user_id = p_user_id),
    'vipUnlockedAt', (select m.unlocked_at from public.shopmore_vip_memberships m where m.user_id = p_user_id),
    'vipThreshold', 5000,
    'checkedInToday', exists(
      select 1 from public.shopmore_points_ledger l
      where l.user_id = p_user_id
        and l.source_key = 'checkin:' || to_char((now() at time zone 'Africa/Lagos')::date, 'YYYY-MM-DD')
    )
  );
$$;
revoke all on function public.shopmore_loyalty_summary(uuid) from public, anon, authenticated;
grant execute on function public.shopmore_loyalty_summary(uuid) to service_role;

create or replace function public.shopmore_redeem_product(
  p_user_id uuid,
  p_product_id text,
  p_address_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products%rowtype;
  v_address public.customer_addresses%rowtype;
  v_balance integer;
  v_cost integer;
  v_redemption public.shopmore_point_redemptions%rowtype;
begin
  if p_user_id is null or nullif(trim(p_product_id), '') is null or p_address_id is null then
    raise exception 'Choose a product and delivery address';
  end if;

  perform 1 from public.profiles p where p.id = p_user_id for update;
  if not found then raise exception 'Customer account was not found'; end if;

  select * into v_address
  from public.customer_addresses a
  where a.id = p_address_id and a.user_id = p_user_id
  for share;
  if not found then raise exception 'Choose one of your saved delivery addresses'; end if;

  select * into v_product
  from public.products p
  where p.id = p_product_id and p.active = true and p.seller_id is null and p.stock > 0
  for update;
  if not found then raise exception 'This reward is no longer available'; end if;

  if exists(select 1 from public.product_variants v where v.product_id = v_product.id) then
    raise exception 'This product needs a specific option and cannot be redeemed here';
  end if;

  v_cost := ceil(v_product.price)::integer;
  if v_cost < 1 then raise exception 'This reward has an invalid points value'; end if;
  select coalesce(sum(l.points_delta), 0)::integer into v_balance
  from public.shopmore_points_ledger l where l.user_id = p_user_id;
  if v_balance < v_cost then
    raise exception 'You need % more points to redeem this reward', (v_cost-v_balance);
  end if;

  insert into public.shopmore_point_redemptions(
    user_id, product_id, product_title, product_image_url, points_spent, address_id,
    recipient_name, phone, delivery_address, city, state
  ) values (
    p_user_id, v_product.id, v_product.title, coalesce(v_product.image_url, ''),
    v_cost, v_address.id, v_address.recipient_name, v_address.phone,
    v_address.address, v_address.city, v_address.state
  ) returning * into v_redemption;

  insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
  values (p_user_id, -v_cost, 'redemption', 'redemption:' || v_redemption.id::text, 'Redeemed ' || v_product.title)
  on conflict (user_id, source_key) do nothing;

  update public.products set stock = stock - 1, updated_at = now()
  where id = v_product.id and stock > 0;
  if not found then raise exception 'This reward is no longer in stock'; end if;

  return to_jsonb(v_redemption);
end;
$$;
revoke all on function public.shopmore_redeem_product(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.shopmore_redeem_product(uuid, text, uuid) to service_role;

create or replace function public.shopmore_update_point_redemption(
  p_redemption_id uuid,
  p_admin_id uuid,
  p_status text,
  p_tracking_reference text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_redemption public.shopmore_point_redemptions%rowtype;
  v_tracking text := left(trim(coalesce(p_tracking_reference, '')), 120);
begin
  if p_admin_id is null or not exists(
    select 1 from public.profiles p where p.id = p_admin_id and p.role = 'admin'
  ) then raise exception 'Admin access required'; end if;

  if p_status not in ('processing','shipped','delivered','cancelled') then
    raise exception 'Choose a valid redemption status';
  end if;

  select * into v_redemption
  from public.shopmore_point_redemptions r
  where r.id = p_redemption_id
  for update;
  if not found then raise exception 'Redemption not found'; end if;
  if v_redemption.status = p_status then
    return to_jsonb(v_redemption);
  end if;

  if not (
    (v_redemption.status = 'pending' and p_status in ('processing','cancelled')) or
    (v_redemption.status = 'processing' and p_status in ('shipped','cancelled')) or
    (v_redemption.status = 'shipped' and p_status = 'delivered')
  ) then
    raise exception 'This redemption cannot move from % to %', v_redemption.status, p_status;
  end if;

  if p_status = 'cancelled' then
    update public.products set stock = stock + 1, updated_at = now()
    where id = v_redemption.product_id;
    insert into public.shopmore_points_ledger(user_id, points_delta, source_type, source_key, description)
    values (v_redemption.user_id, v_redemption.points_spent, 'redemption_refund',
      'redemption-refund:' || v_redemption.id::text, 'Points returned for cancelled reward redemption')
    on conflict (user_id, source_key) do nothing;
  end if;

  update public.shopmore_point_redemptions
  set status = p_status,
      tracking_reference = case when v_tracking <> '' then v_tracking else tracking_reference end,
      updated_at = now()
  where id = v_redemption.id
  returning * into v_redemption;
  return to_jsonb(v_redemption);
end;
$$;
revoke all on function public.shopmore_update_point_redemption(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.shopmore_update_point_redemption(uuid, uuid, text, text) to service_role;

-- Earned VIP applies a 2% subtotal discount. This trigger runs on new orders and
-- when coupon/automatic-promotion functions recalculate an order total.
create or replace function public.shopmore_apply_vip_order_discount()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_discount numeric(12,2) := 0;
begin
  if new.user_id is not null
     and new.status = 'pending'
     and new.payment_status = 'pending'
     and exists(select 1 from public.shopmore_vip_memberships m where m.user_id = new.user_id) then
    v_discount := round(coalesce(new.subtotal, 0) * 0.02, 2);
    new.vip_discount_amount := v_discount;
    new.total := greatest(0, round(coalesce(new.total, 0) - v_discount, 2));
  else
    new.vip_discount_amount := coalesce(new.vip_discount_amount, 0);
  end if;
  return new;
end;
$$;
revoke all on function public.shopmore_apply_vip_order_discount() from public, anon, authenticated;
drop trigger if exists shopmore_apply_vip_order_discount on public.orders;
create trigger shopmore_apply_vip_order_discount
before insert or update of total on public.orders
for each row execute function public.shopmore_apply_vip_order_discount();


-- Return only products that can be redeemed without selecting an option.
create or replace function public.shopmore_points_mall_catalog()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', item.id,
    'title', item.title,
    'category', item.category,
    'price', item.price,
    'stock', item.stock,
    'image_url', item.image_url,
    'images', item.images
  ) order by item.created_at desc), '[]'::jsonb)
  from (
    select p.id, p.title, p.category, p.price, p.stock, p.image_url, p.images, p.created_at
    from public.products p
    where p.active = true
      and p.seller_id is null
      and p.stock > 0
      and not exists(select 1 from public.product_variants v where v.product_id = p.id)
    order by p.created_at desc
    limit 100
  ) item;
$$;
revoke all on function public.shopmore_points_mall_catalog() from public, anon, authenticated;
grant execute on function public.shopmore_points_mall_catalog() to service_role;
