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
