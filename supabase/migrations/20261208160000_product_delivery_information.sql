-- Extend the existing ShopMore product-delivery schema and snapshot delivery on each order.
alter table public.store_settings alter column shipping_fee set default 2000;
update public.store_settings set shipping_fee = 2000 where shipping_fee = 1500;

alter table public.products
  add column if not exists shipping_origin text not null default 'unknown',
  add column if not exists estimated_delivery_days integer,
  add column if not exists delivery_fee numeric(12,2);
alter table public.products drop constraint if exists products_shipping_origin_check;
alter table public.products add constraint products_shipping_origin_check
  check (shipping_origin in ('nigeria','overseas','unknown'));
alter table public.products drop constraint if exists products_estimated_delivery_days_check;
alter table public.products add constraint products_estimated_delivery_days_check
  check (estimated_delivery_days is null or estimated_delivery_days between 1 and 365);
alter table public.products drop constraint if exists products_delivery_fee_check;
alter table public.products add constraint products_delivery_fee_check
  check (delivery_fee is null or delivery_fee between 0 and 1000000000);

alter table public.orders
  add column if not exists delivery_location text,
  add column if not exists delivery_method text not null default 'Standard delivery',
  add column if not exists estimated_delivery text not null default 'To be confirmed',
  add column if not exists delivery_breakdown jsonb not null default '[]'::jsonb;
alter table public.orders drop constraint if exists orders_delivery_breakdown_check;
alter table public.orders add constraint orders_delivery_breakdown_check
  check (jsonb_typeof(delivery_breakdown) = 'array');
alter table public.orders drop constraint if exists orders_delivery_location_length_check;
alter table public.orders add constraint orders_delivery_location_length_check
  check (delivery_location is null or char_length(delivery_location) <= 160);
alter table public.orders drop constraint if exists orders_estimated_delivery_length_check;
alter table public.orders add constraint orders_estimated_delivery_length_check
  check (char_length(estimated_delivery) <= 240);

alter table public.order_items
  add column if not exists shipping_origin text,
  add column if not exists estimated_delivery_days integer,
  add column if not exists delivery_fee_snapshot numeric(12,2);
alter table public.order_items drop constraint if exists order_items_shipping_origin_check;
alter table public.order_items add constraint order_items_shipping_origin_check
  check (shipping_origin is null or shipping_origin in ('nigeria','overseas','unknown'));
alter table public.order_items drop constraint if exists order_items_estimated_delivery_days_check;
alter table public.order_items add constraint order_items_estimated_delivery_days_check
  check (estimated_delivery_days is null or estimated_delivery_days between 1 and 365);
alter table public.order_items drop constraint if exists order_items_delivery_fee_snapshot_check;
alter table public.order_items add constraint order_items_delivery_fee_snapshot_check
  check (delivery_fee_snapshot is null or delivery_fee_snapshot between 0 and 1000000000);

