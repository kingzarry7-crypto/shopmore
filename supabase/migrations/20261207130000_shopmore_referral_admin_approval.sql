-- Move ShopMore customer referral rewards behind an explicit admin verification decision.
-- Existing earned coupons remain valid; new referrals cannot earn until approved.

alter table public.customer_referrals
  add column if not exists verification_submitted_at timestamptz,
  add column if not exists verification_reviewed_at timestamptz,
  add column if not exists verification_reviewed_by uuid references public.profiles(id),
  add column if not exists verification_rejection_reason text not null default '',
  add column if not exists referred_coupon_id uuid references public.discount_codes(id) on delete set null,
  add column if not exists referred_coupon_code text;

alter table public.customer_referrals
  alter column status set default 'pending',
  alter column qualified_at drop default;

alter table public.customer_referrals
  drop constraint if exists customer_referrals_status_check;

alter table public.customer_referrals
  add constraint customer_referrals_status_check
  check (status in ('pending', 'awaiting_review', 'rewarded', 'rejected'));

create index if not exists customer_referrals_status_created_idx
  on public.customer_referrals(status, created_at desc);

create unique index if not exists customer_referrals_reward_coupon_uidx
  on public.customer_referrals(reward_coupon_id)
  where reward_coupon_id is not null;

create unique index if not exists customer_referrals_referred_coupon_uidx
  on public.customer_referrals(referred_coupon_id)
  where referred_coupon_id is not null;

-- Bring already email-confirmed but previously unrewarded referrals into the new review queue.
update public.customer_referrals r
set status = 'awaiting_review',
    verification_submitted_at = coalesce(r.verification_submitted_at, u.confirmed_at, r.created_at),
    qualified_at = null
from auth.users u
where u.id = r.referred_user_id
  and u.confirmed_at is not null
  and r.status = 'pending'
  and r.reward_coupon_id is null;

create table if not exists public.customer_referral_review_events (
  id uuid primary key default gen_random_uuid(),
  referral_id uuid not null references public.customer_referrals(id) on delete cascade,
  referrer_id uuid not null references auth.users(id) on delete cascade,
  referred_user_id uuid not null references auth.users(id) on delete cascade,
  actor_admin_id uuid not null references public.profiles(id),
  decision text not null check (decision in ('approved', 'rejected')),
  previous_status text not null,
  new_status text not null,
  reason text not null default '' check (char_length(reason) <= 500),
  created_at timestamptz not null default now()
);
create index if not exists customer_referral_review_events_referral_created_idx
  on public.customer_referral_review_events(referral_id, created_at desc);
alter table public.customer_referral_review_events enable row level security;
revoke all on public.customer_referral_review_events from public, anon, authenticated, service_role;

-- Email confirmation only queues a referral for manual review; it does not create a reward.
create or replace function private.process_shopmore_verified_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_referrer_id uuid;
 begin
  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'shopmore_referral_code', '')));
  if v_code !~ '^SM[A-Z0-9]{8}$' then
    return new;
  end if;

  select p.id into v_referrer_id
  from public.profiles p
  where upper(p.referral_code) = v_code
  limit 1;

  if v_referrer_id is null or v_referrer_id = new.id then
    return new;
  end if;

  if new.confirmed_at is null then
    insert into public.customer_referrals(
      referrer_id, referred_user_id, referral_code, status, qualified_at
    ) values (
      v_referrer_id, new.id, v_code, 'pending', null
    )
    on conflict (referred_user_id) do nothing;
    return new;
  end if;

  if tg_op = 'UPDATE' and old.confirmed_at is not null then
    return new;
  end if;

  insert into public.customer_referrals as existing(
    referrer_id, referred_user_id, referral_code, status,
    qualified_at, verification_submitted_at
  ) values (
    v_referrer_id, new.id, v_code, 'awaiting_review', null, coalesce(new.confirmed_at, now())
  )
  on conflict (referred_user_id) do update
  set status = case
        when existing.status = 'pending' then 'awaiting_review'
        else existing.status
      end,
      verification_submitted_at = case
        when existing.status in ('pending', 'awaiting_review')
          then coalesce(existing.verification_submitted_at, coalesce(new.confirmed_at, now()))
        else existing.verification_submitted_at
      end,
      qualified_at = case
        when existing.status in ('pending', 'awaiting_review') then null
        else existing.qualified_at
      end
  where existing.status in ('pending', 'awaiting_review');

  return new;
end;
$$;
revoke all on function private.process_shopmore_verified_referral() from public, anon, authenticated;

drop trigger if exists auth_users_shopmore_verified_referral on auth.users;
drop trigger if exists zz_auth_users_shopmore_referral on auth.users;
create trigger zz_auth_users_shopmore_referral
after insert or update of confirmed_at on auth.users
for each row execute function private.process_shopmore_verified_referral();

