-- Product variants: exact option combinations with independent prices and stock.
-- Additive migration; existing products and orders remain compatible.

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  sku text not null default '',
  attributes jsonb not null default '{}'::jsonb,
  price numeric(12,2) not null check (price > 0),
  stock integer not null default 0 check (stock >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(attributes) = 'object'),
  unique (product_id, sku),
  unique (product_id, attributes)
);

create index if not exists product_variants_product_active_idx
  on public.product_variants(product_id, active, sort_order);

drop trigger if exists product_variants_updated_at on public.product_variants;
create trigger product_variants_updated_at before update on public.product_variants
for each row execute function public.set_updated_at();

alter table public.product_variants enable row level security;
revoke all on table public.product_variants from public, anon, authenticated;
grant all on table public.product_variants to service_role;

alter table public.order_items
  add column if not exists variant_id uuid references public.product_variants(id) on delete restrict,
  add column if not exists variant_label text not null default '';

create index if not exists order_items_variant_id_idx
  on public.order_items(variant_id) where variant_id is not null;

create table if not exists public.variant_inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  previous_stock integer not null check (previous_stock >= 0),
  quantity_delta integer not null,
  new_stock integer not null check (new_stock >= 0),
  reason text not null check (char_length(trim(reason)) between 3 and 500),
  adjusted_by uuid not null references auth.users(id) on delete restrict,
  adjusted_by_email text not null,
  created_at timestamptz not null default now(),
  check (new_stock = previous_stock + quantity_delta)
);

create index if not exists variant_inventory_adjustments_variant_created_idx
  on public.variant_inventory_adjustments(variant_id, created_at desc);

alter table public.variant_inventory_adjustments enable row level security;
revoke all on table public.variant_inventory_adjustments from public, anon, authenticated;
grant select, insert on table public.variant_inventory_adjustments to service_role;

create or replace function public.adjust_product_variant_inventory(
  p_variant_id uuid,
  p_quantity_delta integer,
  p_reason text,
  p_adjusted_by uuid,
  p_adjusted_by_email text
)
returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_variant public.product_variants%rowtype;
  v_new_stock integer;
  v_audit public.variant_inventory_adjustments%rowtype;
begin
  if p_adjusted_by is null or nullif(trim(p_adjusted_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_quantity_delta is null or abs(p_quantity_delta) > 100000 then
    raise exception 'Stock change must be a whole number within the allowed range';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'A reason between 3 and 500 characters is required';
  end if;

  select * into v_variant
  from public.product_variants
  where id = p_variant_id
  for update;

  if not found then raise exception 'Product variant not found'; end if;
  v_new_stock := v_variant.stock + p_quantity_delta;
  if v_new_stock < 0 then raise exception 'Variant stock cannot be reduced below zero'; end if;
  if p_quantity_delta = 0 then raise exception 'Enter a non-zero stock adjustment'; end if;

  update public.product_variants
  set stock = v_new_stock, updated_at = now()
  where id = p_variant_id;

  insert into public.variant_inventory_adjustments(
    variant_id, previous_stock, quantity_delta, new_stock, reason, adjusted_by, adjusted_by_email
  ) values (
    p_variant_id, v_variant.stock, p_quantity_delta, v_new_stock,
    trim(p_reason), p_adjusted_by, lower(trim(p_adjusted_by_email))
  ) returning * into v_audit;

  return jsonb_build_object(
    'adjustment_id', v_audit.id,
    'variant_id', p_variant_id,
    'previous_stock', v_variant.stock,
    'quantity_delta', p_quantity_delta,
    'new_stock', v_new_stock,
    'reason', v_audit.reason,
    'adjusted_by_email', v_audit.adjusted_by_email,
    'created_at', v_audit.created_at
  );
end;
$$;

revoke all on function public.adjust_product_variant_inventory(uuid, integer, text, uuid, text) from public, anon, authenticated;
grant execute on function public.adjust_product_variant_inventory(uuid, integer, text, uuid, text) to service_role;

-- Reserve variant stock and legacy product stock atomically within the order transaction.
create or replace function public.reserve_order_stock(p_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if v_order.stock_reserved then return; end if;
  if v_order.status <> 'pending' or v_order.payment_status <> 'pending' then
    raise exception 'Only pending orders can reserve stock';
  end if;

  for v_item in
    select variant_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id and variant_id is not null
    group by variant_id order by variant_id
  loop
    update public.product_variants pv
    set stock = pv.stock - v_item.quantity, updated_at = now()
    from public.products p
    where pv.id = v_item.variant_id
      and p.id = pv.product_id
      and p.active = true
      and pv.active = true
      and pv.stock >= v_item.quantity;
    if not found then
      raise exception 'Selected product option is sold out or has insufficient stock';
    end if;
  end loop;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id and variant_id is null
    group by product_id order by product_id
  loop
    update public.products
    set stock = stock - v_item.quantity, updated_at = now()
    where id = v_item.product_id and active = true and stock >= v_item.quantity;
    if not found then raise exception 'Insufficient stock for product %', v_item.product_id; end if;
  end loop;

  if not exists(select 1 from public.order_items where order_id = p_order_id) then
    raise exception 'Order has no items to reserve';
  end if;
  update public.orders set stock_reserved = true, updated_at = now() where id = p_order_id;
end;
$$;

create or replace function public.release_order_stock(p_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or not v_order.stock_reserved or v_order.payment_status = 'paid' then return; end if;

  for v_item in
    select variant_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id and variant_id is not null
    group by variant_id order by variant_id
  loop
    update public.product_variants
    set stock = stock + v_item.quantity, updated_at = now()
    where id = v_item.variant_id;
    if not found then raise exception 'Reserved product variant % no longer exists', v_item.variant_id; end if;
  end loop;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id and variant_id is null
    group by product_id order by product_id
  loop
    update public.products
    set stock = stock + v_item.quantity, updated_at = now()
    where id = v_item.product_id;
    if not found then raise exception 'Reserved product % no longer exists', v_item.product_id; end if;
  end loop;

  update public.orders set stock_reserved = false, updated_at = now() where id = p_order_id;
end;
$$;

revoke all on function public.reserve_order_stock(uuid) from public, anon, authenticated;
revoke all on function public.release_order_stock(uuid) from public, anon, authenticated;
grant execute on function public.reserve_order_stock(uuid) to service_role;
grant execute on function public.release_order_stock(uuid) to service_role;
