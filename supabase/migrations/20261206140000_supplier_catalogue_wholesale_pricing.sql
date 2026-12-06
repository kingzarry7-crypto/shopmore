-- Supplier-owned catalogue submissions and wholesale price tiers.
-- Supplier products stay outside public products, storefront search and checkout.

create table if not exists public.supplier_product_listings (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  title text not null check (char_length(title) between 3 and 150),
  description text not null check (char_length(description) between 10 and 2000),
  category text not null check (char_length(category) between 2 and 80),
  brand text not null default '' check (char_length(brand) <= 80),
  sku text not null default '' check (char_length(sku) <= 100),
  image_url text not null default '' check (char_length(image_url) <= 1000),
  images jsonb not null default '[]'::jsonb check (jsonb_typeof(images) = 'array'),
  minimum_order_quantity integer not null default 1 check (minimum_order_quantity between 1 and 1000000),
  available_quantity integer not null default 0 check (available_quantity between 0 and 1000000),
  status text not null default 'draft'
    check (status in ('draft','pending','under_review','approved','rejected','needs_information','suspended')),
  review_note text not null default '' check (char_length(review_note) <= 500),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists supplier_product_listings_owner_idx
  on public.supplier_product_listings(supplier_id, updated_at desc);
create index if not exists supplier_product_listings_review_queue_idx
  on public.supplier_product_listings(status, submitted_at asc)
  where status in ('pending','under_review','needs_information');

create table if not exists public.supplier_wholesale_price_tiers (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.supplier_product_listings(id) on delete cascade,
  minimum_quantity integer not null check (minimum_quantity between 1 and 1000000),
  unit_price numeric(12,2) not null check (unit_price > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (listing_id, minimum_quantity)
);
create index if not exists supplier_wholesale_price_tiers_listing_idx
  on public.supplier_wholesale_price_tiers(listing_id, sort_order, minimum_quantity);

create table if not exists public.supplier_product_listing_events (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.supplier_product_listings(id) on delete cascade,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in (
    'draft_saved','submitted','review_started','approved','rejected','needs_information','suspended'
  )),
  previous_status text,
  new_status text not null,
  reason text not null default '' check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists supplier_product_listing_events_listing_idx
  on public.supplier_product_listing_events(listing_id, created_at desc);

drop trigger if exists supplier_product_listings_updated_at on public.supplier_product_listings;
create trigger supplier_product_listings_updated_at
  before update on public.supplier_product_listings
  for each row execute function public.set_updated_at();

alter table public.supplier_product_listings enable row level security;
alter table public.supplier_wholesale_price_tiers enable row level security;
alter table public.supplier_product_listing_events enable row level security;
revoke all on public.supplier_product_listings, public.supplier_wholesale_price_tiers,
  public.supplier_product_listing_events from public, anon, authenticated;
grant all on public.supplier_product_listings, public.supplier_wholesale_price_tiers,
  public.supplier_product_listing_events to service_role;

create or replace function public.save_supplier_product_listing(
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
  p_price_tiers jsonb,
  p_action text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_supplier public.seller_accounts%rowtype;
  v_listing public.supplier_product_listings%rowtype;
  v_listing_id uuid;
  v_old_status text;
  v_next_status text;
  v_tier jsonb;
  v_qty integer;
  v_price numeric(12,2);
  v_previous_qty integer := 0;
  v_previous_price numeric(12,2);
  v_index integer := 0;
  v_title text := trim(coalesce(p_title, ''));
  v_description text := trim(coalesce(p_description, ''));
  v_category text := trim(coalesce(p_category, ''));
  v_brand text := trim(coalesce(p_brand, ''));
  v_sku text := trim(coalesce(p_sku, ''));
  v_image_url text := trim(coalesce(p_image_url, ''));
  v_images jsonb := coalesce(p_images, '[]'::jsonb);
  v_tiers jsonb := coalesce(p_price_tiers, '[]'::jsonb);
begin
  if p_supplier_id is null then raise exception 'A signed-in supplier account is required'; end if;
  select * into v_supplier from public.seller_accounts where user_id = p_supplier_id for update;
  if not found then raise exception 'Submit a supplier application before creating catalogue drafts'; end if;

  if length(v_title) < 3 or length(v_title) > 150 then raise exception 'Product title must be 3 to 150 characters'; end if;
  if length(v_description) < 10 or length(v_description) > 2000 then raise exception 'Description must be 10 to 2,000 characters'; end if;
  if length(v_category) < 2 or length(v_category) > 80 then raise exception 'Choose a valid product category'; end if;
  if length(v_brand) > 80 or length(v_sku) > 100 then raise exception 'Brand or SKU is too long'; end if;
  if length(v_image_url) > 1000 then raise exception 'Main image URL is too long'; end if;
  if jsonb_typeof(v_images) <> 'array' or jsonb_array_length(v_images) > 8 then
    raise exception 'Provide no more than 8 product image URLs';
  end if;
  if p_minimum_order_quantity is null or p_minimum_order_quantity < 1 or p_minimum_order_quantity > 1000000 then
    raise exception 'Minimum order quantity must be between 1 and 1,000,000';
  end if;
  if p_available_quantity is null or p_available_quantity < 0 or p_available_quantity > 1000000 then
    raise exception 'Available quantity must be between 0 and 1,000,000';
  end if;
  if p_action not in ('save_draft','submit') then raise exception 'Choose Save draft or Submit for review'; end if;

  if jsonb_typeof(v_tiers) <> 'array' or jsonb_array_length(v_tiers) < 1 or jsonb_array_length(v_tiers) > 10 then
    raise exception 'Add between 1 and 10 wholesale price tiers';
  end if;
  for v_tier in select value from jsonb_array_elements(v_tiers) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_tier) is distinct from 'object' then raise exception 'Each wholesale tier must be an object'; end if;
    begin
      v_qty := (v_tier->>'minimum_quantity')::integer;
      v_price := (v_tier->>'unit_price')::numeric;
    exception when others then
      raise exception 'Each wholesale tier needs a valid minimum quantity and unit price';
    end;
    if v_qty < 1 or v_qty > 1000000 or v_price <= 0 or v_price > 1000000000 then
      raise exception 'Wholesale quantities and NGN unit prices must be positive valid amounts';
    end if;
    if v_index = 1 and v_qty <> p_minimum_order_quantity then
      raise exception 'The first wholesale tier must start at the minimum order quantity';
    end if;
    if v_qty <= v_previous_qty then raise exception 'Wholesale tier quantities must increase'; end if;
    if v_previous_price is not null and v_price > v_previous_price then
      raise exception 'A higher quantity tier cannot have a higher unit price';
    end if;
    v_previous_qty := v_qty;
    v_previous_price := v_price;
  end loop;

  if p_action = 'submit' then
    if v_supplier.verification_status <> 'verified'
       or v_supplier.seller_status <> 'active'
       or v_supplier.subscription_status <> 'active'
       or v_supplier.current_period_end is null
       or v_supplier.current_period_end <= now() then
      raise exception 'Supplier verification and an active subscription are required before submitting products for review';
    end if;
    if p_available_quantity < p_minimum_order_quantity then
      raise exception 'Available quantity must cover the minimum order quantity before review';
    end if;
  end if;

  if p_listing_id is null then
    insert into public.supplier_product_listings(
      supplier_id,title,description,category,brand,sku,image_url,images,
      minimum_order_quantity,available_quantity,status,submitted_at,review_note
    ) values (
      p_supplier_id,v_title,v_description,v_category,v_brand,v_sku,v_image_url,v_images,
      p_minimum_order_quantity,p_available_quantity,
      case when p_action='submit' then 'pending' else 'draft' end,
      case when p_action='submit' then now() else null end,''
    ) returning id into v_listing_id;
    v_old_status := null;
  else
    select * into v_listing
      from public.supplier_product_listings
     where id = p_listing_id and supplier_id = p_supplier_id
     for update;
    if not found then raise exception 'Supplier product listing not found'; end if;
    if v_listing.status not in ('draft','rejected','needs_information') then
      raise exception 'Only drafts, rejected listings or listings needing information can be edited';
    end if;
    v_old_status := v_listing.status;
    v_listing_id := v_listing.id;
    update public.supplier_product_listings set
      title=v_title, description=v_description, category=v_category, brand=v_brand, sku=v_sku,
      image_url=v_image_url, images=v_images, minimum_order_quantity=p_minimum_order_quantity,
      available_quantity=p_available_quantity,
      status=case when p_action='submit' then 'pending' else 'draft' end,
      submitted_at=case when p_action='submit' then now() else submitted_at end,
      reviewed_at=null, reviewed_by=null,
      review_note=case when p_action='submit' then '' else review_note end
    where id=v_listing_id;
  end if;

  delete from public.supplier_wholesale_price_tiers where listing_id=v_listing_id;
  v_index := 0;
  for v_tier in select value from jsonb_array_elements(v_tiers) loop
    v_index := v_index + 1;
    insert into public.supplier_wholesale_price_tiers(listing_id,minimum_quantity,unit_price,sort_order)
    values(v_listing_id,(v_tier->>'minimum_quantity')::integer,(v_tier->>'unit_price')::numeric,v_index);
  end loop;

  select status into v_next_status from public.supplier_product_listings where id=v_listing_id;
  insert into public.supplier_product_listing_events(
    listing_id,supplier_id,actor_user_id,event_type,previous_status,new_status,reason
  ) values (
    v_listing_id,p_supplier_id,p_supplier_id,
    case when p_action='submit' then 'submitted' else 'draft_saved' end,
    v_old_status,v_next_status,
    case when p_action='submit' then 'Supplier submitted product for manual review' else 'Supplier saved a private draft' end
  );

  return jsonb_build_object('listing_id',v_listing_id,'status',v_next_status,'submitted',p_action='submit');
end;
$$;

create or replace function public.admin_review_supplier_product_listing(
  p_listing_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_listing public.supplier_product_listings%rowtype;
  v_supplier public.seller_accounts%rowtype;
  v_new_status text;
  v_event_type text;
  v_reason text := left(trim(coalesce(p_reason,'')),500);
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles where id=p_admin_id and role='admin'
  ) then raise exception 'Admin access required'; end if;
  if p_decision not in ('start_review','approve','reject','needs_information','suspend') then
    raise exception 'Invalid supplier product decision';
  end if;
  if p_decision in ('reject','needs_information','suspend') and length(v_reason)<5 then
    raise exception 'A reason of at least 5 characters is required';
  end if;

  select * into v_listing from public.supplier_product_listings where id=p_listing_id for update;
  if not found then raise exception 'Supplier product listing not found'; end if;
  select * into v_supplier from public.seller_accounts where user_id=v_listing.supplier_id;
  if not found then raise exception 'Supplier account not found'; end if;

  if p_decision='start_review' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing is not awaiting review';
    end if;
    v_new_status := 'under_review';
    v_event_type := 'review_started';
  elsif p_decision='approve' then
    if v_listing.status<>'under_review' then
      raise exception 'Start review before approving this product listing';
    end if;
    if v_supplier.verification_status<>'verified'
       or v_supplier.seller_status<>'active'
       or v_supplier.subscription_status<>'active'
       or v_supplier.current_period_end is null
       or v_supplier.current_period_end<=now() then
      raise exception 'Supplier must remain verified with an active subscription before listing approval';
    end if;
    v_new_status := 'approved';
    v_event_type := 'approved';
  elsif p_decision='reject' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing cannot be rejected in its current state';
    end if;
    v_new_status := 'rejected';
    v_event_type := 'rejected';
  elsif p_decision='needs_information' then
    if v_listing.status not in ('pending','under_review') then
      raise exception 'This product listing cannot request information in its current state';
    end if;
    v_new_status := 'needs_information';
    v_event_type := 'needs_information';
  else
    if v_listing.status<>'approved' then raise exception 'Only approved listings can be suspended'; end if;
    v_new_status := 'suspended';
    v_event_type := 'suspended';
  end if;

  update public.supplier_product_listings
     set status=v_new_status,
         review_note=case when p_decision='approve' then '' else v_reason end,
         reviewed_at=now(),
         reviewed_by=p_admin_id,
         updated_at=now()
   where id=p_listing_id;

  insert into public.supplier_product_listing_events(
    listing_id,supplier_id,actor_user_id,event_type,previous_status,new_status,reason
  ) values (
    p_listing_id,v_listing.supplier_id,p_admin_id,v_event_type,v_listing.status,v_new_status,v_reason
  );

  return jsonb_build_object(
    'listing_id',p_listing_id,'status',v_new_status,'supplier_id',v_listing.supplier_id,
    'event_type',v_event_type
  );
end;
$$;

revoke all on function public.save_supplier_product_listing(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer,jsonb,text)
  from public,anon,authenticated;
revoke all on function public.admin_review_supplier_product_listing(uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.save_supplier_product_listing(uuid,uuid,text,text,text,text,text,text,jsonb,integer,integer,jsonb,text)
  to service_role;
grant execute on function public.admin_review_supplier_product_listing(uuid,uuid,text,text)
  to service_role;
