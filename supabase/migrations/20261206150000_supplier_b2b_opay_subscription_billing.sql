-- OPay-backed billing for the isolated B2B supplier marketplace.
-- This does not touch the retail orders/payment tables or initiate supplier payouts.

alter table public.supplier_b2b_orders add column if not exists opay_order_no text;
alter table public.supplier_b2b_orders add column if not exists opay_qr_code text;
alter table public.supplier_b2b_orders add column if not exists opay_expires_at timestamptz;
create index if not exists supplier_b2b_orders_opay_expiry_idx
  on public.supplier_b2b_orders(opay_expires_at)
  where payment_provider='opay' and payment_status='pending';
create unique index if not exists supplier_b2b_orders_opay_reference_uidx
  on public.supplier_b2b_orders(payment_reference)
  where payment_provider='opay' and payment_reference is not null;

create table if not exists public.supplier_subscription_invoices (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  plan_id text not null references public.supplier_subscription_plans(id) on delete restrict,
  provider text not null default 'opay' check (provider='opay'),
  provider_reference text not null unique,
  opay_order_no text,
  opay_qr_code text,
  amount numeric(12,2) not null check (amount>0),
  currency text not null default 'NGN' check (currency='NGN'),
  status text not null default 'pending' check (status in ('pending','successful','failed','expired')),
  expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists supplier_subscription_invoices_supplier_idx
  on public.supplier_subscription_invoices(supplier_id,created_at desc);
create index if not exists supplier_subscription_invoices_pending_idx
  on public.supplier_subscription_invoices(supplier_id,expires_at)
  where status='pending';
create unique index if not exists supplier_subscription_invoices_one_pending_per_plan_uidx
  on public.supplier_subscription_invoices(supplier_id,plan_id)
  where status='pending';

create table if not exists public.supplier_subscription_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null unique references public.supplier_subscription_invoices(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  plan_id text not null references public.supplier_subscription_plans(id) on delete restrict,
  provider text not null default 'opay' check (provider='opay'),
  provider_reference text not null unique,
  provider_transaction_id text,
  amount numeric(12,2) not null check (amount>0),
  currency text not null default 'NGN' check (currency='NGN'),
  paid_at timestamptz not null,
  period_start timestamptz not null,
  period_end timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists supplier_subscription_payments_supplier_idx
  on public.supplier_subscription_payments(supplier_id,paid_at desc);

alter table public.supplier_subscription_invoices enable row level security;
alter table public.supplier_subscription_payments enable row level security;
revoke all on public.supplier_subscription_invoices,public.supplier_subscription_payments
  from public,anon,authenticated;
grant all on public.supplier_subscription_invoices,public.supplier_subscription_payments to service_role;

create or replace function public.apply_supplier_subscription_opay_payment(
  p_provider_reference text,
  p_paid_amount numeric,
  p_currency text,
  p_paid_at timestamptz,
  p_transaction_id text default null
) returns jsonb
language plpgsql
security definer
set search_path=public,pg_temp
as $$
declare
  v_invoice public.supplier_subscription_invoices%rowtype;
  v_seller public.seller_accounts%rowtype;
  v_plan public.supplier_subscription_plans%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  if length(trim(coalesce(p_provider_reference,'')))<6 or length(p_provider_reference)>160 then
    raise exception 'A valid OPay reference is required';
  end if;
  if p_paid_amount is null or p_paid_amount<=0 or upper(coalesce(p_currency,''))<>'NGN' then
    raise exception 'Invalid verified subscription payment amount or currency';
  end if;
  if p_paid_at is null or p_paid_at>now()+interval '5 minutes' then
    raise exception 'Verified subscription payment timestamp is invalid';
  end if;

  select * into v_invoice from public.supplier_subscription_invoices
   where provider_reference=trim(p_provider_reference) for update;
  if not found then raise exception 'Supplier subscription invoice not found'; end if;
  if v_invoice.status='successful' then
    if exists(select 1 from public.supplier_subscription_payments
      where invoice_id=v_invoice.id and provider_reference=v_invoice.provider_reference) then
      return jsonb_build_object('applied',false,'reason','duplicate');
    end if;
    raise exception 'Subscription invoice is already closed';
  end if;
  -- The signed OPay callback timestamp is the transaction time. This preserves
  -- valid payments completed before invoice expiry while rejecting payments made
  -- after the invoice's deadline, even when callback delivery is delayed.
  if v_invoice.status<>'pending' or p_paid_at>v_invoice.expires_at then
    raise exception 'Supplier subscription invoice is no longer payable';
  end if;
  if round(p_paid_amount,2)<>v_invoice.amount or upper(p_currency)<>v_invoice.currency then
    raise exception 'Verified payment does not match the subscription invoice';
  end if;

  select * into v_seller from public.seller_accounts where user_id=v_invoice.supplier_id for update;
  if not found then raise exception 'Supplier account not found'; end if;
  if v_seller.selected_plan_id is distinct from v_invoice.plan_id then
    raise exception 'Supplier plan changed after this invoice was created';
  end if;
  select * into v_plan from public.supplier_subscription_plans
   where id=v_invoice.plan_id and active=true and requires_sales_contact=false;
  if not found or v_plan.monthly_fee is null or v_plan.monthly_fee<>v_invoice.amount then
    raise exception 'Supplier subscription plan is no longer payable';
  end if;

  v_start:=greatest(coalesce(v_seller.current_period_end,p_paid_at),p_paid_at);
  v_end:=v_start+interval '1 month';

  insert into public.supplier_subscription_payments(
    invoice_id,supplier_id,plan_id,provider,provider_reference,provider_transaction_id,
    amount,currency,paid_at,period_start,period_end
  ) values (
    v_invoice.id,v_invoice.supplier_id,v_invoice.plan_id,'opay',v_invoice.provider_reference,
    nullif(trim(coalesce(p_transaction_id,'')),''),v_invoice.amount,'NGN',p_paid_at,v_start,v_end
  );

  update public.supplier_subscription_invoices
     set status='successful',paid_at=p_paid_at,updated_at=now()
   where id=v_invoice.id;

  -- Subscription payment never approves supplier identity or removes a suspension.
  update public.seller_accounts
     set selected_plan_id=v_invoice.plan_id,
         subscription_status='active',
         current_period_start=v_start,
         current_period_end=v_end,
         updated_at=now()
   where user_id=v_invoice.supplier_id;

  return jsonb_build_object('applied',true,'period_start',v_start,'period_end',v_end,
    'supplier_status_unchanged',true,'verification_status_unchanged',true);
end;
$$;

revoke all on function public.apply_supplier_subscription_opay_payment(text,numeric,text,timestamptz,text)
  from public,anon,authenticated;
grant execute on function public.apply_supplier_subscription_opay_payment(text,numeric,text,timestamptz,text)
  to service_role;
