-- Supplier subscription checkout and verified payment activation.
-- All payment records are private and written through service-role API handlers only.

create table if not exists public.supplier_plan_invoices (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  plan_id text not null references public.supplier_subscription_plans(id) on delete restrict,
  tx_ref text not null unique,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status text not null default 'pending' check (status in ('pending','successful','expired','cancelled')),
  payment_link text,
  flutterwave_transaction_id bigint unique,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 minutes'),
  paid_at timestamptz,
  period_start timestamptz,
  period_end timestamptz
);
create index if not exists supplier_plan_invoices_seller_idx
  on public.supplier_plan_invoices(seller_id,created_at desc);
alter table public.supplier_plan_invoices enable row level security;
revoke all on public.supplier_plan_invoices from public,anon,authenticated;
grant all on public.supplier_plan_invoices to service_role;

create or replace function public.create_supplier_plan_invoice(
  p_user_id uuid,
  p_tx_ref text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.seller_accounts%rowtype;
  v_plan public.supplier_subscription_plans%rowtype;
  v_invoice public.supplier_plan_invoices%rowtype;
begin
  if p_user_id is null or p_tx_ref is null or p_tx_ref !~ '^SMSUB_[A-Za-z0-9_-]{20,100}$' then
    raise exception 'Invalid subscription payment reference';
  end if;

  select * into v_seller
    from public.seller_accounts
   where user_id = p_user_id
   for update;
  if not found then raise exception 'Submit a supplier application first'; end if;
  if v_seller.verification_status <> 'verified' then
    raise exception 'Your supplier application must be approved before payment';
  end if;
  if v_seller.seller_status = 'suspended' then
    raise exception 'Your supplier account is suspended. Contact ShopMore support';
  end if;
  if v_seller.selected_plan_id is null then
    raise exception 'Choose a supplier subscription plan first';
  end if;

  select * into v_plan
    from public.supplier_subscription_plans
   where id = v_seller.selected_plan_id
     and active = true;
  if not found then raise exception 'Your selected supplier plan is unavailable'; end if;
  if v_plan.requires_sales_contact or v_plan.monthly_fee is null or v_plan.monthly_fee <= 0 then
    raise exception 'Contact ShopMore to arrange your Enterprise subscription';
  end if;
  if v_plan.billing_interval <> 'monthly' then
    raise exception 'This supplier plan does not support online monthly checkout';
  end if;

  update public.supplier_plan_invoices
     set status = 'expired'
   where seller_id = p_user_id
     and status = 'pending'
     and expires_at <= now();

  select * into v_invoice
    from public.supplier_plan_invoices
   where seller_id = p_user_id and status = 'pending'
   order by created_at desc
   limit 1
   for update;

  if found then
    if v_invoice.plan_id <> v_plan.id or v_invoice.amount <> v_plan.monthly_fee then
      raise exception 'A subscription payment is already pending. Complete it or wait for it to expire before changing plans';
    end if;
    return jsonb_build_object(
      'id',v_invoice.id,'tx_ref',v_invoice.tx_ref,'plan_id',v_invoice.plan_id,
      'amount',v_invoice.amount,'currency',v_invoice.currency,
      'payment_link',v_invoice.payment_link,'expires_at',v_invoice.expires_at
    );
  end if;

  insert into public.supplier_plan_invoices(
    seller_id,plan_id,tx_ref,amount,currency,status,expires_at
  ) values (
    p_user_id,v_plan.id,p_tx_ref,v_plan.monthly_fee,'NGN','pending',now()+interval '60 minutes'
  ) returning * into v_invoice;

  return jsonb_build_object(
    'id',v_invoice.id,'tx_ref',v_invoice.tx_ref,'plan_id',v_invoice.plan_id,
    'amount',v_invoice.amount,'currency',v_invoice.currency,
    'payment_link',v_invoice.payment_link,'expires_at',v_invoice.expires_at
  );
end;
$$;

create or replace function public.apply_supplier_plan_invoice_payment(
  p_seller_id uuid,
  p_tx_ref text,
  p_transaction_id bigint,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_invoice public.supplier_plan_invoices%rowtype;
  v_seller public.seller_accounts%rowtype;
  v_start timestamptz;
  v_end timestamptz;
begin
  if p_seller_id is null or p_transaction_id is null or p_transaction_id <= 0
     or upper(coalesce(p_currency,'')) <> 'NGN' or p_amount is null then
    raise exception 'Invalid supplier subscription payment details';
  end if;

  select * into v_invoice
    from public.supplier_plan_invoices
   where seller_id = p_seller_id and tx_ref = p_tx_ref
   for update;
  if not found then raise exception 'Supplier subscription invoice not found'; end if;
  if v_invoice.status = 'successful' then
    return jsonb_build_object('applied',false,'already_paid',true,'period_end',v_invoice.period_end);
  end if;
  if v_invoice.status <> 'pending' then raise exception 'Supplier subscription invoice is no longer payable'; end if;
  if round(p_amount::numeric,2) <> round(v_invoice.amount::numeric,2) then
    raise exception 'Supplier subscription payment amount does not match the invoice';
  end if;
  if v_invoice.flutterwave_transaction_id is not null
     and v_invoice.flutterwave_transaction_id <> p_transaction_id then
    raise exception 'Supplier subscription invoice already has a different transaction';
  end if;

  select * into v_seller
    from public.seller_accounts
   where user_id = p_seller_id
   for update;
  if not found then raise exception 'Supplier account not found'; end if;
  if v_seller.verification_status <> 'verified' or v_seller.seller_status = 'suspended' then
    raise exception 'Supplier approval is not active; contact ShopMore support';
  end if;

  v_start := greatest(coalesce(v_seller.current_period_end,p_paid_at),p_paid_at);
  v_end := v_start + interval '1 month';

  update public.supplier_plan_invoices
     set status='successful',
         flutterwave_transaction_id=p_transaction_id,
         paid_at=coalesce(p_paid_at,now()),
         period_start=v_start,
         period_end=v_end
   where id=v_invoice.id;

  update public.seller_accounts
     set subscription_status='active',
         seller_status='active',
         current_period_start=v_start,
         current_period_end=v_end,
         updated_at=now()
   where user_id=p_seller_id;

  return jsonb_build_object('applied',true,'already_paid',false,'period_start',v_start,'period_end',v_end);
end;
$$;

revoke all on function public.create_supplier_plan_invoice(uuid,text) from public,anon,authenticated;
revoke all on function public.apply_supplier_plan_invoice_payment(uuid,text,bigint,numeric,text,timestamptz) from public,anon,authenticated;
grant execute on function public.create_supplier_plan_invoice(uuid,text) to service_role;
grant execute on function public.apply_supplier_plan_invoice_payment(uuid,text,bigint,numeric,text,timestamptz) to service_role;
