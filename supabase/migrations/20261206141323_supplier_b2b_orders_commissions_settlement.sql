-- Isolated B2B supplier order, commission and settlement-readiness workflow.
-- It does not reuse the retail order model or publish supplier listings into customer shopping.

create table if not exists public.supplier_b2b_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_user_id uuid not null references public.profiles(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  status text not null default 'requested'
    check (status in ('requested','accepted','rejected','cancelled','paid','processing','shipped','delivered','disputed')),
  payment_status text not null default 'not_started'
    check (payment_status in ('not_started','pending','paid','failed','refunded')),
  currency text not null default 'NGN' check (currency = 'NGN'),
  subtotal numeric(12,2) not null check (subtotal > 0),
  payment_reference text,
  payment_provider text check (payment_provider is null or payment_provider in ('flutterwave','opay','palmpay','manual_transfer')),
  paid_at timestamptz,
  accepted_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz,
  dispute_deadline timestamptz,
  disputed_at timestamptz,
  dispute_reason text not null default '',
  rejected_reason text not null default '',
  carrier text not null default '',
  tracking_reference text not null default '',
  buyer_note text not null default '',
  supplier_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (dispute_deadline is null or delivered_at is not null),
  check (char_length(dispute_reason) <= 1000),
  check (char_length(rejected_reason) <= 500),
  check (char_length(carrier) <= 100),
  check (char_length(tracking_reference) <= 120),
  check (char_length(buyer_note) <= 1000),
  check (char_length(supplier_note) <= 1000)
);

create index if not exists supplier_b2b_orders_buyer_idx
  on public.supplier_b2b_orders(buyer_user_id, created_at desc);
create index if not exists supplier_b2b_orders_supplier_idx
  on public.supplier_b2b_orders(supplier_id, created_at desc);
create index if not exists supplier_b2b_orders_dispute_due_idx
  on public.supplier_b2b_orders(dispute_deadline)
  where status='delivered' and dispute_deadline is not null;

create table if not exists public.supplier_b2b_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  listing_id uuid not null references public.supplier_product_listings(id) on delete restrict,
  title_snapshot text not null,
  sku_snapshot text not null default '',
  quantity integer not null check (quantity between 1 and 1000000),
  unit_price numeric(12,2) not null check (unit_price > 0),
  line_total numeric(12,2) not null check (line_total > 0),
  created_at timestamptz not null default now()
);
create index if not exists supplier_b2b_order_items_order_idx
  on public.supplier_b2b_order_items(order_id, created_at);

create table if not exists public.supplier_b2b_order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.supplier_b2b_orders(id) on delete restrict,
  provider text not null check (provider in ('flutterwave','opay','palmpay','manual_transfer')),
  provider_reference text not null unique,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'NGN' check (currency='NGN'),
  verified_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.supplier_b2b_commission_ledger (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  order_item_id uuid not null unique references public.supplier_b2b_order_items(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  plan_id text references public.supplier_subscription_plans(id) on delete set null,
  gross_amount numeric(12,2) not null check (gross_amount >= 0),
  commission_rate numeric(5,4) not null check (commission_rate between 0 and 0.25),
  commission_amount numeric(12,2) not null check (commission_amount >= 0),
  supplier_net numeric(12,2) not null check (supplier_net >= 0),
  settlement_status text not null default 'awaiting_delivery'
    check (settlement_status in ('awaiting_delivery','dispute_window','eligible_for_review','held_dispute','reversed')),
  delivered_at timestamptz,
  eligible_at timestamptz,
  dispute_id uuid,
  settlement_reference text,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (commission_amount + supplier_net = gross_amount),
  check (eligible_at is null or delivered_at is not null)
);
create index if not exists supplier_b2b_commission_ledger_supplier_idx
  on public.supplier_b2b_commission_ledger(supplier_id, created_at desc);
create index if not exists supplier_b2b_commission_ledger_due_idx
  on public.supplier_b2b_commission_ledger(eligible_at)
  where settlement_status='dispute_window';

create table if not exists public.supplier_b2b_settlement_events (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null references public.supplier_b2b_commission_ledger(id) on delete restrict,
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('commission_created','dispute_window_started','dispute_opened','eligible_for_review')),
  from_status text,
  to_status text not null,
  note text not null default '' check (char_length(note)<=500),
  created_at timestamptz not null default now()
);
create index if not exists supplier_b2b_settlement_events_ledger_idx
  on public.supplier_b2b_settlement_events(ledger_id,created_at desc);


