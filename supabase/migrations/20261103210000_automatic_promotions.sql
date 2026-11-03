-- Automatic, scheduled promotions with server-authoritative checkout calculation.
create table if not exists public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 3 and 120),
  description text not null default '' check (char_length(description) <= 500),
  discount_type text not null check (discount_type in ('percentage','fixed')),
  discount_value numeric(12,2) not null check (discount_value > 0),
  scope text not null default 'all' check (scope in ('all','category','products')),
  categories text[] not null default '{}',
  product_ids text[] not null default '{}',
  minimum_subtotal numeric(12,2) not null default 0 check (minimum_subtotal >= 0),
  maximum_discount numeric(12,2) check (maximum_discount is null or maximum_discount > 0),
  max_redemptions integer check (max_redemptions is null or max_redemptions > 0),
  per_user_limit integer not null default 1 check (per_user_limit between 1 and 100),
  priority integer not null default 0 check (priority between 0 and 1000),
  starts_at timestamptz,
  ends_at timestamptz,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_percentage_value_check check (discount_type <> 'percentage' or discount_value <= 100),
  constraint promotions_scope_values_check check (
    (scope = 'all') or (scope = 'category' and cardinality(categories) > 0) or
    (scope = 'products' and cardinality(product_ids) > 0)
  ),
  constraint promotions_dates_check check (starts_at is null or ends_at is null or starts_at < ends_at)
);

alter table public.orders
  add column if not exists promotion_id uuid references public.promotions(id) on delete set null,
  add column if not exists promotion_name text,
  add column if not exists promotion_discount_amount numeric(12,2) not null default 0;
alter table public.orders drop constraint if exists orders_promotion_discount_amount_check;
alter table public.orders add constraint orders_promotion_discount_amount_check
  check (promotion_discount_amount >= 0 and promotion_discount_amount <= subtotal);
alter table public.orders drop constraint if exists orders_total_discount_stack_check;
alter table public.orders add constraint orders_total_discount_stack_check
  check (discount_amount = 0 or promotion_discount_amount = 0);

