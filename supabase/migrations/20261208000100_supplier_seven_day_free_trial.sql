-- Seven-day supplier trial, expiry lockout and safe product unpublishing.
-- Trial starts once, only after manual ShopMore verification approval.

alter table public.seller_accounts
  add column if not exists trial_started_at timestamptz,
  add column if not exists trial_ends_at timestamptz,
  add column if not exists trial_expired_at timestamptz;

create table if not exists public.supplier_trial_product_visibility (
  seller_id uuid not null references public.seller_accounts(user_id) on delete cascade,
  product_id text not null references public.products(id) on delete cascade,
  was_active boolean not null default true,
  unpublished_at timestamptz not null default now(),
  primary key (seller_id, product_id)
);
alter table public.supplier_trial_product_visibility enable row level security;
revoke all on public.supplier_trial_product_visibility from public, anon, authenticated;
grant all on public.supplier_trial_product_visibility to service_role;

create or replace function public.admin_review_supplier_verification(
  p_seller_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller public.seller_accounts%rowtype;
  v_new_verification_status text;
  v_new_seller_status text;
  v_event_type text;
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
  v_start_trial boolean := false;
  v_trial_end timestamptz;
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles p where p.id=p_admin_id and p.role='admin'
  ) then raise exception 'Admin access required'; end if;
  if p_decision not in ('start_review','approve','reject','needs_information','suspend') then
    raise exception 'Invalid supplier verification decision';
  end if;
  if p_decision in ('reject','needs_information','suspend') and length(v_reason)<5 then
    raise exception 'A reason of at least 5 characters is required';
  end if;
  select * into v_seller from public.seller_accounts where user_id=p_seller_id for update;
  if not found then raise exception 'Supplier application not found'; end if;

  if p_decision='start_review' then
    if v_seller.verification_status not in ('pending','needs_information','under_review') then
      raise exception 'This supplier application is not awaiting review';
    end if;
    v_new_verification_status:='under_review';
    v_new_seller_status:=v_seller.seller_status;
    v_event_type:='review_started';
  elsif p_decision='approve' then
    if v_seller.verification_status not in ('pending','under_review','needs_information') then
      raise exception 'This supplier application cannot be approved in its current state';
    end if;
    v_start_trial := v_seller.trial_started_at is null
      and v_seller.subscription_status <> 'active'
      and not exists(select 1 from public.supplier_plan_invoices i where i.seller_id=p_seller_id and i.status='successful')
      and not exists(select 1 from public.seller_subscription_payments p where p.seller_id=p_seller_id);
    v_trial_end := case when v_start_trial then now()+interval '7 days' else null end;
    v_new_verification_status:='verified';
    v_new_seller_status:=case
      when v_start_trial then 'active'
      when v_seller.subscription_status='active' and v_seller.current_period_end>now() then 'active'
      else 'pending'
    end;
    v_event_type:='approved';
  elsif p_decision='reject' then
    if v_seller.verification_status='verified' then
      raise exception 'Use suspension or request re-verification for an already verified supplier';
    end if;
    v_new_verification_status:='rejected'; v_new_seller_status:='suspended'; v_event_type:='rejected';
  elsif p_decision='needs_information' then
    if v_seller.verification_status='rejected' then raise exception 'A rejected supplier cannot be sent an information request'; end if;
    v_new_verification_status:='needs_information'; v_new_seller_status:='suspended'; v_event_type:='more_information_requested';
  else
    v_new_verification_status:=v_seller.verification_status; v_new_seller_status:='suspended'; v_event_type:='suspended';
  end if;

  update public.seller_accounts
  set verification_status=v_new_verification_status,
      seller_status=case when v_start_trial then 'active' else v_new_seller_status end,
      subscription_status=case when v_start_trial then 'active' else subscription_status end,
      current_period_start=case when v_start_trial then now() else current_period_start end,
      current_period_end=case when v_start_trial then v_trial_end else current_period_end end,
      trial_started_at=case when v_start_trial then now() else trial_started_at end,
      trial_ends_at=case when v_start_trial then v_trial_end else trial_ends_at end,
      trial_expired_at=case when v_start_trial then null else trial_expired_at end,
      verification_reviewed_at=case when p_decision in ('approve','reject','needs_information') then now() else verification_reviewed_at end,
      verification_reviewed_by=p_admin_id,
      verification_rejection_reason=case when p_decision in ('reject','needs_information','suspend') then v_reason when p_decision='approve' then null else verification_rejection_reason end,
      updated_at=now()
  where user_id=p_seller_id;

  insert into public.seller_verification_events(seller_id,actor_user_id,event_type,previous_status,new_status,reason)
  values(p_seller_id,p_admin_id,v_event_type,v_seller.verification_status,v_new_verification_status,
    case when v_start_trial then 'Supplier approved; seven-day free trial started' else v_reason end);

  return jsonb_build_object(
    'seller_id',p_seller_id,'verification_status',v_new_verification_status,
    'seller_status',v_new_seller_status,
    'subscription_status',case when v_start_trial then 'active' else v_seller.subscription_status end,
    'period_end',case when v_start_trial then v_trial_end else v_seller.current_period_end end,
    'trial_started',v_start_trial,
    'trial_started_at',case when v_start_trial then now() else v_seller.trial_started_at end,
    'trial_ends_at',case when v_start_trial then v_trial_end else v_seller.trial_ends_at end,
    'event_type',v_event_type
  );