-- The quote function remains the single backend source of truth. It charges
-- once per shipment origin, using the highest product fee in that origin group.
CREATE OR REPLACE FUNCTION public.calculate_shopmore_delivery_quote(p_items jsonb, p_city text, p_state text, p_subtotal numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_settings public.store_settings%rowtype;
  v_city_rate numeric(12,2);
  v_legacy_fee numeric(12,2);
  v_known_fee numeric(12,2) := 0;
  v_delivery_fee numeric(12,2) := 0;
  v_local_count integer := 0;
  v_overseas_count integer := 0;
  v_unknown_count integer := 0;
  v_local_days integer := 3;
  v_overseas_days integer := 10;
  v_known_breakdown jsonb := '[]'::jsonb;
  v_unknown_ids jsonb := '[]'::jsonb;
  v_unknown_titles jsonb := '[]'::jsonb;
  v_breakdown jsonb := '[]'::jsonb;
  v_state_key text;
  v_free_shipping boolean := false;
  v_method text;
  v_estimate text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) < 1 then
    raise exception 'Delivery quote requires at least one product';
  end if;
  select * into v_settings from public.store_settings where id = 1;
  if not found then raise exception 'ShopMore delivery settings are unavailable'; end if;

  v_state_key := lower(trim(coalesce(p_state, '')));
  if v_state_key in ('abuja', 'abuja (fct)', 'federal capital territory', 'federal capital territory (abuja)') then
    v_state_key := 'fct';
  end if;

  select nullif(area->>'fee', '')::numeric
    into v_city_rate
  from jsonb_array_elements(coalesce(v_settings.delivery_areas, '[]'::jsonb)) as delivery_areas(area)
  where lower(trim(coalesce(area->>'city', ''))) = lower(trim(coalesce(p_city, '')))
    and (
      case
        when lower(trim(coalesce(area->>'state', ''))) in ('abuja', 'abuja (fct)', 'federal capital territory', 'federal capital territory (abuja)') then 'fct'
        else lower(trim(coalesce(area->>'state', '')))
      end
    ) = v_state_key
  limit 1;

  v_legacy_fee := coalesce(v_city_rate, v_settings.shipping_fee, 2000);
  v_free_shipping := p_subtotal >= coalesce(v_settings.free_shipping_from, 75000);

  with requested as (
    select distinct nullif(trim(value->>'product_id'), '') as product_id
    from jsonb_array_elements(p_items)
  ), product_rows as (
    select p.id, p.title, p.shipping_origin,
      coalesce(p.estimated_delivery_days,
        case when p.shipping_origin = 'nigeria' then 3
             when p.shipping_origin = 'overseas' then 10 else null end) as days,
      case
        when p.delivery_fee is not null then p.delivery_fee
        when v_city_rate is not null then v_city_rate
        when p.shipping_origin = 'nigeria' then 2000
        else coalesce(v_settings.shipping_fee, 2000)
      end as fee
    from requested r
    join public.products p on p.id = r.product_id
  )
  select
    count(*) filter (where shipping_origin = 'nigeria'),
    count(*) filter (where shipping_origin = 'overseas'),
    count(*) filter (where shipping_origin not in ('nigeria', 'overseas')),
    coalesce(max(days) filter (where shipping_origin = 'nigeria'), 3),
    coalesce(max(days) filter (where shipping_origin = 'overseas'), 10),
    coalesce((
      select sum(grouped.fee)
      from (
        select shipping_origin, max(fee) as fee
        from product_rows
        where shipping_origin in ('nigeria', 'overseas')
        group by shipping_origin
      ) grouped
    ), 0),
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'shipping_origin', grouped.shipping_origin,
        'product_count', grouped.product_count,
        'product_ids', grouped.product_ids,
        'product_titles', grouped.product_titles,
        'estimated_delivery_days', grouped.days,
        'delivery_fee', case when v_free_shipping then 0 else grouped.fee end
      ) order by grouped.shipping_origin)
      from (
        select shipping_origin, count(*) as product_count,
          max(days) as days, max(fee) as fee,
          jsonb_agg(id order by title) as product_ids,
          jsonb_agg(title order by title) as product_titles
        from product_rows
        where shipping_origin in ('nigeria', 'overseas')
        group by shipping_origin
      ) grouped
    ), '[]'::jsonb),
    coalesce(jsonb_agg(id) filter (where shipping_origin not in ('nigeria', 'overseas')), '[]'::jsonb),
    coalesce(jsonb_agg(title) filter (where shipping_origin not in ('nigeria', 'overseas')), '[]'::jsonb)
  into v_local_count, v_overseas_count, v_unknown_count,
       v_local_days, v_overseas_days, v_known_fee,
       v_known_breakdown, v_unknown_ids, v_unknown_titles
  from product_rows;

  if v_unknown_count > 0 then
    v_breakdown := v_known_breakdown || jsonb_build_array(jsonb_build_object(
      'shipping_origin', 'unknown',
      'product_ids', v_unknown_ids,
      'product_titles', v_unknown_titles,
      'estimated_delivery_days', null,
      'delivery_fee', case when v_free_shipping then 0 else v_legacy_fee end
    ));
  else
    v_breakdown := v_known_breakdown;
  end if;

  v_delivery_fee := case
    when v_free_shipping then 0
    else v_known_fee + case when v_unknown_count > 0 then v_legacy_fee else 0 end
  end;

  v_method := case
    when v_local_count > 0 and v_overseas_count > 0 then 'Local and international shipments'
    when v_overseas_count > 0 then 'International shipment'
    when v_local_count > 0 then 'Local delivery'
    else 'Standard delivery (origin not confirmed)'
  end;

  v_estimate := concat_ws(' · ',
    case when v_local_count > 0 then
      'Local items: ' || case when v_local_days = 3 then 'within 72 hours'
                              when v_local_days = 1 then 'within 1 day'
                              else 'within ' || v_local_days || ' days' end
    end,
    case when v_overseas_count > 0 then
      'International items: approximately ' || case when v_overseas_days = 1 then '1 day' else v_overseas_days || ' days' end
    end,
    case when v_unknown_count > 0 then 'Other items: delivery time to be confirmed' end
  );

  return jsonb_build_object(
    'delivery_fee', v_delivery_fee,
    'delivery_method', v_method,
    'estimated_delivery', coalesce(nullif(v_estimate, ''), 'To be confirmed'),
    'delivery_breakdown', v_breakdown,
    'free_shipping', v_free_shipping
  );
