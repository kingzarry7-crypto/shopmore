-- Set the local standard delivery default to NGN 2,000. Existing explicitly
-- configured city rates remain authoritative.
alter table public.store_settings alter column shipping_fee set default 2000;
update public.store_settings set shipping_fee = 2000 where shipping_fee = 1500;

-- Per-product shipping origin and immutable delivery snapshots.
-- Existing products remain unclassified until an administrator sets their origin;
-- this avoids falsely labelling every legacy listing as local or international.
alter table public.products
  add column if not exists shipping_origin text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists product_delivery_fee numeric(12,2);

alter table public.products drop constraint if exists products_shipping_origin_check;
alter table public.products add constraint products_shipping_origin_check
  check (shipping_origin is null or shipping_origin in ('nigeria','overseas','unknown'));
alter table public.products drop constraint if exists products_estimated_delivery_days_check;
alter table public.products add constraint products_estimated_delivery_days_check
  check (estimated_delivery_days is null or estimated_delivery_days between 1 and 90);
alter table public.products drop constraint if exists products_product_delivery_fee_check;
alter table public.products add constraint products_product_delivery_fee_check
  check (product_delivery_fee is null or product_delivery_fee between 0 and 100000000);

alter table public.orders
  add column if not exists delivery_estimate text,
  add column if not exists delivery_origin_summary text,
  add column if not exists delivery_fee_breakdown jsonb not null default '[]'::jsonb;

-- Preserve legacy delivery values from the first delivery-information rollout.
-- The live catalog currently uses 'unknown' for unclassified products; retain it
-- so the migration never guesses a local or international origin.
do $
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'products' and column_name = 'delivery_fee'
  ) then
    execute 'update public.products set product_delivery_fee = delivery_fee where product_delivery_fee is null and delivery_fee is not null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'estimated_delivery'
  ) then
    execute 'update public.orders set delivery_estimate = estimated_delivery where delivery_estimate is null';
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'orders' and column_name = 'delivery_breakdown'
  ) then
    execute 'update public.orders set delivery_fee_breakdown = delivery_breakdown where delivery_fee_breakdown = ''[]''::jsonb and delivery_breakdown is not null';
  end if;
end;
$;

alter table public.orders drop constraint if exists orders_delivery_estimate_length_check;
alter table public.orders add constraint orders_delivery_estimate_length_check
  check (delivery_estimate is null or char_length(delivery_estimate) <= 240);
alter table public.orders drop constraint if exists orders_delivery_origin_summary_length_check;
alter table public.orders add constraint orders_delivery_origin_summary_length_check
  check (delivery_origin_summary is null or char_length(delivery_origin_summary) <= 120);

alter table public.order_items
  add column if not exists shipping_origin text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists product_delivery_fee_snapshot numeric(12,2);

alter table public.order_items drop constraint if exists order_items_shipping_origin_check;
alter table public.order_items add constraint order_items_shipping_origin_check
  check (shipping_origin is null or shipping_origin in ('nigeria','overseas','unknown'));
alter table public.order_items drop constraint if exists order_items_estimated_delivery_days_check;
alter table public.order_items add constraint order_items_estimated_delivery_days_check
  check (estimated_delivery_days is null or estimated_delivery_days between 1 and 90);
alter table public.order_items drop constraint if exists order_items_product_delivery_fee_snapshot_check;
alter table public.order_items add constraint order_items_product_delivery_fee_snapshot_check
  check (product_delivery_fee_snapshot is null or product_delivery_fee_snapshot between 0 and 100000000);

