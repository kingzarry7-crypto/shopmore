-- Approved supplier listings become first-class retail products.
-- Wholesale tiers remain separate and seller ownership is preserved end-to-end.

alter table public.supplier_product_listings
  add column if not exists retail_price numeric(12,2)
  check (retail_price is null or retail_price > 0);

create or replace function public.sync_supplier_listing_to_storefront(p_listing_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_listing public.supplier_product_listings%rowtype;
  v_supplier public.seller_accounts%rowtype;
begin
  select * into v_listing from public.supplier_product_listings where id=p_listing_id;
  if not found then return; end if;
  select * into v_supplier from public.seller_accounts where user_id=v_listing.supplier_id;

  if v_listing.status='approved'
     and v_listing.retail_price is not null and v_listing.retail_price>0
     and v_listing.available_quantity>0
     and v_supplier.verification_status='verified'
     and v_supplier.seller_status='active'
     and v_supplier.subscription_status='active'
     and v_supplier.current_period_end>now() then
    insert into public.products(
      id,slug,title,category,brand,price,old_price,rating,reviews,badge,
      description,options,colors,image_url,active,stock,images,
      low_stock_threshold,seller_id,manual_sales_count
    ) values (
      v_listing.id::text,
      'supplier-'||replace(v_listing.id::text,'-',''),
      v_listing.title,v_listing.category,v_listing.brand,v_listing.retail_price,
      0,0,0,'',v_listing.description,'[]'::jsonb,'[]'::jsonb,
      v_listing.image_url,true,v_listing.available_quantity,v_listing.images,
      5,v_listing.supplier_id,0
    )
    on conflict (id) do update set
      title=excluded.title,category=excluded.category,brand=excluded.brand,
      price=excluded.price,description=excluded.description,
      image_url=excluded.image_url,images=excluded.images,
      stock=excluded.stock,active=true,seller_id=excluded.seller_id,
      updated_at=now();
  else
    update public.products set active=false,updated_at=now()
    where id=v_listing.id::text and seller_id=v_listing.supplier_id;
  end if;
end;
$$;

create or replace function public.trigger_sync_supplier_listing_to_storefront()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.sync_supplier_listing_to_storefront(new.id);
  return new;
end;
$$;

drop trigger if exists supplier_listing_storefront_sync on public.supplier_product_listings;
create trigger supplier_listing_storefront_sync
after insert or update of status,retail_price,title,description,category,brand,image_url,images,available_quantity
on public.supplier_product_listings
for each row execute function public.trigger_sync_supplier_listing_to_storefront();

revoke all on function public.sync_supplier_listing_to_storefront(uuid) from public,anon,authenticated;
revoke all on function public.trigger_sync_supplier_listing_to_storefront() from public,anon,authenticated;
grant execute on function public.sync_supplier_listing_to_storefront(uuid) to service_role;


create or replace function public.trigger_sync_supplier_products_for_account()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_listing_id uuid;
begin
  if old.verification_status is distinct from new.verification_status
     or old.seller_status is distinct from new.seller_status
     or old.subscription_status is distinct from new.subscription_status
     or old.current_period_end is distinct from new.current_period_end then
    for v_listing_id in
      select id from public.supplier_product_listings where supplier_id=new.user_id
    loop
      perform public.sync_supplier_listing_to_storefront(v_listing_id);
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists seller_account_supplier_product_visibility on public.seller_accounts;
create trigger seller_account_supplier_product_visibility
after update of verification_status,seller_status,subscription_status,current_period_end
on public.seller_accounts
for each row execute function public.trigger_sync_supplier_products_for_account();
revoke all on function public.trigger_sync_supplier_products_for_account() from public,anon,authenticated;

create or replace function public.sync_supplier_listing_stock_from_storefront()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.seller_id is not null and old.stock is distinct from new.stock then
    update public.supplier_product_listings
       set available_quantity=new.stock,updated_at=now()
     where id::text=new.id and supplier_id=new.seller_id
       and available_quantity is distinct from new.stock;
  end if;
  return new;
end;
$$;

drop trigger if exists storefront_stock_sync_supplier_listing on public.products;
create trigger storefront_stock_sync_supplier_listing
after update of stock on public.products
for each row
when (old.stock is distinct from new.stock)
execute function public.sync_supplier_listing_stock_from_storefront();
revoke all on function public.sync_supplier_listing_stock_from_storefront() from public,anon,authenticated;

create or replace function public.save_supplier_product_listing_with_retail_price(
  p_supplier_id uuid,
  p_listing_id uuid,
  p_title text,
  p_description text,
  p_category text,
  p_brand text,
  p_sku text,
  p_image_url text,
  p_images jsonb,
  p_minimum_order_quantity integer,
  p_available_quantity integer,
  p_retail_price numeric,
  p_price_tiers jsonb,
  p_action text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
  v_listing public.supplier_product_listings%rowtype;
  v_supplier public.seller_accounts%rowtype;
begin
  if p_action='submit' and (p_retail_price is null or p_retail_price<=0) then
    raise exception 'Enter a valid retail selling price before publishing to the ShopMore homepage';
  end if;
  if p_retail_price is not null and (p_retail_price<=0 or p_retail_price>1000000000) then
    raise exception 'Retail selling price must be a valid NGN amount';
  end if;

  if p_listing_id is not null then
    select * into v_listing from public.supplier_product_listings
      where id=p_listing_id and supplier_id=p_supplier_id for update;
    if found and v_listing.status='approved' then
      if p_retail_price is null then raise exception 'A published retail product must keep a retail selling price'; end if;
      select * into v_supplier from public.seller_accounts where user_id=p_supplier_id;
      if v_supplier.verification_status<>'verified'
         or v_supplier.seller_status<>'active'
         or v_supplier.subscription_status<>'active'
         or v_supplier.current_period_end is null
         or v_supplier.current_period_end<=now() then
        raise exception 'An active verified supplier subscription is required to update a published retail price';
      end if;
      update public.supplier_product_listings set retail_price=p_retail_price,updated_at=now()
       where id=p_listing_id and supplier_id=p_supplier_id;
      perform public.sync_supplier_listing_to_storefront(p_listing_id);
      return jsonb_build_object('listing_id',p_listing_id,'status','approved','retail_price',p_retail_price,'retail_price_updated',true);
    end if;
  end if;

  v_result := public.save_supplier_product_listing(
    p_supplier_id,p_listing_id,p_title,p_description,p_category,p_brand,p_sku,
    p_image_url,p_images,p_minimum_order_quantity,p_available_quantity,
    p_price_tiers,p_action
  );
  update public.supplier_product_listings set retail_price=p_retail_price
   where id=(v_result->>'listing_id')::uuid and supplier_id=p_supplier_id;
  return v_result || jsonb_build_object('retail_price',p_retail_price);
end;
$$;

revoke all on function public.save_supplier_product_listing_with_retail_price(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer,numeric,jsonb,text)
  from public,anon,authenticated;
grant execute on function public.save_supplier_product_listing_with_retail_price(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer,numeric,jsonb,text)
  to service_role;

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

  -- Insert item snapshots only after the parent order exists.
  v_shipping := case
    when v_subtotal >= v_free_shipping_from then 0
    else v_delivery_fee
  end;

  insert into public.orders (
    user_id, status, payment_method, payment_status, payment_provider,
    payment_expires_at, first_name, last_name, phone, email, address,
    city, state, subtotal, shipping, total, currency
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
      title, price, quantity, size, color
    ) values (
      v_order.id, v_product.id, v_variant_id, coalesce(v_variant_label, ''),
      v_product.seller_id, v_product.title, v_price, v_quantity,
      left(coalesce(v_input->>'size', ''), 40),
      left(coalesce(v_input->>'color', ''), 40)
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