end;
$function$


-- Preserve the existing atomic stock, supplier, coupon and promotion logic.
CREATE OR REPLACE FUNCTION public.create_shopmore_order(p_user_id uuid, p_order jsonb, p_items jsonb, p_coupon_code text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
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
  v_delivery_quote jsonb;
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
    where id = v_product_id and active = true
      and (
        seller_id is null
        or exists (
          select 1
          from public.supplier_product_listings listing
          join public.seller_accounts supplier on supplier.user_id = listing.supplier_id
          where listing.id::text = public.products.id
            and listing.supplier_id = public.products.seller_id
            and listing.status = 'approved'
            and listing.retail_price = public.products.price
            and supplier.verification_status = 'verified'
            and supplier.seller_status = 'active'
            and supplier.subscription_status = 'active'
            and supplier.current_period_end > now()
        )
      )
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

  -- Delivery is calculated inside this transaction from product metadata and destination rates.
  v_delivery_quote := public.calculate_shopmore_delivery_quote(
    p_items, p_order->>'city', p_order->>'state', v_subtotal
  );
  v_shipping := (v_delivery_quote->>'delivery_fee')::numeric;

  -- Insert item snapshots only after the parent order exists.

  insert into public.orders (
    user_id, status, payment_method, payment_status, payment_provider,
    payment_expires_at, first_name, last_name, phone, email, address,
    city, state, delivery_location, delivery_method, estimated_delivery, delivery_breakdown,
    subtotal, shipping, total, currency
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
    left(concat_ws(', ', trim(p_order->>'city'), trim(p_order->>'state')), 160),
    v_delivery_quote->>'delivery_method',
    v_delivery_quote->>'estimated_delivery',
    coalesce(v_delivery_quote->'delivery_breakdown', '[]'::jsonb),
    v_subtotal, v_shipping, v_subtotal + v_shipping, 'NGN'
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
      shipping_origin, estimated_delivery_days, delivery_fee_snapshot
    ) values (
      v_order.id, v_product.id, v_variant_id, coalesce(v_variant_label, ''),
      v_product.seller_id, v_product.title, v_price, v_quantity,
      left(coalesce(v_input->>'size', ''), 40),
      left(coalesce(v_input->>'color', ''), 40),
      v_product.shipping_origin,
      coalesce(v_product.estimated_delivery_days, case when v_product.shipping_origin = 'overseas' then 10 when v_product.shipping_origin = 'nigeria' then 3 else null end),
      v_product.delivery_fee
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
$function$