create table if not exists public.supplier_b2b_order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.supplier_b2b_orders(id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in (
    'requested','accepted','rejected','cancelled','payment_verified','processing',
    'shipped','delivery_confirmed','dispute_opened'
  )),
  from_status text,
  to_status text not null,
  note text not null default '' check (char_length(note) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists supplier_b2b_order_events_order_idx
  on public.supplier_b2b_order_events(order_id, created_at desc);

alter table public.supplier_b2b_orders enable row level security;
alter table public.supplier_b2b_order_items enable row level security;
alter table public.supplier_b2b_order_payments enable row level security;
alter table public.supplier_b2b_commission_ledger enable row level security;
alter table public.supplier_b2b_order_events enable row level security;
alter table public.supplier_b2b_settlement_events enable row level security;
revoke all on public.supplier_b2b_orders, public.supplier_b2b_order_items,
  public.supplier_b2b_order_payments, public.supplier_b2b_commission_ledger,
  public.supplier_b2b_order_events, public.supplier_b2b_settlement_events from public, anon, authenticated;
grant all on public.supplier_b2b_orders, public.supplier_b2b_order_items,
  public.supplier_b2b_order_payments, public.supplier_b2b_commission_ledger,
  public.supplier_b2b_order_events, public.supplier_b2b_settlement_events to service_role;

drop trigger if exists supplier_b2b_orders_updated_at on public.supplier_b2b_orders;
create trigger supplier_b2b_orders_updated_at before update on public.supplier_b2b_orders
for each row execute function public.set_updated_at();

create or replace function public.create_supplier_b2b_order_request(
  p_buyer_id uuid,
  p_supplier_id uuid,
  p_items jsonb,
  p_buyer_note text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_supplier public.seller_accounts%rowtype;
  v_listing public.supplier_product_listings%rowtype;
  v_item jsonb;
  v_listing_id uuid;
  v_qty integer;
  v_unit_price numeric(12,2);
  v_subtotal numeric(12,2) := 0;
  v_order public.supplier_b2b_orders%rowtype;
  v_note text := trim(coalesce(p_buyer_note,''));
begin
  if p_buyer_id is null or not exists(select 1 from public.profiles where id=p_buyer_id) then
    raise exception 'A signed-in buyer account is required';
  end if;
  if p_supplier_id is null or p_supplier_id=p_buyer_id then
    raise exception 'Choose a different active supplier';
  end if;
  if p_items is null then raise exception 'Choose at least one supplier product'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Supplier order items must be an array'; end if;
  if jsonb_array_length(p_items)<1 or jsonb_array_length(p_items)>30 then
    raise exception 'Choose between 1 and 30 supplier products';
  end if;
  if length(v_note)>1000 then raise exception 'Buyer note must be 1,000 characters or fewer'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_items) x
    group by x->>'listing_id' having count(*)>1
  ) then raise exception 'Each supplier product can appear only once in an order request'; end if;

  select * into v_supplier from public.seller_accounts
   where user_id=p_supplier_id for update;
  if not found or v_supplier.verification_status<>'verified'
     or v_supplier.seller_status<>'active'
     or v_supplier.subscription_status<>'active'
     or v_supplier.current_period_end is null
     or v_supplier.current_period_end<=now() then
    raise exception 'This supplier is not currently eligible to receive B2B orders';
  end if;

  perform listing.id
    from public.supplier_product_listings listing
    join (
      select (x->>'listing_id')::uuid as listing_id
      from jsonb_array_elements(p_items) x
    ) requested on requested.listing_id=listing.id
   where listing.supplier_id=p_supplier_id
   order by listing.id
   for update of listing;

  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_listing_id := (v_item->>'listing_id')::uuid;
      v_qty := (v_item->>'quantity')::integer;
    exception when others then
      raise exception 'Each order item needs a valid listing ID and whole-number quantity';
    end;
    if v_qty is null or v_qty<1 or v_qty>1000000 then
      raise exception 'Order quantities must be between 1 and 1,000,000';
    end if;
    select * into v_listing from public.supplier_product_listings
     where id=v_listing_id and supplier_id=p_supplier_id and status='approved'
     for update;
    if not found then raise exception 'A selected supplier product is no longer approved or available'; end if;
    if v_qty<v_listing.minimum_order_quantity then
      raise exception 'Order quantity is below the minimum for %', v_listing.title;
    end if;
    if v_qty>v_listing.available_quantity then
      raise exception '% currently has only % available',v_listing.title,v_listing.available_quantity;
    end if;
    select tier.unit_price into v_unit_price
      from public.supplier_wholesale_price_tiers tier
     where tier.listing_id=v_listing_id and tier.minimum_quantity<=v_qty
     order by tier.minimum_quantity desc limit 1;
    if v_unit_price is null then raise exception 'No wholesale price is configured for %',v_listing.title; end if;
    v_subtotal := v_subtotal + (v_unit_price*v_qty);
  end loop;
  if v_subtotal<=0 or v_subtotal>100000000000 then raise exception 'Order subtotal is outside allowed limits'; end if;

  insert into public.supplier_b2b_orders(buyer_user_id,supplier_id,status,payment_status,currency,subtotal,buyer_note)
  values(p_buyer_id,p_supplier_id,'requested','not_started','NGN',round(v_subtotal,2),v_note)
  returning * into v_order;

  for v_item in select value from jsonb_array_elements(p_items) loop
    v_listing_id := (v_item->>'listing_id')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    select * into v_listing from public.supplier_product_listings where id=v_listing_id;
    select tier.unit_price into v_unit_price
      from public.supplier_wholesale_price_tiers tier
     where tier.listing_id=v_listing_id and tier.minimum_quantity<=v_qty
     order by tier.minimum_quantity desc limit 1;
    insert into public.supplier_b2b_order_items(order_id,listing_id,title_snapshot,sku_snapshot,quantity,unit_price,line_total)
    values(v_order.id,v_listing_id,v_listing.title,v_listing.sku,v_qty,v_unit_price,round(v_qty*v_unit_price,2));
  end loop;
  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(v_order.id,p_buyer_id,'requested',null,'requested',v_note);

  return jsonb_build_object('order_id',v_order.id,'status',v_order.status,'subtotal',v_order.subtotal,
    'currency','NGN','payment_enabled',false,'stock_reserved',false);
