-- B2B foundation: require explicit manual supplier verification before selling.
-- This migration deliberately does not expose seller routes, enable checkout, or initiate payments.

alter table public.seller_accounts
  add column if not exists verification_status text not null default 'not_submitted',
  add column if not exists cac_registration_number text,
  add column if not exists business_address text,
  add column if not exists identity_verification_ref text,
  add column if not exists bank_verification_ref text,
  add column if not exists bank_account_last4 text,
  add column if not exists verification_submitted_at timestamptz,
  add column if not exists verification_reviewed_at timestamptz,
  add column if not exists verification_reviewed_by uuid references public.profiles(id) on delete set null,
  add column if not exists verification_rejection_reason text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'seller_accounts_verification_status_check'
      and conrelid = 'public.seller_accounts'::regclass
  ) then
    alter table public.seller_accounts
      add constraint seller_accounts_verification_status_check
      check (verification_status in ('not_submitted','pending','under_review','verified','rejected','needs_information'));
  end if;
end $$;

create index if not exists seller_accounts_verification_queue_idx
  on public.seller_accounts (verification_status, created_at)
  where verification_status in ('pending','under_review','needs_information');

-- Store only references and the last four account digits here. Identity documents
-- and full bank details must be handled by an approved verification provider.
create table if not exists public.seller_verification_events (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('application_submitted','review_started','approved','rejected','more_information_requested','bank_details_changed','suspended')),
  previous_status text,
  new_status text,
  reason text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists seller_verification_events_seller_idx
  on public.seller_verification_events (seller_id, created_at desc);

alter table public.seller_verification_events enable row level security;
revoke all on public.seller_verification_events from public, anon, authenticated;
grant all on public.seller_verification_events to service_role;

-- A subscription payment must never approve a supplier. It only activates the
-- paid subscription; selling remains blocked until an admin verifies the business.
create or replace function public.enforce_seller_manual_verification()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.seller_status = 'active' then
    if new.verification_status <> 'verified' then
      raise exception 'Supplier must be manually verified before activation';
    end if;
    if new.subscription_status <> 'active'
       or new.current_period_end is null
       or new.current_period_end <= now() then
      raise exception 'Supplier must have an active subscription before activation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists seller_manual_verification_gate on public.seller_accounts;
create trigger seller_manual_verification_gate
before insert or update of seller_status, verification_status, subscription_status, current_period_end
on public.seller_accounts
for each row execute function public.enforce_seller_manual_verification();

-- Replace the legacy subscription RPC so successful billing cannot bypass
-- manual verification. Existing subscription invoice/payment accounting stays
-- idempotent and seller_status remains pending until an admin approves.
create or replace function public.apply_seller_subscription_payment(
  p_seller_id uuid,
  p_transaction_id bigint,
  p_tx_ref text,
  p_amount numeric,
  p_currency text,
  p_paid_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_start timestamptz;
  v_end timestamptz;
  v_verification_status text;
begin
  if p_amount < 5000 or upper(p_currency) <> 'NGN' then
    raise exception 'Invalid seller subscription payment';
  end if;

  select verification_status,
         greatest(coalesce(current_period_end, p_paid_at), p_paid_at)
    into v_verification_status, v_start
    from public.seller_accounts
   where user_id = p_seller_id
   for update;

  if v_start is null then
    raise exception 'Seller account not found';
  end if;

  v_end := v_start + interval '1 month';

  insert into public.seller_subscription_payments(
    seller_id, flutterwave_transaction_id, tx_ref, amount, currency,
    paid_at, period_start, period_end
  ) values (
    p_seller_id, p_transaction_id, p_tx_ref, p_amount, 'NGN',
    p_paid_at, v_start, v_end
  )
  on conflict (flutterwave_transaction_id) do nothing;

  if not found then
    return jsonb_build_object('applied', false, 'reason', 'duplicate');
  end if;

  update public.seller_accounts
     set subscription_status = 'active',
         seller_status = case
           when v_verification_status = 'verified' then 'active'
           else 'pending'
         end,
         current_period_start = v_start,
         current_period_end = v_end,
         updated_at = now()
   where user_id = p_seller_id;

  update public.seller_subscription_invoices
     set status = 'successful',
         flutterwave_transaction_id = p_transaction_id,
         paid_at = p_paid_at
   where tx_ref = p_tx_ref
     and seller_id = p_seller_id;

  return jsonb_build_object(
    'applied', true,
    'period_end', v_end,
    'seller_activated', v_verification_status = 'verified'
  );
end;
$$;

revoke all on function public.enforce_seller_manual_verification() from public, anon, authenticated;
revoke all on function public.apply_seller_subscription_payment(uuid,bigint,text,numeric,text,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_seller_subscription_payment(uuid,bigint,text,numeric,text,timestamptz) to service_role;

-- Suppliers can see their own verification progress and rejection reason.
-- Reviewer identity and verification-event history remain server/admin-only.
grant select (verification_status, verification_submitted_at, verification_reviewed_at, verification_rejection_reason)
  on public.seller_accounts to authenticated;
