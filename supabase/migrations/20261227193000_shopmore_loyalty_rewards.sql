-- ShopMore VIP, points wallet and Points Mall.
-- All balance changes are performed by SECURITY DEFINER functions and trusted database triggers.
create table if not exists public.shopmore_loyalty_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  available_points bigint not null default 0 check (available_points >= 0),
  lifetime_points bigint not null default 0 check (lifetime_points >= 0),
  vip_unlocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shopmore_loyalty_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  activity_type text not null,
  source_id text not null,
  points_delta bigint not null check (points_delta <> 0),
  description text not null,
  created_at timestamptz not null default now(),
  constraint shopmore_loyalty_ledger_once unique (user_id, activity_type, source_id)
);
create index if not exists shopmore_loyalty_ledger_user_created_idx
  on public.shopmore_loyalty_ledger (user_id, created_at desc);

create table if not exists public.shopmore_loyalty_redemptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  product_id text not null references public.products(id) on delete restrict,
  product_title text not null,
  product_image_url text not null default '',
  points_cost bigint not null check (points_cost > 0),
  status text not null default 'pending' check (status in ('pending','processing','shipped','delivered','cancelled')),
  request_id uuid not null,
  delivery_address jsonb not null,
  tracking_code text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  shipped_at timestamptz,
  delivered_at timestamptz,
  cancelled_at timestamptz,
  constraint shopmore_loyalty_redemptions_request_once unique (user_id, request_id)
);
create index if not exists shopmore_loyalty_redemptions_user_created_idx
  on public.shopmore_loyalty_redemptions (user_id, created_at desc);
create index if not exists shopmore_loyalty_redemptions_status_created_idx
  on public.shopmore_loyalty_redemptions (status, created_at asc);

-- Existing customers start with a zero balance; the registration bonus is only for new accounts.
insert into public.shopmore_loyalty_accounts(user_id)
select id from public.profiles
on conflict (user_id) do nothing;