end;
$$;

create or replace function public.update_supplier_b2b_order(
  p_supplier_id uuid,
  p_order_id uuid,
  p_action text,
  p_reason text default '',
  p_carrier text default '',
  p_tracking_reference text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.supplier_b2b_orders%rowtype;
  v_next text;
  v_note text := trim(coalesce(p_reason,''));
  v_carrier text := trim(coalesce(p_carrier,''));
  v_tracking text := trim(coalesce(p_tracking_reference,''));
begin
  select * into v_order from public.supplier_b2b_orders
   where id=p_order_id and supplier_id=p_supplier_id for update;
  if not found then raise exception 'Supplier order not found'; end if;
  if p_action='accept' then
    if v_order.status<>'requested' then raise exception 'Only requested orders can be accepted'; end if;
    v_next := 'accepted';
  elsif p_action='reject' then
    if v_order.status<>'requested' then raise exception 'Only requested orders can be rejected'; end if;
    if length(v_note)<5 or length(v_note)>500 then raise exception 'Enter a rejection reason between 5 and 500 characters'; end if;
    v_next := 'rejected';
  elsif p_action='processing' then
    if v_order.status<>'paid' or v_order.payment_status<>'paid' then
      raise exception 'Payment must be verified before order processing';
    end if;
    v_next := 'processing';
  elsif p_action='shipped' then
    if v_order.status not in ('paid','processing') or v_order.payment_status<>'paid' then
      raise exception 'A verified paid order is required before dispatch';
    end if;
    if length(v_carrier)<2 or length(v_carrier)>100 or length(v_tracking)<3 or length(v_tracking)>120 then
      raise exception 'Enter a courier and tracking reference before dispatch';
    end if;
    v_next := 'shipped';
  else
    raise exception 'Choose a valid supplier order action';
  end if;

  update public.supplier_b2b_orders set
    status=v_next,
    accepted_at=case when v_next='accepted' then now() else accepted_at end,
    rejected_reason=case when v_next='rejected' then v_note else rejected_reason end,
    supplier_note=case when v_note<>'' then v_note else supplier_note end,
    carrier=case when v_next='shipped' then v_carrier else carrier end,
    tracking_reference=case when v_next='shipped' then v_tracking else tracking_reference end,
    shipped_at=case when v_next='shipped' then now() else shipped_at end,
    updated_at=now()
  where id=p_order_id;

  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(p_order_id,p_supplier_id,case when p_action='reject' then 'rejected' else p_action end,v_order.status,v_next,v_note);
  return jsonb_build_object('order_id',p_order_id,'status',v_next,'payment_status',v_order.payment_status);
end;
$$;

-- Called only by a trusted server-side payment verifier/webhook after the provider
-- has independently confirmed payment. No endpoint in this phase invokes it.
create or replace function public.confirm_supplier_b2b_order_payment(
  p_order_id uuid,
  p_provider text,
  p_provider_reference text,
  p_paid_amount numeric,
  p_paid_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.supplier_b2b_orders%rowtype;
  v_supplier public.seller_accounts%rowtype;
  v_rate numeric(5,4);
  v_plan_id text;
  v_item record;
  v_payment_id uuid;
begin
  if p_provider not in ('flutterwave','opay','palmpay','manual_transfer') then raise exception 'Unsupported verified payment provider'; end if;
  if length(trim(coalesce(p_provider_reference,'')))<4 or length(p_provider_reference)>160 then raise exception 'A verified provider reference is required'; end if;
  if p_paid_at is null or p_paid_at>now()+interval '5 minutes' then raise exception 'Verified payment timestamp is invalid'; end if;

  select * into v_order from public.supplier_b2b_orders where id=p_order_id for update;
  if not found then raise exception 'Supplier order not found'; end if;
  if v_order.payment_status='paid' then
    if exists(select 1 from public.supplier_b2b_order_payments where order_id=p_order_id and provider_reference=p_provider_reference) then
      return jsonb_build_object('applied',false,'reason','duplicate');
    end if;
    raise exception 'This supplier order is already paid';
  end if;
  if v_order.status<>'accepted' or v_order.payment_status not in ('not_started','pending') then
    raise exception 'Supplier order must be accepted before payment can be confirmed';
  end if;
  if p_paid_amount is null or round(p_paid_amount,2)<>v_order.subtotal then raise exception 'Verified payment amount does not match the supplier order'; end if;

  select * into v_supplier from public.seller_accounts where user_id=v_order.supplier_id for update;
  if not found or v_supplier.verification_status<>'verified' or v_supplier.seller_status<>'active'
     or v_supplier.subscription_status<>'active' or v_supplier.current_period_end is null
     or v_supplier.current_period_end<=now() then
    raise exception 'Supplier is no longer eligible for B2B settlement';
  end if;
  v_plan_id := v_supplier.selected_plan_id;
  select commission_rate into v_rate from public.supplier_subscription_plans
   where id=v_plan_id and active=true;
  if v_rate is null then raise exception 'A configured commission rate is required for this supplier plan'; end if;
  if exists(select 1 from public.supplier_b2b_order_payments where provider_reference=p_provider_reference) then
    raise exception 'This provider payment reference has already been used';
  end if;

  perform listing.id
    from public.supplier_product_listings listing
    join public.supplier_b2b_order_items oi on oi.listing_id=listing.id
   where oi.order_id=p_order_id
   order by listing.id for update of listing;

  for v_item in
    select oi.listing_id, sum(oi.quantity)::integer as quantity
      from public.supplier_b2b_order_items oi
     where oi.order_id=p_order_id group by oi.listing_id order by oi.listing_id
  loop
    update public.supplier_product_listings
       set available_quantity=available_quantity-v_item.quantity, updated_at=now()
     where id=v_item.listing_id and supplier_id=v_order.supplier_id
       and status='approved' and available_quantity>=v_item.quantity;
    if not found then raise exception 'Supplier stock changed before payment confirmation'; end if;
  end loop;

  insert into public.supplier_b2b_order_payments(order_id,provider,provider_reference,amount,currency,verified_at)
  values(p_order_id,p_provider,trim(p_provider_reference),v_order.subtotal,'NGN',p_paid_at)
  returning id into v_payment_id;

  update public.supplier_b2b_orders set
    status='paid',payment_status='paid',payment_reference=trim(p_provider_reference),
    payment_provider=p_provider,paid_at=p_paid_at,updated_at=now()
  where id=p_order_id;

  with new_ledger as (
    insert into public.supplier_b2b_commission_ledger(
      order_id,order_item_id,supplier_id,plan_id,gross_amount,commission_rate,commission_amount,supplier_net,settlement_status
    )
    select oi.order_id,oi.id,v_order.supplier_id,v_plan_id,oi.line_total,v_rate,
      round(oi.line_total*v_rate,2),round(oi.line_total-round(oi.line_total*v_rate,2),2),'awaiting_delivery'
    from public.supplier_b2b_order_items oi where oi.order_id=p_order_id
    on conflict(order_item_id) do nothing
    returning id,order_id,supplier_id,settlement_status
  )
  insert into public.supplier_b2b_settlement_events(ledger_id,order_id,supplier_id,event_type,from_status,to_status,note)
  select id,order_id,supplier_id,'commission_created',null,settlement_status,
    'Commission recorded after independent payment verification'
  from new_ledger;

  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(p_order_id,null,'payment_verified','accepted','paid','Payment independently verified by trusted provider integration');
  return jsonb_build_object('applied',true,'payment_id',v_payment_id,'commission_rate',v_rate,'settlement_status','awaiting_delivery');
end;
$$;

create or replace function public.confirm_supplier_b2b_delivery(
  p_buyer_id uuid,
  p_order_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.supplier_b2b_orders%rowtype;
  v_deadline timestamptz;
begin
  select * into v_order from public.supplier_b2b_orders
   where id=p_order_id and buyer_user_id=p_buyer_id for update;
  if not found then raise exception 'Supplier order not found'; end if;
  if v_order.status<>'shipped' or v_order.payment_status<>'paid' then
    raise exception 'Only a verified paid shipment can be confirmed as delivered';
  end if;
  v_deadline := now()+interval '7 days';
  update public.supplier_b2b_orders set status='delivered',delivered_at=now(),dispute_deadline=v_deadline,updated_at=now()
   where id=p_order_id;
  with changed_entries as (
    update public.supplier_b2b_commission_ledger set
      settlement_status='dispute_window',delivered_at=now(),eligible_at=v_deadline,updated_at=now()
     where order_id=p_order_id and settlement_status='awaiting_delivery'
     returning id,order_id,supplier_id
  )
  insert into public.supplier_b2b_settlement_events(ledger_id,order_id,supplier_id,actor_user_id,event_type,from_status,to_status,note)
  select id,order_id,supplier_id,p_buyer_id,'dispute_window_started','awaiting_delivery','dispute_window',
    'Buyer confirmed receipt; seven-day dispute period started'
  from changed_entries;
  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(p_order_id,p_buyer_id,'delivery_confirmed','shipped','delivered','Buyer confirmed receipt; 7-day dispute window started');
  return jsonb_build_object('order_id',p_order_id,'status','delivered','dispute_deadline',v_deadline,'settlement_status','dispute_window');
end;
$$;

create or replace function public.open_supplier_b2b_dispute(
  p_buyer_id uuid,
  p_order_id uuid,
  p_reason text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.supplier_b2b_orders%rowtype;
  v_note text := trim(coalesce(p_reason,''));
begin
  if length(v_note)<10 or length(v_note)>1000 then raise exception 'Describe the dispute in 10 to 1,000 characters'; end if;
  select * into v_order from public.supplier_b2b_orders
   where id=p_order_id and buyer_user_id=p_buyer_id for update;
  if not found then raise exception 'Supplier order not found'; end if;
  if v_order.status<>'delivered' or v_order.dispute_deadline is null or now()>v_order.dispute_deadline then
    raise exception 'The order is outside the dispute window';
  end if;
  update public.supplier_b2b_orders set status='disputed',disputed_at=now(),dispute_reason=v_note,updated_at=now()
   where id=p_order_id;
  with held_entries as (
    update public.supplier_b2b_commission_ledger set settlement_status='held_dispute',updated_at=now()
     where order_id=p_order_id and settlement_status='dispute_window'
     returning id,order_id,supplier_id
  )
  insert into public.supplier_b2b_settlement_events(ledger_id,order_id,supplier_id,actor_user_id,event_type,from_status,to_status,note)
  select id,order_id,supplier_id,p_buyer_id,'dispute_opened','dispute_window','held_dispute',v_note
  from held_entries;
  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(p_order_id,p_buyer_id,'dispute_opened','delivered','disputed',v_note);
  return jsonb_build_object('order_id',p_order_id,'status','disputed','settlement_status','held_dispute');
end;
$$;

create or replace function public.cancel_supplier_b2b_order_request(
  p_buyer_id uuid,
  p_order_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_order public.supplier_b2b_orders%rowtype;
begin
  select * into v_order from public.supplier_b2b_orders
   where id=p_order_id and buyer_user_id=p_buyer_id for update;
  if not found then raise exception 'Supplier order not found'; end if;
  if v_order.status not in ('requested','accepted') or v_order.payment_status='paid' then
    raise exception 'Only an unpaid request or accepted order can be cancelled';
  end if;
  update public.supplier_b2b_orders set status='cancelled',updated_at=now() where id=p_order_id;
  insert into public.supplier_b2b_order_events(order_id,actor_user_id,event_type,from_status,to_status,note)
  values(p_order_id,p_buyer_id,'cancelled',v_order.status,'cancelled','Buyer cancelled before payment');
  return jsonb_build_object('order_id',p_order_id,'status','cancelled');
end;
$$;

create or replace function public.refresh_supplier_b2b_settlement_eligibility(
  p_checked_at timestamptz default now()
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_count integer := 0;
begin
  with eligible_entries as (
    update public.supplier_b2b_commission_ledger ledger
       set settlement_status='eligible_for_review',updated_at=now()
     where ledger.settlement_status='dispute_window'
       and ledger.eligible_at is not null
       and ledger.eligible_at<=coalesce(p_checked_at,now())
       and exists(
         select 1 from public.supplier_b2b_orders o
          where o.id=ledger.order_id and o.status='delivered' and o.payment_status='paid'
            and o.disputed_at is null
       )
     returning ledger.id,ledger.order_id,ledger.supplier_id
  ), logged_events as (
    insert into public.supplier_b2b_settlement_events(ledger_id,order_id,supplier_id,event_type,from_status,to_status,note)
    select id,order_id,supplier_id,'eligible_for_review','dispute_window','eligible_for_review',
      'Seven-day dispute window expired; entry is eligible for manual settlement review only'
    from eligible_entries
    returning id
  )
  select count(*) into v_count from eligible_entries;
  return jsonb_build_object('updated',v_count,'money_transferred',false);
end;
$$;

revoke all on function public.create_supplier_b2b_order_request(uuid,uuid,jsonb,text) from public,anon,authenticated;
revoke all on function public.update_supplier_b2b_order(uuid,uuid,text,text,text,text) from public,anon,authenticated;
revoke all on function public.confirm_supplier_b2b_order_payment(uuid,text,text,numeric,timestamptz) from public,anon,authenticated;
revoke all on function public.confirm_supplier_b2b_delivery(uuid,uuid) from public,anon,authenticated;
revoke all on function public.open_supplier_b2b_dispute(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.cancel_supplier_b2b_order_request(uuid,uuid) from public,anon,authenticated;
revoke all on function public.refresh_supplier_b2b_settlement_eligibility(timestamptz) from public,anon,authenticated;
grant execute on function public.create_supplier_b2b_order_request(uuid,uuid,jsonb,text) to service_role;
grant execute on function public.update_supplier_b2b_order(uuid,uuid,text,text,text,text) to service_role;
grant execute on function public.confirm_supplier_b2b_order_payment(uuid,text,text,numeric,timestamptz) to service_role;
grant execute on function public.confirm_supplier_b2b_delivery(uuid,uuid) to service_role;
grant execute on function public.open_supplier_b2b_dispute(uuid,uuid,text) to service_role;
grant execute on function public.cancel_supplier_b2b_order_request(uuid,uuid) to service_role;
grant execute on function public.refresh_supplier_b2b_settlement_eligibility(timestamptz) to service_role;