create table if not exists public.promotion_redemptions (
  id uuid primary key default gen_random_uuid(),
  promotion_id uuid not null references public.promotions(id) on delete restrict,
  order_id uuid not null unique references public.orders(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  promotion_name text not null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  discount_amount numeric(12,2) not null check (discount_amount > 0),
  redeemed_at timestamptz not null default now()
);
create index if not exists promotion_redemptions_promotion_idx on public.promotion_redemptions(promotion_id, redeemed_at desc);
create index if not exists promotion_redemptions_user_idx on public.promotion_redemptions(user_id, promotion_id);

alter table public.promotions enable row level security;
alter table public.promotion_redemptions enable row level security;
revoke all on table public.promotions from public, anon, authenticated, service_role;
grant select, insert, update on table public.promotions to service_role;
revoke all on table public.promotion_redemptions from public, anon, authenticated, service_role;
grant select, insert on table public.promotion_redemptions to service_role;

create or replace function public.apply_automatic_promotion(
  p_order_id uuid, p_user_id uuid, p_subtotal numeric, p_cart_items jsonb
) returns jsonb
language plpgsql security invoker set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_promotion public.promotions%rowtype;
  v_best public.promotions%rowtype;
  v_item jsonb;
  v_eligible numeric(12,2);
  v_candidate numeric(12,2);
  v_best_discount numeric(12,2) := 0;
  v_uses integer;
  v_user_uses integer;
  v_total numeric(12,2);
begin
  if p_order_id is null or p_user_id is null or p_subtotal is null or p_subtotal <= 0
     or jsonb_typeof(p_cart_items) <> 'array' then
    raise exception 'Promotion checkout details are invalid';
  end if;
  select * into v_order from public.orders
   where id = p_order_id and user_id = p_user_id for update;
  if not found or v_order.status <> 'pending' or v_order.payment_status <> 'pending' then
    raise exception 'Order is not eligible for a promotion';
  end if;
  if round(v_order.subtotal,2) <> round(p_subtotal,2) then
    raise exception 'Order subtotal does not match';
  end if;
  if v_order.coupon_code is not null or v_order.discount_amount > 0 then
    raise exception 'A coupon code is already applied; automatic promotions cannot be stacked';
  end if;
  if v_order.promotion_id is not null or v_order.promotion_discount_amount > 0 then
    raise exception 'An automatic promotion has already been applied';
  end if;

  for v_promotion in
    select * from public.promotions
     where active = true
       and (starts_at is null or starts_at <= now())
       and (ends_at is null or ends_at > now())
       and minimum_subtotal <= p_subtotal
     order by priority desc, created_at asc
     for update
  loop
    select count(*)::integer into v_uses
      from public.promotion_redemptions r
      join public.orders o on o.id = r.order_id
     where r.promotion_id = v_promotion.id
       and o.payment_status not in ('failed','refunded')
       and o.status <> 'cancelled';
    if v_promotion.max_redemptions is not null and v_uses >= v_promotion.max_redemptions then continue; end if;

    select count(*)::integer into v_user_uses
      from public.promotion_redemptions r
      join public.orders o on o.id = r.order_id
     where r.promotion_id = v_promotion.id and r.user_id = p_user_id
       and o.payment_status not in ('failed','refunded') and o.status <> 'cancelled';
    if v_user_uses >= v_promotion.per_user_limit then continue; end if;

    v_eligible := 0;
    for v_item in select value from jsonb_array_elements(p_cart_items)
    loop
      if v_promotion.scope = 'all'
        or (v_promotion.scope = 'category' and coalesce(v_item->>'category','') = any(v_promotion.categories))
        or (v_promotion.scope = 'products' and coalesce(v_item->>'product_id','') = any(v_promotion.product_ids))
      then
        v_eligible := v_eligible + greatest(0, coalesce((v_item->>'line_total')::numeric,0));
      end if;
    end loop;
    if v_eligible <= 0 then continue; end if;
    if v_promotion.discount_type = 'percentage' then
      v_candidate := round(v_eligible * v_promotion.discount_value / 100, 2);
    else
      v_candidate := least(v_eligible, v_promotion.discount_value);
    end if;
    if v_promotion.maximum_discount is not null then
      v_candidate := least(v_candidate, v_promotion.maximum_discount);
    end if;
    v_candidate := least(v_candidate, round(p_subtotal,2));
    if v_candidate > v_best_discount then
      v_best_discount := v_candidate;
      v_best := v_promotion;
    end if;
  end loop;

  if v_best_discount <= 0 then
    return jsonb_build_object('promotion_applied', false, 'discount_amount', 0, 'total', round(v_order.subtotal + v_order.shipping,2));
  end if;
  insert into public.promotion_redemptions(promotion_id,order_id,user_id,promotion_name,subtotal,discount_amount)
  values(v_best.id,v_order.id,p_user_id,v_best.name,round(p_subtotal,2),v_best_discount);
  v_total := greatest(0,round(v_order.subtotal - v_best_discount + v_order.shipping,2));
  update public.orders set promotion_id=v_best.id,promotion_name=v_best.name,
    promotion_discount_amount=v_best_discount,total=v_total,updated_at=now()
   where id=v_order.id;
  return jsonb_build_object('promotion_applied',true,'promotion_id',v_best.id,
    'promotion_name',v_best.name,'discount_amount',v_best_discount,
    'subtotal',round(v_order.subtotal,2),'shipping',round(v_order.shipping,2),'total',v_total);
end;
$$;
revoke all on function public.apply_automatic_promotion(uuid,uuid,numeric,jsonb) from public, anon, authenticated;
grant execute on function public.apply_automatic_promotion(uuid,uuid,numeric,jsonb) to service_role;
