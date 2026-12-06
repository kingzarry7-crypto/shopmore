-- Admin dispute review records are operational/audit data only.
-- They do not move money, release commission, issue refunds or change inventory.

create table if not exists public.supplier_b2b_dispute_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.supplier_b2b_orders(id) on delete restrict,
  status text not null default 'open'
    check (status in ('open','under_review','resolved_buyer','resolved_supplier','closed_no_action')),
  dispute_reason_snapshot text not null default '',
  resolution_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(dispute_reason_snapshot)<=1000),
  check (char_length(resolution_note)<=2000),
  check (
    (status in ('resolved_buyer','resolved_supplier','closed_no_action') and resolved_at is not null)
    or status in ('open','under_review')
  )
);

create index if not exists supplier_b2b_dispute_reviews_status_idx
  on public.supplier_b2b_dispute_reviews(status, created_at desc);

create table if not exists public.supplier_b2b_dispute_review_events (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.supplier_b2b_dispute_reviews(id) on delete restrict,
  order_id uuid not null references public.supplier_b2b_orders(id) on delete restrict,
  actor_user_id uuid references public.profiles(id) on delete set null,
  event_type text not null check (event_type in (
    'case_opened','review_started','resolved_buyer','resolved_supplier','closed_no_action'
  )),
  from_status text,
  to_status text not null,
  note text not null default '' check (char_length(note)<=2000),
  created_at timestamptz not null default now()
);

create index if not exists supplier_b2b_dispute_review_events_idx
  on public.supplier_b2b_dispute_review_events(review_id, created_at asc);

alter table public.supplier_b2b_dispute_reviews enable row level security;
alter table public.supplier_b2b_dispute_review_events enable row level security;
revoke all on public.supplier_b2b_dispute_reviews, public.supplier_b2b_dispute_review_events
  from public, anon, authenticated;
grant all on public.supplier_b2b_dispute_reviews, public.supplier_b2b_dispute_review_events
  to service_role;

drop trigger if exists supplier_b2b_dispute_case_from_order_event on public.supplier_b2b_order_events;
drop function if exists public.create_supplier_b2b_dispute_case_from_event();

create or replace function public.create_supplier_b2b_dispute_case_from_event()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review_id uuid;
  v_reason text;
begin
  if new.event_type <> 'dispute_opened' then
    return new;
  end if;

  select dispute_reason into v_reason
    from public.supplier_b2b_orders
   where id=new.order_id;

  insert into public.supplier_b2b_dispute_reviews(order_id,status,dispute_reason_snapshot)
  values(new.order_id,'open',coalesce(v_reason,''))
  on conflict(order_id) do nothing
  returning id into v_review_id;

  if v_review_id is not null then
    insert into public.supplier_b2b_dispute_review_events(
      review_id,order_id,actor_user_id,event_type,from_status,to_status,note
    ) values (
      v_review_id,new.order_id,new.actor_user_id,'case_opened',null,'open',coalesce(v_reason,'')
    );
  end if;
  return new;
end;
$$;

create trigger supplier_b2b_dispute_case_from_order_event
after insert on public.supplier_b2b_order_events
for each row execute function public.create_supplier_b2b_dispute_case_from_event();

-- Backfill dispute cases opened before this migration was applied.
with inserted_reviews as (
  insert into public.supplier_b2b_dispute_reviews(order_id,status,dispute_reason_snapshot,created_at,updated_at)
  select id,'open',coalesce(dispute_reason,''),coalesce(disputed_at,updated_at,now()),now()
    from public.supplier_b2b_orders
   where status='disputed'
  on conflict(order_id) do nothing
  returning id,order_id,dispute_reason_snapshot,created_at
)
insert into public.supplier_b2b_dispute_review_events(
  review_id,order_id,actor_user_id,event_type,from_status,to_status,note,created_at
)
select id,order_id,null,'case_opened',null,'open',dispute_reason_snapshot,created_at
  from inserted_reviews;

drop function if exists public.admin_review_supplier_b2b_dispute(uuid,uuid,text,text);
create or replace function public.admin_review_supplier_b2b_dispute(
  p_admin_id uuid,
  p_order_id uuid,
  p_decision text,
  p_note text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_review public.supplier_b2b_dispute_reviews%rowtype;
  v_next_status text;
  v_event text;
  v_note text := trim(coalesce(p_note,''));
begin
  if p_admin_id is null or not exists (
    select 1 from public.admin_allowlist where user_id=p_admin_id
  ) then
    raise exception 'An authorized ShopMore administrator is required';
  end if;
  if p_order_id is null then raise exception 'A valid disputed order is required'; end if;
  if length(v_note)<5 or length(v_note)>2000 then
    raise exception 'Enter an administrative review note between 5 and 2,000 characters';
  end if;

  select review.* into v_review
    from public.supplier_b2b_dispute_reviews review
    join public.supplier_b2b_orders orders on orders.id=review.order_id
   where review.order_id=p_order_id and orders.status='disputed'
   for update of review;
  if not found then raise exception 'An open B2B dispute review was not found'; end if;

  if p_decision='start_review' then
    if v_review.status<>'open' then raise exception 'Only new disputes can start review'; end if;
    v_next_status := 'under_review';
    v_event := 'review_started';
  elsif p_decision='resolve_buyer' then
    if v_review.status not in ('open','under_review') then raise exception 'This dispute review is already closed'; end if;
    v_next_status := 'resolved_buyer';
    v_event := 'resolved_buyer';
  elsif p_decision='resolve_supplier' then
    if v_review.status not in ('open','under_review') then raise exception 'This dispute review is already closed'; end if;
    v_next_status := 'resolved_supplier';
    v_event := 'resolved_supplier';
  elsif p_decision='close_no_action' then
    if v_review.status not in ('open','under_review') then raise exception 'This dispute review is already closed'; end if;
    v_next_status := 'closed_no_action';
    v_event := 'closed_no_action';
  else
    raise exception 'Choose a valid dispute review decision';
  end if;

  update public.supplier_b2b_dispute_reviews set
    status=v_next_status,
    resolution_note=v_note,
    reviewed_by=p_admin_id,
    reviewed_at=now(),
    resolved_at=case when v_next_status in ('resolved_buyer','resolved_supplier','closed_no_action') then now() else null end,
    updated_at=now()
  where id=v_review.id;

  insert into public.supplier_b2b_dispute_review_events(
    review_id,order_id,actor_user_id,event_type,from_status,to_status,note
  ) values (
    v_review.id,p_order_id,p_admin_id,v_event,v_review.status,v_next_status,v_note
  );

  return jsonb_build_object(
    'review_id',v_review.id,
    'order_id',p_order_id,
    'status',v_next_status,
    'money_transferred',false,
    'refund_issued',false,
    'commission_release',false,
    'settlement_status','held_dispute'
  );
end;
$$;

revoke all on function public.admin_review_supplier_b2b_dispute(uuid,uuid,text,text)
  from public,anon,authenticated;
grant execute on function public.admin_review_supplier_b2b_dispute(uuid,uuid,text,text)
  to service_role;
