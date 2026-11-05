-- ShopMore seller marketplace, subscriptions, and commission ledger.
create table if not exists public.seller_accounts (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  business_name text not null,
  contact_phone text not null default '',
  seller_status text not null default 'pending' check (seller_status in ('pending','active','suspended')),
  subscription_status text not null default 'inactive' check (subscription_status in ('inactive','active','past_due','cancelled')),
  flutterwave_plan_id text,
  flutterwave_customer_email text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.products add column if not exists seller_id uuid references public.seller_accounts(user_id) on delete cascade;
alter table public.order_items add column if not exists seller_id uuid references public.seller_accounts(user_id) on delete set null;
create index if not exists products_seller_id_idx on public.products(seller_id);
create index if not exists order_items_seller_id_idx on public.order_items(seller_id);
create table if not exists public.seller_subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  tx_ref text not null unique,
  amount numeric(12,2) not null default 5000 check (amount = 5000),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','successful','failed')),
  flutterwave_transaction_id bigint unique,
  payment_link text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists seller_subscription_invoices_seller_idx on public.seller_subscription_invoices(seller_id,created_at desc);
create table if not exists public.seller_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  flutterwave_transaction_id bigint not null unique,
  tx_ref text not null,
  amount numeric(12,2) not null check (amount >= 5000),
  currency text not null default 'NGN' check (currency = 'NGN'),
  paid_at timestamptz not null default now(),
  period_start timestamptz not null,
  period_end timestamptz not null
);
create table if not exists public.seller_commissions (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  order_id uuid not null references public.orders(id) on delete restrict,
  order_item_id uuid not null unique references public.order_items(id) on delete restrict,
  gross_amount numeric(12,2) not null check (gross_amount >= 0),
  commission_rate numeric(5,4) not null default 0.05 check (commission_rate = 0.05),
  commission_amount numeric(12,2) not null check (commission_amount >= 0),
  seller_net numeric(12,2) not null check (seller_net >= 0),
  payout_status text not null default 'pending' check (payout_status in ('pending','paid')),
  paid_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists seller_commissions_seller_idx on public.seller_commissions(seller_id,created_at desc);
alter table public.seller_accounts enable row level security;
alter table public.seller_subscription_invoices enable row level security;
alter table public.seller_subscription_payments enable row level security;
alter table public.seller_commissions enable row level security;
drop policy if exists seller_accounts_self_read on public.seller_accounts;
create policy seller_accounts_self_read on public.seller_accounts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists seller_invoices_self_read on public.seller_subscription_invoices;
create policy seller_invoices_self_read on public.seller_subscription_invoices for select to authenticated using (seller_id = (select auth.uid()));
drop policy if exists seller_payments_self_read on public.seller_subscription_payments;
create policy seller_payments_self_read on public.seller_subscription_payments for select to authenticated using (seller_id = (select auth.uid()));
drop policy if exists seller_commissions_self_read on public.seller_commissions;
create policy seller_commissions_self_read on public.seller_commissions for select to authenticated using (seller_id = (select auth.uid()));
drop policy if exists seller_accounts_public_active on public.seller_accounts;
create policy seller_accounts_public_active on public.seller_accounts for select to anon, authenticated using (seller_status='active' and subscription_status='active' and current_period_end > now());
drop policy if exists products_anon_read on public.products;
create policy products_anon_read on public.products for select to anon using (active=true and (seller_id is null or exists(select 1 from public.seller_accounts s where s.user_id=seller_id and s.seller_status='active' and s.subscription_status='active' and s.current_period_end > now())));
drop policy if exists products_authenticated_read on public.products;
create policy products_authenticated_read on public.products for select to authenticated using (public.is_admin() or seller_id=(select auth.uid()) or (active=true and (seller_id is null or exists(select 1 from public.seller_accounts s where s.user_id=seller_id and s.seller_status='active' and s.subscription_status='active' and s.current_period_end > now()))));
drop policy if exists products_seller_self_read on public.products;
create policy products_seller_self_read on public.products for select to authenticated using (seller_id = (select auth.uid()));
drop policy if exists order_items_seller_self_read on public.order_items;
create policy order_items_seller_self_read on public.order_items for select to authenticated using (seller_id = (select auth.uid()));
revoke all on public.seller_accounts, public.seller_subscription_invoices, public.seller_subscription_payments, public.seller_commissions from anon, authenticated;
grant select (user_id,seller_status,subscription_status,current_period_end) on public.seller_accounts to anon, authenticated;
grant select on public.seller_subscription_invoices, public.seller_subscription_payments, public.seller_commissions to authenticated;
grant all on public.seller_accounts, public.seller_subscription_invoices, public.seller_subscription_payments, public.seller_commissions to service_role;

create or replace function public.apply_seller_subscription_payment(
  p_seller_id uuid, p_transaction_id bigint, p_tx_ref text, p_amount numeric, p_currency text, p_paid_at timestamptz
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_start timestamptz; v_end timestamptz;
begin
  if p_amount < 5000 or upper(p_currency) <> 'NGN' then raise exception 'Invalid seller subscription payment'; end if;
  select greatest(coalesce(current_period_end, p_paid_at), p_paid_at) into v_start
    from public.seller_accounts where user_id = p_seller_id for update;
  if v_start is null then raise exception 'Seller account not found'; end if;
  v_end := v_start + interval '1 month';
  insert into public.seller_subscription_payments(seller_id,flutterwave_transaction_id,tx_ref,amount,currency,paid_at,period_start,period_end)
  values(p_seller_id,p_transaction_id,p_tx_ref,p_amount,'NGN',p_paid_at,v_start,v_end)
  on conflict (flutterwave_transaction_id) do nothing;
  if not found then return jsonb_build_object('applied',false,'reason','duplicate'); end if;
  update public.seller_accounts set seller_status='active',subscription_status='active',
    current_period_start=v_start,current_period_end=v_end,updated_at=now()
    where user_id=p_seller_id;
  update public.seller_subscription_invoices set status='successful',flutterwave_transaction_id=p_transaction_id,paid_at=p_paid_at
    where tx_ref=p_tx_ref and seller_id=p_seller_id;
  return jsonb_build_object('applied',true,'period_end',v_end);
end; $$;
revoke all on function public.apply_seller_subscription_payment(uuid,bigint,text,numeric,text,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_seller_subscription_payment(uuid,bigint,text,numeric,text,timestamptz) to service_role;

create or replace function public.record_seller_commissions() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_discount numeric; v_ratio numeric;
begin
  if new.payment_status = 'paid' and (tg_op = 'INSERT' or old.payment_status is distinct from 'paid') then
    v_discount := greatest(0, coalesce(new.discount_amount,0) + coalesce(new.promotion_discount_amount,0));
    v_ratio := case when coalesce(new.subtotal,0) > 0 then greatest(0,(new.subtotal-v_discount)/new.subtotal) else 0 end;
    insert into public.seller_commissions(seller_id,order_id,order_item_id,gross_amount,commission_rate,commission_amount,seller_net)
    select oi.seller_id, new.id, oi.id,
      round((oi.price * oi.quantity * v_ratio)::numeric,2), 0.05,
      round((oi.price * oi.quantity * v_ratio * 0.05)::numeric,2),
      round((oi.price * oi.quantity * v_ratio * 0.95)::numeric,2)
    from public.order_items oi
    where oi.order_id = new.id and oi.seller_id is not null
    on conflict (order_item_id) do nothing;
  end if;
  return new;
end; $$;
drop trigger if exists orders_record_seller_commissions on public.orders;
create trigger orders_record_seller_commissions after insert or update of payment_status on public.orders
for each row execute function public.record_seller_commissions();
revoke all on function public.record_seller_commissions() from public, anon, authenticated;

drop trigger if exists seller_accounts_updated_at on public.seller_accounts;
create trigger seller_accounts_updated_at before update on public.seller_accounts for each row execute function public.set_updated_at();
