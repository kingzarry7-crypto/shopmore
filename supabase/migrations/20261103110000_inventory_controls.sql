-- Audited inventory adjustments and race-safe order stock reservations.
-- Additive only: existing products, orders, and order items are preserved.

alter table public.products
  add column if not exists low_stock_threshold integer not null default 5;

alter table public.products
  drop constraint if exists products_low_stock_threshold_check;
alter table public.products
  add constraint products_low_stock_threshold_check
  check (low_stock_threshold >= 0);

create table if not exists public.inventory_adjustments (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete restrict,
  previous_stock integer not null check (previous_stock >= 0),
  quantity_delta integer not null,
  new_stock integer not null check (new_stock >= 0),
  previous_low_stock_threshold integer not null check (previous_low_stock_threshold >= 0),
  new_low_stock_threshold integer not null check (new_low_stock_threshold >= 0),
  reason text not null check (char_length(trim(reason)) between 3 and 500),
  adjusted_by uuid not null references auth.users(id) on delete restrict,
  adjusted_by_email text not null,
  created_at timestamptz not null default now(),
  check (new_stock = previous_stock + quantity_delta)
);

create index if not exists inventory_adjustments_product_created_idx
  on public.inventory_adjustments (product_id, created_at desc);

alter table public.inventory_adjustments enable row level security;
revoke all on table public.inventory_adjustments from public, anon, authenticated, service_role;
grant select, insert on table public.inventory_adjustments to service_role;

create or replace function public.adjust_product_inventory(
  p_product_id text,
  p_quantity_delta integer,
  p_low_stock_threshold integer,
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
  v_product public.products%rowtype;
  v_new_stock integer;
  v_new_threshold integer;
  v_audit public.inventory_adjustments%rowtype;
begin
  if p_adjusted_by is null or nullif(trim(p_adjusted_by_email), '') is null then
    raise exception 'Authenticated admin identity is required';
  end if;
  if p_quantity_delta is null or abs(p_quantity_delta) > 100000 then
    raise exception 'Stock change must be a whole number within the allowed range';
  end if;
  if p_low_stock_threshold is not null and (p_low_stock_threshold < 0 or p_low_stock_threshold > 1000000) then
    raise exception 'Low-stock threshold must be between 0 and 1,000,000';
  end if;
  if p_quantity_delta = 0 and p_low_stock_threshold is null then
    raise exception 'No inventory change was supplied';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) not between 3 and 500 then
    raise exception 'A reason between 3 and 500 characters is required';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'Product not found';
  end if;

  v_new_stock := v_product.stock + p_quantity_delta;
  v_new_threshold := coalesce(p_low_stock_threshold, v_product.low_stock_threshold);

  if v_new_stock < 0 then
    raise exception 'Stock cannot be reduced below zero';
  end if;
  if v_new_stock = v_product.stock
     and v_new_threshold = v_product.low_stock_threshold then
    raise exception 'Inventory is already at those values';
  end if;

  update public.products
  set stock = v_new_stock,
      low_stock_threshold = v_new_threshold,
      updated_at = now()
  where id = p_product_id;

  insert into public.inventory_adjustments (
    product_id, previous_stock, quantity_delta, new_stock,
    previous_low_stock_threshold, new_low_stock_threshold,
    reason, adjusted_by, adjusted_by_email
  ) values (
    p_product_id, v_product.stock, p_quantity_delta, v_new_stock,
    v_product.low_stock_threshold, v_new_threshold,
    trim(p_reason), p_adjusted_by, lower(trim(p_adjusted_by_email))
  ) returning * into v_audit;

  return jsonb_build_object(
    'adjustment_id', v_audit.id,
    'product_id', p_product_id,
    'previous_stock', v_product.stock,
    'quantity_delta', p_quantity_delta,
    'new_stock', v_new_stock,
    'previous_low_stock_threshold', v_product.low_stock_threshold,
    'new_low_stock_threshold', v_new_threshold,
    'reason', v_audit.reason,
    'adjusted_by', v_audit.adjusted_by,
    'adjusted_by_email', v_audit.adjusted_by_email,
    'created_at', v_audit.created_at
  );
end;
$$;

revoke all on function public.adjust_product_inventory(text, integer, integer, text, uuid, text) from public;
revoke all on function public.adjust_product_inventory(text, integer, integer, text, uuid, text) from anon;
revoke all on function public.adjust_product_inventory(text, integer, integer, text, uuid, text) from authenticated;
grant execute on function public.adjust_product_inventory(text, integer, integer, text, uuid, text) to service_role;

-- Lock the order row before checking or changing its reservation flag.
-- This makes repeated/concurrent calls idempotent and prevents duplicate deductions.
create or replace function public.reserve_order_stock(p_order_id uuid)
returns void
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_item_count integer := 0;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.stock_reserved then
    return;
  end if;
  if v_order.status <> 'pending' or v_order.payment_status <> 'pending' then
    raise exception 'Only pending orders can reserve stock';
  end if;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id
    group by product_id
    order by product_id
  loop
    v_item_count := v_item_count + 1;
    update public.products
    set stock = stock - v_item.quantity,
        updated_at = now()
    where id = v_item.product_id
      and active = true
      and stock >= v_item.quantity;

    if not found then
      raise exception 'Insufficient stock for product %', v_item.product_id;
    end if;
  end loop;

  if v_item_count = 0 then
    raise exception 'Order has no items to reserve';
  end if;

  update public.orders
  set stock_reserved = true,
      updated_at = now()
  where id = p_order_id;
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
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    return;
  end if;
  if not v_order.stock_reserved or v_order.payment_status = 'paid' then
    return;
  end if;

  for v_item in
    select product_id, sum(quantity)::integer as quantity
    from public.order_items
    where order_id = p_order_id
    group by product_id
    order by product_id
  loop
    update public.products
    set stock = stock + v_item.quantity,
        updated_at = now()
    where id = v_item.product_id;

    if not found then
      raise exception 'Reserved product % no longer exists', v_item.product_id;
    end if;
  end loop;

  update public.orders
  set stock_reserved = false,
      updated_at = now()
  where id = p_order_id;
end;
$$;

revoke all on function public.reserve_order_stock(uuid) from public;
revoke all on function public.reserve_order_stock(uuid) from anon;
revoke all on function public.reserve_order_stock(uuid) from authenticated;
grant execute on function public.reserve_order_stock(uuid) to service_role;

revoke all on function public.release_order_stock(uuid) from public;
revoke all on function public.release_order_stock(uuid) from anon;
revoke all on function public.release_order_stock(uuid) from authenticated;
grant execute on function public.release_order_stock(uuid) to service_role;
