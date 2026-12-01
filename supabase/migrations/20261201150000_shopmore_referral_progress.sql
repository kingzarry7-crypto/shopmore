-- Track referral signups before verification and expose safe progress to the referrer.
alter table public.customer_referrals
  alter column qualified_at drop not null,
  add column if not exists status text not null default 'rewarded';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'customer_referrals_status_check'
      and conrelid = 'public.customer_referrals'::regclass
  ) then
    alter table public.customer_referrals
      add constraint customer_referrals_status_check
      check (status in ('pending', 'rewarded'));
  end if;
end;
$$;

-- Recover still-unverified referrals that were captured in Auth metadata before this progress tracker existed.
insert into public.customer_referrals(referrer_id, referred_user_id, referral_code, status, qualified_at)
select p.id, u.id, upper(trim(u.raw_user_meta_data->>'shopmore_referral_code')), 'pending', null
from auth.users u
join public.profiles p
  on upper(p.referral_code) = upper(trim(u.raw_user_meta_data->>'shopmore_referral_code'))
where u.confirmed_at is null
  and u.id <> p.id
  and upper(trim(coalesce(u.raw_user_meta_data->>'shopmore_referral_code', ''))) ~ '^SM[A-Z0-9]{8}$'
on conflict (referred_user_id) do nothing;

create or replace function private.process_shopmore_verified_referral()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_referrer_id uuid;
  v_referral_id uuid;
  v_referral_status text;
  v_coupon_code text;
  v_coupon_id uuid;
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

  insert into public.customer_referrals(
    referrer_id, referred_user_id, referral_code, status, qualified_at
  ) values (
    v_referrer_id, new.id, v_code, 'pending', null
  )
  on conflict (referred_user_id) do nothing;

  select id, status into v_referral_id, v_referral_status
  from public.customer_referrals
  where referred_user_id = new.id
  for update;

  if v_referral_id is null or v_referral_status = 'rewarded' then
    return new;
  end if;

  v_coupon_code := 'FRIEND' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.discount_codes(
    code, discount_type, discount_value, minimum_subtotal,
    max_redemptions, per_user_limit, starts_at, ends_at,
    active, created_by, restricted_user_id
  ) values (
    v_coupon_code, 'percentage', 10, 0,
    1, 1, now(), now() + interval '30 days',
    true, v_referrer_id, v_referrer_id
  )
  returning id into v_coupon_id;

  update public.customer_referrals
  set referrer_id = v_referrer_id,
      status = 'rewarded',
      qualified_at = now(),
      reward_coupon_id = v_coupon_id,
      reward_coupon_code = v_coupon_code
  where id = v_referral_id;

  return new;
end;
$$;
revoke all on function private.process_shopmore_verified_referral() from public, anon, authenticated;
drop trigger if exists auth_users_shopmore_verified_referral on auth.users;
drop trigger if exists zz_auth_users_shopmore_referral on auth.users;
-- Run after the existing profile-creation trigger so the referrer's profile is available.
create trigger zz_auth_users_shopmore_referral
after insert or update of confirmed_at on auth.users
for each row execute function private.process_shopmore_verified_referral();