create or replace function public.shopmore_award_loyalty_points(
  p_user_id uuid,
  p_activity_type text,
  p_source_id text,
  p_points bigint,
  p_description text
) returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_ledger_id uuid;
begin
  if p_user_id is null or p_points is null or p_points <= 0 then
    raise exception 'Invalid loyalty award';
  end if;
  if coalesce(length(trim(p_activity_type)), 0) = 0
     or coalesce(length(trim(p_source_id)), 0) = 0 then
    raise exception 'A loyalty award source is required';
  end if;

  insert into public.shopmore_loyalty_accounts(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  insert into public.shopmore_loyalty_ledger(
    user_id, activity_type, source_id, points_delta, description
  ) values (
    p_user_id, p_activity_type, p_source_id, p_points, left(coalesce(p_description, 'ShopMore reward'), 180)
  )
  on conflict (user_id, activity_type, source_id) do nothing
  returning id into v_ledger_id;

  if v_ledger_id is null then
    return false;
  end if;

  update public.shopmore_loyalty_accounts
  set available_points = available_points + p_points,
      lifetime_points = lifetime_points + p_points,
      vip_unlocked_at = case
        when vip_unlocked_at is null and lifetime_points + p_points >= 10000 then now()
        else vip_unlocked_at
      end,
      updated_at = now()
  where user_id = p_user_id;

  return true;
end;
$$;

create or replace function public.shopmore_loyalty_new_customer()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.shopmore_loyalty_accounts(user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  perform public.shopmore_award_loyalty_points(
    new.id, 'registration', new.id::text, 100, 'Welcome to ShopMore'
  );
  return new;
end;
$$;

drop trigger if exists shopmore_loyalty_new_customer on public.profiles;
create trigger shopmore_loyalty_new_customer
after insert on public.profiles
for each row execute function public.shopmore_loyalty_new_customer();

create or replace function public.shopmore_loyalty_purchase_award()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_is_vip boolean := false;
  v_points bigint;
begin
  if new.user_id is null
     or new.status <> 'delivered'
     or new.payment_status <> 'paid'
     or old.status = 'delivered' then
    return new;
  end if;

  select vip_unlocked_at is not null
  into v_is_vip
  from public.shopmore_loyalty_accounts
  where user_id = new.user_id;

  -- 4 points per ₦100 of merchandise subtotal; VIP earns a 1.5x multiplier.
  v_points := floor(greatest(coalesce(new.subtotal, 0), 0) * 0.04)::bigint;
  if v_points = 0 and coalesce(new.subtotal, 0) > 0 then
    v_points := 1;
  end if;
  if v_points <= 0 then
    return new;
  end if;
  if coalesce(v_is_vip, false) then
    v_points := floor(v_points * 1.5)::bigint;
  end if;

  perform public.shopmore_award_loyalty_points(
    new.user_id, 'purchase_delivered', new.id::text, v_points,
    'Points earned from delivered order'
  );
  return new;
end;
$$;

drop trigger if exists shopmore_loyalty_purchase_award on public.orders;
create trigger shopmore_loyalty_purchase_award
after update of status, payment_status on public.orders
for each row
when (new.status = 'delivered' and new.payment_status = 'paid')
execute function public.shopmore_loyalty_purchase_award();

create or replace function public.shopmore_loyalty_review_award()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_has_photos boolean := false;
begin
  if new.status <> 'approved' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'approved' then
    return new;
  end if;

  perform public.shopmore_award_loyalty_points(
    new.user_id, 'review_approved', new.id::text, 200,
    'Points earned for an approved product review'
  );

  v_has_photos := coalesce(array_length(new.photos, 1), 0) > 0;
  if v_has_photos then
    perform public.shopmore_award_loyalty_points(
      new.user_id, 'review_photos', new.id::text, 200,
      'Bonus points for photos in an approved review'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists shopmore_loyalty_review_award on public.product_reviews;
create trigger shopmore_loyalty_review_award
after insert or update on public.product_reviews
for each row execute function public.shopmore_loyalty_review_award();

create or replace function public.shopmore_daily_checkin(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if p_user_id is null then
    raise exception 'Login required';
  end if;
  return public.shopmore_award_loyalty_points(
    p_user_id, 'daily_checkin', current_date::text, 10,
    'Daily ShopMore check-in'
  );
end;
$$;

create or replace function public.redeem_shopmore_points_product(
  p_user_id uuid,
  p_product_id text,
  p_address_id uuid,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_existing public.shopmore_loyalty_redemptions%rowtype;
  v_account public.shopmore_loyalty_accounts%rowtype;
  v_product public.products%rowtype;
  v_address jsonb;
  v_cost bigint;
  v_redemption public.shopmore_loyalty_redemptions%rowtype;
begin
  if p_user_id is null or p_product_id is null or p_address_id is null or p_request_id is null then
    raise exception 'Choose a product and delivery address';
  end if;

  select * into v_existing
  from public.shopmore_loyalty_redemptions
  where user_id = p_user_id and request_id = p_request_id;
  if found then
    return to_jsonb(v_existing);
  end if;

  insert into public.shopmore_loyalty_accounts(user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select * into v_account
  from public.shopmore_loyalty_accounts
  where user_id = p_user_id
  for update;

  -- Recheck after acquiring the account lock so two simultaneous retries cannot debit twice.
  select * into v_existing
  from public.shopmore_loyalty_redemptions
  where user_id = p_user_id and request_id = p_request_id;
  if found then
    return to_jsonb(v_existing);
  end if;

  select jsonb_build_object(
    'id', id, 'label', label, 'recipient_name', recipient_name,
    'phone', phone, 'address', address, 'city', city, 'state', state
  ) into v_address
  from public.customer_addresses
  where id = p_address_id and user_id = p_user_id;
  if v_address is null then
    raise exception 'Choose one of your saved delivery addresses';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and active = true
  for update;
  if not found then
    raise exception 'This reward is no longer available';
  end if;
  if v_product.stock < 1 then
    raise exception 'This reward is out of stock';
  end if;
  if exists (
    select 1 from public.product_variants
    where product_id = p_product_id and active = true
  ) then
    raise exception 'Products with selectable options cannot be redeemed yet';
  end if;

  v_cost := greatest(1, ceil(v_product.price)::bigint);
  if v_account.available_points < v_cost then
    raise exception 'You do not have enough points for this reward';
  end if;

  update public.products
  set stock = stock - 1, updated_at = now()
  where id = p_product_id and stock > 0;
  if not found then
    raise exception 'This reward has just sold out. Refresh and try another item';
  end if;

  insert into public.shopmore_loyalty_redemptions(
    user_id, product_id, product_title, product_image_url, points_cost,
    request_id, delivery_address
  ) values (
    p_user_id, v_product.id, v_product.title, coalesce(v_product.image_url, ''),
    v_cost, p_request_id, v_address
  )
  returning * into v_redemption;

  update public.shopmore_loyalty_accounts
  set available_points = available_points - v_cost,
      updated_at = now()
  where user_id = p_user_id;

  insert into public.shopmore_loyalty_ledger(
    user_id, activity_type, source_id, points_delta, description
  ) values (
    p_user_id, 'points_mall_redemption', v_redemption.id::text, -v_cost,
    'Redeemed ' || left(v_product.title, 120) || ' from the Points Mall'
  );

  return to_jsonb(v_redemption);
end;
$$;

create or replace function public.update_shopmore_redemption_status(
  p_redemption_id uuid,
  p_status text,
  p_tracking_code text default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_redemption public.shopmore_loyalty_redemptions%rowtype;
  v_tracking text := left(trim(coalesce(p_tracking_code, '')), 100);
begin
  if p_status not in ('processing', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Choose a valid redemption status';
  end if;

  select * into v_redemption
  from public.shopmore_loyalty_redemptions
  where id = p_redemption_id
  for update;
  if not found then
    raise exception 'Redemption not found';
  end if;

  if v_redemption.status = p_status then
    return to_jsonb(v_redemption);
  end if;

  if p_status = 'cancelled' then
    if v_redemption.status not in ('pending', 'processing') then
      raise exception 'A reward cannot be cancelled after it has shipped';
    end if;

    update public.products
    set stock = stock + 1, updated_at = now()
    where id = v_redemption.product_id;

    insert into public.shopmore_loyalty_ledger(
      user_id, activity_type, source_id, points_delta, description
    ) values (
      v_redemption.user_id, 'redemption_refund', v_redemption.id::text,
      v_redemption.points_cost, 'Points returned for a cancelled redemption'
    )
    on conflict (user_id, activity_type, source_id) do nothing;

    if found then
      update public.shopmore_loyalty_accounts
      set available_points = available_points + v_redemption.points_cost,
          updated_at = now()
      where user_id = v_redemption.user_id;
    end if;

    update public.shopmore_loyalty_redemptions
    set status = 'cancelled', cancelled_at = now(), updated_at = now()
    where id = p_redemption_id
    returning * into v_redemption;
    return to_jsonb(v_redemption);
  end if;

  if p_status = 'processing' and v_redemption.status <> 'pending' then
    raise exception 'Only pending redemptions can be processed';
  elsif p_status = 'shipped' and v_redemption.status <> 'processing' then
    raise exception 'Only processing redemptions can be shipped';
  elsif p_status = 'delivered' and v_redemption.status <> 'shipped' then
    raise exception 'Only shipped redemptions can be marked delivered';
  end if;

  if p_status = 'shipped' and v_tracking = '' then
    raise exception 'Enter the tracking code before marking this reward as shipped';
  end if;

  update public.shopmore_loyalty_redemptions
  set status = p_status,
      tracking_code = case when p_status = 'shipped' then v_tracking else tracking_code end,
      shipped_at = case when p_status = 'shipped' then now() else shipped_at end,
      delivered_at = case when p_status = 'delivered' then now() else delivered_at end,
      updated_at = now()
  where id = p_redemption_id
  returning * into v_redemption;

  return to_jsonb(v_redemption);
end;
$$;


-- Keep reward fulfilment history while anonymising delivery details if a customer
-- requests account deletion. Balance and points ledger still cascade with the profile.
create or replace function public.shopmore_loyalty_anonymize_redemptions_on_profile_delete()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if exists (
    select 1
    from public.shopmore_loyalty_redemptions
    where user_id = old.id
      and status in ('pending', 'processing', 'shipped')
  ) then
    raise exception 'OPEN_LOYALTY_REDEMPTIONS';
  end if;

  update public.shopmore_loyalty_redemptions
  set user_id = null,
      delivery_address = jsonb_build_object(
        'recipient_name', 'Deleted customer',
        'phone', '',
        'address', '[deleted]',
        'city', '[deleted]',
        'state', '[deleted]'
      ),
      updated_at = now()
  where user_id = old.id;
  return old;
end;
$$;

drop trigger if exists shopmore_loyalty_redemption_privacy_on_profile_delete on public.profiles;
create trigger shopmore_loyalty_redemption_privacy_on_profile_delete
before delete on public.profiles
for each row execute function public.shopmore_loyalty_anonymize_redemptions_on_profile_delete();

revoke all on function public.shopmore_loyalty_anonymize_redemptions_on_profile_delete() from public, anon, authenticated;

-- Customers cannot read or mutate reward balances directly. All access is session-checked
-- by the API and all writes are performed through the service-role-only functions above.
alter table public.shopmore_loyalty_accounts enable row level security;
alter table public.shopmore_loyalty_ledger enable row level security;
alter table public.shopmore_loyalty_redemptions enable row level security;
revoke all on public.shopmore_loyalty_accounts from public, anon, authenticated;
revoke all on public.shopmore_loyalty_ledger from public, anon, authenticated;
revoke all on public.shopmore_loyalty_redemptions from public, anon, authenticated;
grant all on public.shopmore_loyalty_accounts to service_role;
grant all on public.shopmore_loyalty_ledger to service_role;
grant all on public.shopmore_loyalty_redemptions to service_role;

revoke all on function public.shopmore_award_loyalty_points(uuid, text, text, bigint, text) from public, anon, authenticated;
revoke all on function public.shopmore_daily_checkin(uuid) from public, anon, authenticated;
revoke all on function public.redeem_shopmore_points_product(uuid, text, uuid, uuid) from public, anon, authenticated;
revoke all on function public.update_shopmore_redemption_status(uuid, text, text) from public, anon, authenticated;
grant execute on function public.shopmore_daily_checkin(uuid) to service_role;
grant execute on function public.redeem_shopmore_points_product(uuid, text, uuid, uuid) to service_role;
grant execute on function public.update_shopmore_redemption_status(uuid, text, text) to service_role;
