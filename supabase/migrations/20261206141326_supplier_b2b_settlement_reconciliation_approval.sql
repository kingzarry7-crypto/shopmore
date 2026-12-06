-- Two-person supplier settlement review and reconciliation.
-- This migration NEVER changes supplier_b2b_commission_ledger.settlement_status,
-- supplier_b2b_orders, payments, bank data or money-transfer state.

create table if not exists public.supplier_b2b_settlement_reviews (
  id uuid primary key default gen_random_uuid(),
  ledger_id uuid not null unique references public.supplier_b2b_commission_ledger(id) on delete restrict,
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  status text not null default 'pending_first_approval'
    check (status in ('pending_first_approval','pending_second_approval','approved_for_manual_processing','rejected')),
  gross_amount_snapshot numeric(12,2) not null check (gross_amount_snapshot>=0),
  commission_amount_snapshot numeric(12,2) not null check (commission_amount_snapshot>=0),
  supplier_net_snapshot numeric(12,2) not null check (supplier_net_snapshot>=0),
  eligible_at_snapshot timestamptz not null,
  first_approved_by uuid references public.profiles(id) on delete set null,
  first_approved_at timestamptz,
  second_approved_by uuid references public.profiles(id) on delete set null,
  second_approved_at timestamptz,
  rejected_by uuid references public.profiles(id) on delete set null,
  rejected_at timestamptz,
  latest_note text not null default '' check (char_length(latest_note)<=2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (commission_amount_snapshot + supplier_net_snapshot = gross_amount_snapshot),
  check (
    (status='pending_first_approval' and first_approved_by is null and second_approved_by is null and rejected_by is null)
    or (status='pending_second_approval' and first_approved_by is not null and first_approved_at is not null and second_approved_by is null and rejected_by is null)
    or (status='approved_for_manual_processing' and first_approved_by is not null and first_approved_at is not null and second_approved_by is not null and second_approved_at is not null and first_approved_by<>second_approved_by and rejected_by is null)
    or (status='rejected' and rejected_by is not null and rejected_at is not null and second_approved_by is null)
  )
);

create index if not exists supplier_b2b_settlement_reviews_status_idx
  on public.supplier_b2b_settlement_reviews(status, created_at desc);
create index if not exists supplier_b2b_settlement_reviews_supplier_idx
  on public.supplier_b2b_settlement_reviews(supplier_id, created_at desc);

create table if not exists public.supplier_b2b_settlement_review_events (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.supplier_b2b_settlement_reviews(id) on delete restrict,
  ledger_id uuid not null references public.supplier_b2b_commission_ledger(id) on delete restrict,
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  supplier_id uuid not null references public.seller_accounts(user_id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in ('review_created','first_approved','dual_approved','rejected')),
  from_status text,
  to_status text not null,
  note text not null default '' check (char_length(note)<=2000),
  gross_amount_snapshot numeric(12,2) not null,
  commission_amount_snapshot numeric(12,2) not null,
  supplier_net_snapshot numeric(12,2) not null,
  created_at timestamptz not null default now(),
  check (commission_amount_snapshot + supplier_net_snapshot = gross_amount_snapshot)
);

create index if not exists supplier_b2b_settlement_review_events_review_idx
  on public.supplier_b2b_settlement_review_events(review_id, created_at asc);

alter table public.supplier_b2b_settlement_reviews enable row level security;
alter table public.supplier_b2b_settlement_review_events enable row level security;
revoke all on public.supplier_b2b_settlement_reviews, public.supplier_b2b_settlement_review_events
  from public, anon, authenticated;
grant all on public.supplier_b2b_settlement_reviews, public.supplier_b2b_settlement_review_events
  to service_role;

create or replace function public.create_supplier_b2b_settlement_review()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review_id uuid;
begin
  if tg_op='UPDATE' and old.settlement_status is not distinct from new.settlement_status then
    return new;
  end if;
  if new.settlement_status <> 'eligible_for_review' then
    return new;
  end if;
  if new.eligible_at is null or new.delivered_at is null then
    return new;
  end if;
  if new.commission_amount + new.supplier_net <> new.gross_amount then
    return new;
  end if;

  insert into public.supplier_b2b_settlement_reviews(
    ledger_id,order_id,supplier_id,status,gross_amount_snapshot,
    commission_amount_snapshot,supplier_net_snapshot,eligible_at_snapshot
  ) values (
    new.id,new.order_id,new.supplier_id,'pending_first_approval',new.gross_amount,
    new.commission_amount,new.supplier_net,new.eligible_at
  )
  on conflict(ledger_id) do nothing
  returning id into v_review_id;

  if v_review_id is not null then
    insert into public.supplier_b2b_settlement_review_events(
      review_id,ledger_id,order_id,supplier_id,actor_user_id,event_type,from_status,to_status,note,
      gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot
    ) values (
      v_review_id,new.id,new.order_id,new.supplier_id,null,'review_created',null,'pending_first_approval',
      'Eligible commission entry queued for two-person manual review; no money movement is enabled',
      new.gross_amount,new.commission_amount,new.supplier_net
    );
  end if;
  return new;
end;
$$;

drop trigger if exists supplier_b2b_settlement_review_from_ledger on public.supplier_b2b_commission_ledger;
create trigger supplier_b2b_settlement_review_from_ledger
after insert or update of settlement_status on public.supplier_b2b_commission_ledger
for each row execute function public.create_supplier_b2b_settlement_review();

-- Backfill eligible ledger entries that existed before this review workflow.
insert into public.supplier_b2b_settlement_reviews(
  ledger_id,order_id,supplier_id,status,gross_amount_snapshot,
  commission_amount_snapshot,supplier_net_snapshot,eligible_at_snapshot
)
select id,order_id,supplier_id,'pending_first_approval',gross_amount,
  commission_amount,supplier_net,eligible_at
from public.supplier_b2b_commission_ledger
where settlement_status='eligible_for_review'
  and eligible_at is not null
  and delivered_at is not null
  and commission_amount+supplier_net=gross_amount
on conflict(ledger_id) do nothing;

with new_reviews as (
  select review.id,review.ledger_id,review.order_id,review.supplier_id,
    review.gross_amount_snapshot,review.commission_amount_snapshot,review.supplier_net_snapshot,review.created_at
  from public.supplier_b2b_settlement_reviews review
  where not exists (
    select 1 from public.supplier_b2b_settlement_review_events event
    where event.review_id=review.id
  )
)
insert into public.supplier_b2b_settlement_review_events(
  review_id,ledger_id,order_id,supplier_id,actor_user_id,event_type,from_status,to_status,note,
  gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot,created_at
)
select id,ledger_id,order_id,supplier_id,null,'review_created',null,'pending_first_approval',
  'Existing eligible commission entry queued for two-person manual review; no money movement is enabled',
  gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot,created_at
from new_reviews;

drop function if exists public.admin_review_supplier_b2b_settlement(uuid,uuid,text,text);
create or replace function public.admin_review_supplier_b2b_settlement(
  p_admin_id uuid,
  p_review_id uuid,
  p_decision text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review public.supplier_b2b_settlement_reviews%rowtype;
  v_ledger public.supplier_b2b_commission_ledger%rowtype;
  v_order public.supplier_b2b_orders%rowtype;
  v_next text;
  v_event text;
  v_note text := trim(coalesce(p_note,''));
begin
  if p_admin_id is null or not exists (
    select 1 from public.admin_allowlist where user_id=p_admin_id
  ) then
    raise exception 'An authorized ShopMore administrator is required';
  end if;
  if p_review_id is null then raise exception 'A valid settlement review is required'; end if;
  if length(v_note)<5 or length(v_note)>2000 then
    raise exception 'Enter a settlement review note between 5 and 2,000 characters';
  end if;

  select * into v_review from public.supplier_b2b_settlement_reviews
   where id=p_review_id for update;
  if not found then raise exception 'Supplier settlement review not found'; end if;
  if v_review.status not in ('pending_first_approval','pending_second_approval') then
    raise exception 'This settlement review is already closed';
  end if;

  select * into v_ledger from public.supplier_b2b_commission_ledger
   where id=v_review.ledger_id for update;
  if not found then raise exception 'Commission ledger entry not found'; end if;
  select * into v_order from public.supplier_b2b_orders
   where id=v_review.order_id for update;
  if not found then raise exception 'Supplier B2B order not found'; end if;

  if v_ledger.settlement_status<>'eligible_for_review'
     or v_order.status<>'delivered'
     or v_order.payment_status<>'paid'
     or v_order.disputed_at is not null
     or v_ledger.eligible_at is null
     or v_ledger.eligible_at>now()
     or v_ledger.delivered_at is null
     or v_ledger.commission_amount+v_ledger.supplier_net<>v_ledger.gross_amount then
    raise exception 'Settlement eligibility or reconciliation checks no longer pass';
  end if;
  if v_ledger.gross_amount is distinct from v_review.gross_amount_snapshot
     or v_ledger.commission_amount is distinct from v_review.commission_amount_snapshot
     or v_ledger.supplier_net is distinct from v_review.supplier_net_snapshot
     or v_ledger.eligible_at is distinct from v_review.eligible_at_snapshot then
    raise exception 'Settlement figures changed after the review case was created; refresh and reconcile again';
  end if;

  if p_decision='reject' then
    v_next := 'rejected';
    v_event := 'rejected';
  elsif p_decision='approve' and v_review.status='pending_first_approval' then
    v_next := 'pending_second_approval';
    v_event := 'first_approved';
  elsif p_decision='approve' and v_review.status='pending_second_approval' then
    if v_review.first_approved_by=p_admin_id then
      raise exception 'A different administrator must provide the second approval';
    end if;
    v_next := 'approved_for_manual_processing';
    v_event := 'dual_approved';
  else
    raise exception 'Choose a valid settlement review decision';
  end if;

  update public.supplier_b2b_settlement_reviews set
    status=v_next,
    first_approved_by=case when v_event='first_approved' then p_admin_id else first_approved_by end,
    first_approved_at=case when v_event='first_approved' then now() else first_approved_at end,
    second_approved_by=case when v_event='dual_approved' then p_admin_id else second_approved_by end,
    second_approved_at=case when v_event='dual_approved' then now() else second_approved_at end,
    rejected_by=case when v_event='rejected' then p_admin_id else rejected_by end,
    rejected_at=case when v_event='rejected' then now() else rejected_at end,
    latest_note=v_note,
    updated_at=now()
  where id=v_review.id;

  insert into public.supplier_b2b_settlement_review_events(
    review_id,ledger_id,order_id,supplier_id,actor_user_id,event_type,from_status,to_status,note,
    gross_amount_snapshot,commission_amount_snapshot,supplier_net_snapshot
  ) values (
    v_review.id,v_review.ledger_id,v_review.order_id,v_review.supplier_id,p_admin_id,v_event,
    v_review.status,v_next,v_note,v_review.gross_amount_snapshot,v_review.commission_amount_snapshot,
    v_review.supplier_net_snapshot
  );

  return jsonb_build_object(
    'review_id',v_review.id,
    'status',v_next,
    'first_approved_by',case when v_event='first_approved' then p_admin_id else v_review.first_approved_by end,
    'second_approved_by',case when v_event='dual_approved' then p_admin_id else v_review.second_approved_by end,
    'reconciliation_passed',true,
    'ledger_status_unchanged',true,
    'money_transferred',false,
    'payout_initiated',false
  );
end;
$$;

revoke all on function public.admin_review_supplier_b2b_settlement(uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.admin_review_supplier_b2b_settlement(uuid,uuid,text,text)
  to service_role;
