-- Product shipping origin and immutable delivery snapshots for ShopMore customer orders.
-- Existing products remain unclassified (NULL); no origin is guessed or backfilled.
alter table public.products
  add column if not exists shipping_origin text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists delivery_fee numeric(12,2);

alter table public.products drop constraint if exists products_shipping_origin_check;
alter table public.products add constraint products_shipping_origin_check
  check (shipping_origin is null or shipping_origin in ('nigeria', 'overseas'));
alter table public.products drop constraint if exists products_estimated_delivery_days_check;
alter table public.products add constraint products_estimated_delivery_days_check
  check (estimated_delivery_days is null or estimated_delivery_days between 1 and 90);
alter table public.products drop constraint if exists products_delivery_fee_check;
alter table public.products add constraint products_delivery_fee_check
  check (delivery_fee is null or (delivery_fee >= 0 and delivery_fee <= 1000000000));

alter table public.orders
  add column if not exists delivery_fee numeric(12,2) not null default 0,
  add column if not exists delivery_method text not null default 'standard',
  add column if not exists shipping_origin_summary text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists delivery_estimate text,
  add column if not exists delivery_address_snapshot text;

alter table public.order_items
  add column if not exists shipping_origin text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists delivery_fee_snapshot numeric(12,2);

-- The configured default was previously NGN 1,500. Preserve every custom city
-- rate and only upgrade the old default value to the requested NGN 2,000.
update public.store_settings set shipping_fee = 2000, updated_at = now()
where id = 1 and shipping_fee = 1500;

create or replace function public.snapshot_shopmore_order_item_delivery()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_product public.products%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_product from public.products where id = new.product_id;
  if not found then raise exception 'Product not found while snapshotting delivery details'; end if;
  select * into v_order from public.orders where id = new.order_id;
  if not found then raise exception 'Order not found while snapshotting delivery details'; end if;

  new.shipping_origin := v_product.shipping_origin;
  new.estimated_delivery_days := coalesce(
    v_product.estimated_delivery_days,
    case v_product.shipping_origin when 'nigeria' then 3 when 'overseas' then 10 else null end
  );
  -- A product-specific amount overrides the destination rate for that line.
  -- Otherwise snapshot the already-resolved order destination fee. The order
  -- later uses the highest line fee once, never a sum of per-item fees.
  new.delivery_fee_snapshot := greatest(coalesce(v_product.delivery_fee, 0), coalesce(v_order.shipping, 0));
  return new;
end;
$$;

drop trigger if exists snapshot_shopmore_order_item_delivery on public.order_items;
create trigger snapshot_shopmore_order_item_delivery
before insert on public.order_items
for each row execute function public.snapshot_shopmore_order_item_delivery();

create or replace function public.refresh_shopmore_order_delivery_snapshot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_fee numeric(12,2);
  v_days integer;
  v_has_unknown boolean;
  v_has_nigeria boolean;
  v_has_overseas boolean;
  v_origin_summary text;
  v_estimate text;
begin
  select * into v_order from public.orders where id = new.order_id for update;
  if not found then return new; end if;

  select
    coalesce(max(coalesce(oi.delivery_fee_snapshot, 0)), 0),
    max(oi.estimated_delivery_days),
    coalesce(bool_or(oi.shipping_origin is null), false),
    coalesce(bool_or(oi.shipping_origin = 'nigeria'), false),
    coalesce(bool_or(oi.shipping_origin = 'overseas'), false)
  into v_fee, v_days, v_has_unknown, v_has_nigeria, v_has_overseas
  from public.order_items oi
  where oi.order_id = new.order_id;

  v_origin_summary := case
    when v_has_unknown then 'unclassified'
    when v_has_nigeria and v_has_overseas then 'mixed'
    when v_has_overseas then 'overseas'
    when v_has_nigeria then 'nigeria'
    else null
  end;
  if v_has_unknown or v_days is null then
    v_estimate := 'Delivery timing to be confirmed';
    v_days := null;
  elsif v_days = 3 then
    v_estimate := 'Within 72 hours';
  elsif v_days = 10 then
    v_estimate := 'Approximately 10 days';
  else
    v_estimate := 'Approximately ' || v_days::text || ' days';
  end if;

  update public.orders
  set shipping = v_fee,
      delivery_fee = v_fee,
      total = subtotal + v_fee,
      delivery_method = 'standard',
      shipping_origin_summary = v_origin_summary,
      estimated_delivery_days = v_days,
      delivery_estimate = v_estimate,
      delivery_address_snapshot = concat_ws(', ', address, city, state),
      updated_at = now()
  where id = new.order_id;

  return new;
end;
$$;

drop trigger if exists refresh_shopmore_order_delivery_snapshot on public.order_items;
create trigger refresh_shopmore_order_delivery_snapshot
after insert on public.order_items
for each row execute function public.refresh_shopmore_order_delivery_snapshot();

revoke all on function public.snapshot_shopmore_order_item_delivery() from public, anon, authenticated;
revoke all on function public.refresh_shopmore_order_delivery_snapshot() from public, anon, authenticated;