end;
$$;

create or replace function public.expire_supplier_trials()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_seller record;
  v_expired integer := 0;
  v_unpublished integer := 0;
  v_this_unpublished integer := 0;
  v_expired_ids uuid[] := '{}'::uuid[];
begin
  for v_seller in
    select user_id from public.seller_accounts
    where trial_started_at is not null
      and trial_ends_at is not null
      and trial_ends_at <= now()
      and trial_expired_at is null
      and subscription_status='active'
      and current_period_end <= now()
    for update skip locked
  loop
    insert into public.supplier_trial_product_visibility(seller_id,product_id,was_active)
    select p.seller_id,p.id,true
    from public.products p
    where p.seller_id=v_seller.user_id and p.active=true
    on conflict(seller_id,product_id) do nothing;

    update public.products set active=false,updated_at=now()
    where seller_id=v_seller.user_id and active=true;
    get diagnostics v_this_unpublished = row_count;
    v_unpublished := v_unpublished + v_this_unpublished;
    v_expired_ids := array_append(v_expired_ids, v_seller.user_id);

    update public.seller_accounts
    set subscription_status='past_due',
        seller_status='pending',
        trial_expired_at=now(),
        updated_at=now()
    where user_id=v_seller.user_id;
    v_expired:=v_expired+1;
  end loop;
  return jsonb_build_object('expired_suppliers',v_expired,'products_unpublished',v_unpublished,'expired_seller_ids',to_jsonb(v_expired_ids));
end;
$$;

-- A verified payment restores only products that were active immediately before trial expiry.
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
  v_restored integer := 0;
begin
  if p_seller_id is null or p_transaction_id is null or p_transaction_id<=0
     or upper(coalesce(p_currency,''))<>'NGN' or p_amount is null then
    raise exception 'Invalid supplier subscription payment details';
  end if;
  select * into v_invoice from public.supplier_plan_invoices
   where seller_id=p_seller_id and tx_ref=p_tx_ref for update;
  if not found then raise exception 'Supplier subscription invoice not found'; end if;
  if v_invoice.status='successful' then
    return jsonb_build_object('applied',false,'already_paid',true,'period_end',v_invoice.period_end);
  end if;
  if v_invoice.status<>'pending' then raise exception 'Supplier subscription invoice is no longer payable'; end if;
  if round(p_amount::numeric,2)<>round(v_invoice.amount::numeric,2) then
    raise exception 'Supplier subscription payment amount does not match the invoice';
  end if;
  if v_invoice.flutterwave_transaction_id is not null and v_invoice.flutterwave_transaction_id<>p_transaction_id then
    raise exception 'Supplier subscription invoice already has a different transaction';
  end if;
  select * into v_seller from public.seller_accounts where user_id=p_seller_id for update;
  if not found then raise exception 'Supplier account not found'; end if;
  if v_seller.verification_status<>'verified' or v_seller.seller_status='suspended' then
    raise exception 'Supplier approval is not active; contact ShopMore support';
  end if;

  v_start:=greatest(coalesce(v_seller.current_period_end,p_paid_at),p_paid_at);
  v_end:=v_start+interval '1 month';
  update public.supplier_plan_invoices
  set status='successful',flutterwave_transaction_id=p_transaction_id,
      paid_at=coalesce(p_paid_at,now()),period_start=v_start,period_end=v_end
  where id=v_invoice.id;
  update public.seller_accounts
  set subscription_status='active',seller_status='active',
      current_period_start=v_start,current_period_end=v_end,updated_at=now()
  where user_id=p_seller_id;

  update public.products p set active=true,updated_at=now()
  from public.supplier_trial_product_visibility v
  where v.seller_id=p_seller_id and p.id=v.product_id and p.seller_id=p_seller_id and v.was_active=true;
  get diagnostics v_restored=row_count;
  delete from public.supplier_trial_product_visibility where seller_id=p_seller_id;

  return jsonb_build_object('applied',true,'already_paid',false,'period_start',v_start,'period_end',v_end,'products_restored',v_restored);
end;
$$;

revoke all on function public.expire_supplier_trials() from public,anon,authenticated;
grant execute on function public.expire_supplier_trials() to service_role;
revoke all on function public.admin_review_supplier_verification(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_review_supplier_verification(uuid,uuid,text,text) to service_role;
revoke all on function public.apply_supplier_plan_invoice_payment(uuid,text,bigint,numeric,text,timestamptz) from public,anon,authenticated;
grant execute on function public.apply_supplier_plan_invoice_payment(uuid,text,bigint,numeric,text,timestamptz) to service_role;