-- Keep the existing atomic order/stock/discount transaction and add delivery snapshots.
-- Create an order, its immutable line snapshots, discounts, and inventory reservation
-- in one PostgreSQL transaction. Any exception rolls back the complete checkout.
create or replace function public.create_shopmore_order(
  p_user_id uuid,
  p_order jsonb,
  p_items jsonb,
  p_coupon_code text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_order public.orders%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_input jsonb;
  v_product_id text;
  v_variant_id uuid;
  v_quantity integer;
  v_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_shipping numeric(12,2);
  v_delivery_fee numeric(12,2);
  v_free_shipping_from numeric(12,2);
  v_variant_label text;
  v_cart_items jsonb := '[]'::jsonb;
  v_response_items jsonb;
  v_coupon text := nullif(upper(trim(coalesce(p_coupon_code, ''))), '');
  v_promotion_result jsonb;
  v_promotion_failed boolean := false;
begin
  if p_user_id is null then
    raise exception 'Authenticated customer is required';
  end if;
  if p_order is null or jsonb_typeof(p_order) <> 'object'
     or p_items is null or jsonb_typeof(p_items) <> 'array'
     or jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 50 then
    raise exception 'Checkout details are invalid';
  end if;
  if v_coupon is not null and v_coupon !~ '^[A-Z0-9_-]{3,32}$' then
    raise exception 'Enter a valid coupon code';
  end if;

  if nullif(trim(p_order->>'first_name'), '') is null
     or nullif(trim(p_order->>'last_name'), '') is null
     or nullif(trim(p_order->>'phone'), '') is null
     or nullif(trim(p_order->>'email'), '') is null
     or nullif(trim(p_order->>'address'), '') is null
     or nullif(trim(p_order->>'city'), '') is null
     or nullif(trim(p_order->>'state'), '') is null then
    raise exception 'Delivery details are incomplete';
  end if;
  if coalesce(p_order->>'payment_provider', '') not in ('opay', 'palmpay', 'flutterwave') then
    raise exception 'Unsupported payment provider';
  end if;
  if (p_order->>'payment_provider') = 'flutterwave'
     and (p_order->>'payment_method') <> 'flutterwave' then
    raise exception 'Invalid card payment selection';
  end if;
  if (p_order->>'payment_provider') in ('opay', 'palmpay')
     and (p_order->>'payment_method') <> 'opay' then
    raise exception 'Invalid transfer payment selection';
  end if;
  if coalesce(p_order->>'currency', '') <> 'NGN' then
    raise exception 'Unsupported order currency';
  end if;

  if p_order->>'payment_expires_at' is null
     or (p_order->>'payment_expires_at')::timestamptz <= now()
     or (p_order->>'payment_expires_at')::timestamptz > now() + interval '30 minutes' then
    raise exception 'Payment expiry window is invalid';
  end if;

  v_delivery_fee := coalesce((p_order->>'delivery_fee')::numeric, -1);
  v_free_shipping_from := coalesce((p_order->>'free_shipping_from')::numeric, -1);
  if v_delivery_fee < 0 or v_free_shipping_from < 0
     or v_delivery_fee > 1000000000 or v_free_shipping_from > 1000000000 then
    raise exception 'Delivery fee configuration is invalid';
  end if;

  -- Acquire catalog locks in a stable order before reading prices or stock.
  perform p.id
  from public.products p
  join (
    select distinct value->>'product_id' as product_id
    from jsonb_array_elements(p_items)
  ) requested on requested.product_id = p.id
  order by p.id
  for update of p;

  -- Lock all requested variants in the same stable order as other checkouts.
  perform pv.id
  from public.product_variants pv
  where pv.id in (
    select nullif(value->>'variant_id', '')::uuid
    from jsonb_array_elements(p_items)
    where nullif(value->>'variant_id', '') is not null
  )
  order by pv.id
  for update of pv;

  for v_input in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := nullif(trim(v_input->>'product_id'), '');
    v_variant_id := nullif(v_input->>'variant_id', '')::uuid;
    v_quantity := (v_input->>'quantity')::integer;

    if v_product_id is null or v_quantity is null or v_quantity < 1 or v_quantity > 20 then
      raise exception 'Invalid cart item';
    end if;

    select * into v_product
    from public.products
    where id = v_product_id and active = true and seller_id is null
    for update;
    if not found then
      raise exception 'A product in your cart is no longer available';
    end if;

    if v_variant_id is not null then
      select * into v_variant
      from public.product_variants
      where id = v_variant_id
        and product_id = v_product.id
        and active = true
      for update;
      if not found then
        raise exception 'The selected product option is no longer available. Please refresh the product page.';
      end if;
      v_price := v_variant.price;
      select string_agg(key || ': ' || value, ' · ' order by key)
      into v_variant_label
      from jsonb_each_text(v_variant.attributes);
      if v_quantity > v_variant.stock then
        raise exception '% has only % of that option left', v_product.title, v_variant.stock;
      end if;
    else
      if exists (select 1 from public.product_variants where product_id = v_product.id) then
        raise exception 'Choose an available option for %', v_product.title;
      end if;
      v_price := v_product.price;
      v_variant_label := '';
      if v_quantity > v_product.stock then
        raise exception '% has only % left in stock', v_product.title, v_product.stock;
      end if;
    end if;

    v_subtotal := v_subtotal + (v_price * v_quantity);
    -- Prices, option ownership, seller status, and available stock are checked
    -- while catalog rows are locked. Item snapshots are inserted after the order.
  end loop;

  -- Insert item snapshots only after the parent order exists.
  v_shipping := case
    when v_subtotal >= v_free_shipping_from then 0
    else v_delivery_fee
  end;

  insert into public.orders (
    user_id, status, payment_method, payment_status, payment_provider,
    payment_expires_at, first_name, last_name, phone, email, address,
    city, state, subtotal, shipping, total, currency,
    delivery_estimate, delivery_origin_summary, delivery_fee_breakdown
  ) values (
    p_user_id, 'pending', p_order->>'payment_method', 'pending',
    p_order->>'payment_provider', (p_order->>'payment_expires_at')::timestamptz,
    left(trim(p_order->>'first_name'), 80),
    left(trim(p_order->>'last_name'), 80),
    left(trim(p_order->>'phone'), 40),
    left(trim(p_order->>'email'), 200),
    left(trim(p_order->>'address'), 500),
    left(trim(p_order->>'city'), 100),
    left(trim(p_order->>'state'), 100),
    v_subtotal, v_shipping, v_subtotal + v_shipping, 'NGN',
    left(coalesce(p_order->>'delivery_estimate', 'Delivery estimate confirmed by ShopMore'), 240),
    left(coalesce(p_order->>'delivery_origin_summary', 'To be confirmed'), 120),
    coalesce(p_order->'delivery_fee_breakdown', '[]'::jsonb)
  ) returning * into v_order;

  -- Insert immutable item snapshots from the now-locked catalog.
  for v_input in select value from jsonb_array_elements(p_items)
  loop
    v_product_id := nullif(trim(v_input->>'product_id'), '');
    v_variant_id := nullif(v_input->>'variant_id', '')::uuid;
    v_quantity := (v_input->>'quantity')::integer;
    select * into v_product from public.products where id = v_product_id;
    if v_variant_id is not null then
      select * into v_variant from public.product_variants where id = v_variant_id;
      v_price := v_variant.price;
      select string_agg(key || ': ' || value, ' · ' order by key)
      into v_variant_label from jsonb_each_text(v_variant.attributes);
    else
      v_price := v_product.price;
      v_variant_label := '';
    end if;
    insert into public.order_items (
      order_id, product_id, variant_id, variant_label, seller_id,
      title, price, quantity, size, color,
      shipping_origin, estimated_delivery_days, product_delivery_fee_snapshot
    ) values (
      v_order.id, v_product.id, v_variant_id, coalesce(v_variant_label, ''),
      v_product.seller_id, v_product.title, v_price, v_quantity,
      left(coalesce(v_input->>'size', ''), 40),
      left(coalesce(v_input->>'color', ''), 40),
      v_product.shipping_origin,
      coalesce(v_product.estimated_delivery_days, case when v_product.shipping_origin = 'overseas' then 10 when v_product.shipping_origin = 'nigeria' then 3 else null end),
      v_product.product_delivery_fee
    );
    v_cart_items := v_cart_items || jsonb_build_array(jsonb_build_object(
      'product_id', v_product.id,
      'category', v_product.category,
      'line_total', v_price * v_quantity
    ));
  end loop;

  perform public.reserve_order_stock(v_order.id);

  if v_coupon is not null then
    perform public.apply_discount_code(v_order.id, p_user_id, v_coupon, v_subtotal, 'NGN');
  else
    -- Promotions are optional. Roll back only the promotion sub-operation if
    -- a campaign lookup fails; the order and stock reservation still succeed.
    begin
      v_promotion_result := public.apply_automatic_promotion(
        v_order.id, p_user_id, v_subtotal, v_cart_items
      );
    exception when others then
      raise warning 'Automatic promotion skipped during order %: %', v_order.id, sqlerrm;
      v_promotion_result := null;
      v_promotion_failed := true;
    end;
  end if;

  select * into v_order from public.orders where id = v_order.id;
  select coalesce(jsonb_agg(to_jsonb(oi) order by oi.id), '[]'::jsonb)
  into v_response_items
  from public.order_items oi
  where oi.order_id = v_order.id;

  return jsonb_build_object(
    'order', to_jsonb(v_order),
    'items', v_response_items,
    'stock_reserved', v_order.stock_reserved,
    'promotion', v_promotion_result,
    'promotion_failed', v_promotion_failed
  );
end;
$$;

revoke all on function public.create_shopmore_order(uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.create_shopmore_order(uuid, jsonb, jsonb, text) to service_role;