-- A row lock plus a single transaction guarantees that repeated admin clicks cannot mint multiple coupons.
create or replace function public.admin_review_customer_referral(
  p_referral_id uuid,
  p_admin_id uuid,
  p_decision text,
  p_reason text default ''
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_referral public.customer_referrals%rowtype;
  v_coupon_code text;
  v_coupon_id uuid;
  v_friend_coupon_code text;
  v_friend_coupon_id uuid;
  v_reason text := left(trim(coalesce(p_reason, '')), 500);
  v_new_status text;
begin
  if p_admin_id is null or not exists (
    select 1 from public.profiles p
    where p.id = p_admin_id and p.role = 'admin'
  ) then
    raise exception 'Admin access required';
  end if;

  if p_decision is null or p_decision not in ('approve', 'reject') then
    raise exception 'Choose approve or reject';
  end if;
  if p_decision = 'reject' and char_length(v_reason) < 5 then
    raise exception 'Enter a rejection reason of at least 5 characters';
  end if;

  select * into v_referral
  from public.customer_referrals
  where id = p_referral_id
  for update;

  if not found then
    raise exception 'Referral not found';
  end if;

  if v_referral.status in ('rewarded', 'rejected') then
    if (v_referral.status = 'rewarded' and p_decision = 'approve')
      or (v_referral.status = 'rejected' and p_decision = 'reject') then
      return jsonb_build_object(
        'referral_id', v_referral.id,
        'status', v_referral.status,
        'reward_coupon_code', v_referral.reward_coupon_code,
        'referred_coupon_code', v_referral.referred_coupon_code,
        'referrer_id', v_referral.referrer_id,
        'referred_user_id', v_referral.referred_user_id,
        'already_processed', true
      );
    end if;
    raise exception 'This referral has already received a final decision';
  end if;

  if v_referral.status <> 'awaiting_review' then
    raise exception 'The referred account must confirm its email before admin verification';
  end if;
  if v_referral.reward_coupon_id is not null or v_referral.reward_coupon_code is not null then
    raise exception 'Referral reward already exists; reconcile this record before review';
  end if;

  if p_decision = 'approve' then
    v_coupon_code := 'FRIEND' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into public.discount_codes(
      code, discount_type, discount_value, minimum_subtotal,
      max_redemptions, per_user_limit, starts_at, ends_at,
      active, created_by, restricted_user_id
    ) values (
      v_coupon_code, 'percentage', 10, 0,
      1, 1, now(), now() + interval '30 days',
      true, p_admin_id, v_referral.referrer_id
    )
    returning id into v_coupon_id;

    v_friend_coupon_code := 'WELCOME' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    insert into public.discount_codes(
      code, discount_type, discount_value, minimum_subtotal,
      max_redemptions, per_user_limit, starts_at, ends_at,
      active, created_by, restricted_user_id
    ) values (
      v_friend_coupon_code, 'percentage', 10, 0,
      1, 1, now(), now() + interval '30 days',
      true, p_admin_id, v_referral.referred_user_id
    )
    returning id into v_friend_coupon_id;
    v_new_status := 'rewarded';

    update public.customer_referrals
    set status = 'rewarded',
        qualified_at = now(),
        verification_reviewed_at = now(),
        verification_reviewed_by = p_admin_id,
        verification_rejection_reason = '',
        reward_coupon_id = v_coupon_id,
        reward_coupon_code = v_coupon_code,
        referred_coupon_id = v_friend_coupon_id,
        referred_coupon_code = v_friend_coupon_code
    where id = p_referral_id;
  else
    v_new_status := 'rejected';
    update public.customer_referrals
    set status = 'rejected',
        qualified_at = null,
        verification_reviewed_at = now(),
        verification_reviewed_by = p_admin_id,
        verification_rejection_reason = v_reason
    where id = p_referral_id;
  end if;

  insert into public.customer_referral_review_events(
    referral_id, referrer_id, referred_user_id, actor_admin_id,
    decision, previous_status, new_status, reason
  ) values (
    p_referral_id, v_referral.referrer_id, v_referral.referred_user_id, p_admin_id,
    case when p_decision = 'approve' then 'approved' else 'rejected' end,
    v_referral.status, v_new_status, v_reason
  );

  return jsonb_build_object(
    'referral_id', p_referral_id,
    'status', v_new_status,
    'reward_coupon_code', v_coupon_code,
    'referred_coupon_code', v_friend_coupon_code,
    'referrer_id', v_referral.referrer_id,
    'referred_user_id', v_referral.referred_user_id,
    'already_processed', false
  );
end;
$$;

revoke all on function public.admin_review_customer_referral(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.admin_review_customer_referral(uuid, uuid, text, text) to service_role;
