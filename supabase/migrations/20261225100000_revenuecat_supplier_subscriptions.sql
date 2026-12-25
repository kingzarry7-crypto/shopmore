-- RevenueCat supplier subscription webhook bridge.
-- RevenueCat is an additional Android billing provider; Flutterwave remains available for web checkout.

alter table public.seller_accounts
  add column if not exists subscription_provider text,
  add column if not exists revenuecat_app_user_id text,
  add column if not exists revenuecat_original_transaction_id text,
  add column if not exists revenuecat_product_id text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='seller_accounts_subscription_provider_check'
      and conrelid='public.seller_accounts'::regclass
  ) then
    alter table public.seller_accounts
      add constraint seller_accounts_subscription_provider_check
      check (subscription_provider is null or subscription_provider in ('flutterwave','revenuecat'));
  end if;
end $$;

create unique index if not exists seller_accounts_revenuecat_original_transaction_uidx
  on public.seller_accounts(revenuecat_original_transaction_id)
  where revenuecat_original_transaction_id is not null;

create table if not exists public.revenuecat_supplier_events (
  event_id text primary key,
  seller_id uuid references public.seller_accounts(user_id) on delete set null,
  event_type text not null,
  product_id text,
  original_transaction_id text,
  event_timestamp timestamptz,
  received_at timestamptz not null default now(),
  outcome text not null default 'received'
);
alter table public.revenuecat_supplier_events enable row level security;
revoke all on public.revenuecat_supplier_events from public, anon, authenticated;
grant all on public.revenuecat_supplier_events to service_role;

create or replace function public.apply_revenuecat_supplier_event(
  p_event_id text,
  p_seller_id uuid,
  p_event_type text,
  p_product_id text,
  p_plan_id text,
  p_original_transaction_id text,
  p_event_timestamp timestamptz,
  p_expiration_at timestamptz,
  p_purchased_at timestamptz
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.seller_accounts%rowtype;
  v_inserted integer;
  v_period_start timestamptz;
  v_period_end timestamptz;
  v_event_type text := upper(coalesce(p_event_type,''));
begin
  if p_event_id is null or length(p_event_id)<1 or length(p_event_id)>200
     or p_seller_id is null or p_original_transaction_id is null
     or length(p_original_transaction_id)<1 or length(p_original_transaction_id)>200 then
    raise exception 'Invalid RevenueCat supplier event';
  end if;

  insert into public.revenuecat_supplier_events(
    event_id,seller_id,event_type,product_id,original_transaction_id,event_timestamp,outcome
  ) values (
    p_event_id,p_seller_id,v_event_type,p_product_id,p_original_transaction_id,p_event_timestamp,'received'
  ) on conflict(event_id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted=0 then
    return jsonb_build_object('ok',true,'duplicate',true);
  end if;

  select * into v_seller from public.seller_accounts where user_id=p_seller_id for update;
  if not found then
    update public.revenuecat_supplier_events set outcome='seller_not_found' where event_id=p_event_id;
    return jsonb_build_object('ok',true,'ignored',true,'reason','seller_not_found');
  end if;

  -- IS DISTINCT FROM rejects NULL verification states as well as unverified accounts.
  if v_seller.verification_status is distinct from 'verified'
     or v_seller.seller_status='suspended' then
    update public.revenuecat_supplier_events set outcome='seller_not_eligible' where event_id=p_event_id;
    return jsonb_build_object('ok',true,'ignored',true,'reason','seller_not_eligible');
  end if;

  if v_event_type in ('INITIAL_PURCHASE','RENEWAL','PRODUCT_CHANGE','UNCANCELLATION') then
    if p_plan_id is null or p_expiration_at is null or p_expiration_at<=now() then
      update public.revenuecat_supplier_events set outcome='invalid_subscription_period' where event_id=p_event_id;
      return jsonb_build_object('ok',true,'ignored',true,'reason','invalid_subscription_period');
    end if;

    -- Protect all existing active paid subscriptions, including legacy rows whose
    -- provider is NULL, rather than only rows explicitly labelled Flutterwave.
    if v_seller.subscription_provider is distinct from 'revenuecat'
       and v_seller.subscription_status='active'
       and v_seller.current_period_end>now() then
      update public.revenuecat_supplier_events set outcome='other_provider_subscription_active' where event_id=p_event_id;
      return jsonb_build_object('ok',true,'ignored',true,'reason','other_provider_subscription_active');
    end if;

    v_period_start := coalesce(p_purchased_at,p_event_timestamp,now());
    v_period_end := p_expiration_at;
    update public.seller_accounts
       set selected_plan_id=p_plan_id,
           subscription_provider='revenuecat',
           revenuecat_app_user_id=p_seller_id::text,
           revenuecat_original_transaction_id=p_original_transaction_id,
           revenuecat_product_id=p_product_id,
           subscription_status='active',
           seller_status='active',
           current_period_start=v_period_start,
           current_period_end=v_period_end,
           trial_expired_at=null,
           updated_at=now()
     where user_id=p_seller_id;
    update public.revenuecat_supplier_events set outcome='subscription_activated' where event_id=p_event_id;
    return jsonb_build_object('ok',true,'applied',true,'period_end',v_period_end);
  elsif v_event_type='EXPIRATION' then
    update public.seller_accounts
       set subscription_status='past_due',
           seller_status='pending',
           updated_at=now()
     where user_id=p_seller_id
       and subscription_provider='revenuecat'
       and revenuecat_original_transaction_id=p_original_transaction_id
       and current_period_end is not null
       and current_period_end<=now()
       and (p_expiration_at is null or current_period_end<=p_expiration_at);
    get diagnostics v_inserted = row_count;
    update public.revenuecat_supplier_events
       set outcome=case when v_inserted>0 then 'subscription_expired' else 'stale_expiration_ignored' end
     where event_id=p_event_id;
    return jsonb_build_object('ok',true,'applied',v_inserted>0,'ignored',v_inserted=0);
  elsif v_event_type in ('CANCELLATION','BILLING_ISSUE','SUBSCRIPTION_PAUSED') then
    update public.revenuecat_supplier_events set outcome='recorded_no_immediate_access_change' where event_id=p_event_id;
    return jsonb_build_object('ok',true,'recorded',true);
  else
    update public.revenuecat_supplier_events set outcome='unsupported_event_ignored' where event_id=p_event_id;
    return jsonb_build_object('ok',true,'ignored',true,'reason','unsupported_event');
  end if;
end;
$$;

revoke all on function public.apply_revenuecat_supplier_event(text,uuid,text,text,text,text,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_revenuecat_supplier_event(text,uuid,text,text,text,text,timestamptz,timestamptz,timestamptz) to service_role;
